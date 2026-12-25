/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { DriveFilesRepository, MiMeta } from '@/models/_.js';
import type { MiRemoteUser } from '@/models/User.js';
import type { MiDriveFile } from '@/models/DriveFile.js';
import { truncate } from '@/misc/truncate.js';
import { DB_MAX_IMAGE_COMMENT_LENGTH } from '@/const.js';
import { DriveService } from '@/core/DriveService.js';
import { IdService } from '@/core/IdService.js';
import type Logger from '@/logger.js';
import { bindThis } from '@/decorators.js';
import { checkHttps } from '@/misc/check-https.js';
import { toArray } from '@/misc/prelude/array.js';
import { ApResolverService } from '../ApResolverService.js';
import { isStaleActor } from '../misc/is-stale-actor.js';
import { ApLoggerService } from '../ApLoggerService.js';
import { isDocument, type IObject, type IPost } from '../type.js';

// 旗鯖fork: 投稿の Update で、URL の変わらない添付を取り直さない期間（秒）
const ATTACHMENT_CHECK_TTL = 60 * 60 * 24 * 7;
const attachmentCheckKey = (fileId: MiDriveFile['id']) => `remoteAttachmentChecked:${fileId}`;

@Injectable()
export class ApImageService {
	private logger: Logger;

	constructor(
		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		// 旗鯖fork: 投稿の Update の添付を確かめた時刻を置く
		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		private idService: IdService,
		private apResolverService: ApResolverService,
		private driveService: DriveService,
		private apLoggerService: ApLoggerService,
	) {
		this.logger = this.apLoggerService.logger;
	}

	/**
	 * Imageを作成します。
	 * @param unchanged 旗鯖fork: 取り直さずに使う行（URL ごと）
	 */
	@bindThis
	public async createImage(actor: MiRemoteUser, value: string | IObject, unchanged?: ReadonlyMap<string, MiDriveFile> | null): Promise<MiDriveFile | null> {
		// 投稿者が凍結されていたらスキップ
		if (actor.isSuspended) {
			throw new Error('actor has been suspended');
		}

		const image = await this.apResolverService.createResolver().resolve(value);

		if (!isDocument(image)) return null;

		if (image.url == null) {
			return null;
		}

		if (typeof image.url !== 'string') {
			return null;
		}

		if (!checkHttps(image.url)) {
			return null;
		}

		// 旗鯖fork: ダウンロードしない場合も、同じ中身の行が見つかったとき（DriveService.addFile）と同じく、センシティブを付けるだけで返す。
		// addFile はこのとき説明（comment）などほかの列を変えないので、ここでも変えない
		const current = unchanged?.get(image.url);
		if (current) {
			if (image.sensitive && !current.isSensitive) {
				await this.driveFilesRepository.update({ id: current.id }, { isSensitive: true });
				current.isSensitive = true;
			}
			return current;
		}

		this.logger.info(`Creating the Image: ${image.url}`);

		// Cache if remote file cache is on AND either
		// 1. remote sensitive file is also on
		// 2. or the image is not sensitive
		const shouldBeCached = this.meta.cacheRemoteFiles && (this.meta.cacheRemoteSensitiveFiles || !image.sensitive);

		const file = await this.driveService.uploadFromUrl({
			url: image.url,
			user: actor,
			uri: image.url,
			sensitive: image.sensitive,
			isLink: !shouldBeCached,
			comment: truncate(image.name ?? undefined, DB_MAX_IMAGE_COMMENT_LENGTH),
		});
		if (!file.isLink || file.url === image.url) return file;

		// URLが異なっている場合、同じ画像が以前に異なるURLで登録されていたということなので、URLを更新する
		await this.driveFilesRepository.update({ id: file.id }, { url: image.url, uri: image.url });
		return await this.driveFilesRepository.findOneByOrFail({ id: file.id });
	}

	/**
	 * Imageを解決します。
	 *
	 * ImageをリモートサーバーからフェッチしてMisskeyに登録しそれを返します。
	 */
	@bindThis
	public async resolveImage(actor: MiRemoteUser, value: string | IObject): Promise<MiDriveFile | null> {
		// TODO: Misskeyに対象のImageが登録されていればそれを返す

		// リモートサーバーからフェッチしてきて登録
		return await this.createImage(actor, value);
	}

	/**
	 * 旗鯖fork: 投稿の Update の添付を並びの順に解決する。その投稿がいま使っていて URL の変わらない添付は、ダウンロードしない。
	 * @param fileIds その投稿がいま使っているファイル
	 */
	@bindThis
	public async resolveUpdatedAttachments(actor: MiRemoteUser, note: IPost, fileIds: MiDriveFile['id'][]): Promise<MiDriveFile[]> {
		const attachments = toArray(note.attachment);
		const files: MiDriveFile[] = [];
		let unchanged: Map<string, MiDriveFile> | null = null;

		for (const [i, attach] of attachments.entries()) {
			attach.sensitive ??= note.sensitive;
			// 省くのは、残りの添付がすべて変わっていないときだけ。新しい添付より前の物まで省くと、これまでは前の添付の失敗で
			// 止まっていた要求が後ろの添付へ出るようになり、相手への要求が増える場合がある
			// 投稿者の情報が古いときも省かない。添付の取得の失敗で止まっていた Update が成功に変わると、その情報の更新が新しく始まる
			unchanged ??= isStaleActor(actor.lastFetchedAt) ? null : await this.findUnchangedAttachments(actor, attachments.slice(i), fileIds);
			const file = await this.createImage(actor, attach, unchanged);
			if (file == null) continue;
			files.push(file);
			// 同じ中身が別の URL で登録されていた行は、行の URL を確かめたことにはならないので記録しない
			if (unchanged == null && file.uri === attach.url) {
				await this.redisClient.set(attachmentCheckKey(file.id), '1', 'EX', ATTACHMENT_CHECK_TTL).catch(() => {});
			}
		}

		return files;
	}

	/** 渡した添付がどれも取りに行かずに済むなら、使う行を URL ごとに返す。1 つでも取りに行く物があれば null */
	private async findUnchangedAttachments(actor: MiRemoteUser, attachments: unknown[], fileIds: MiDriveFile['id'][]): Promise<Map<string, MiDriveFile> | null> {
		const urls = new Set<string>();
		for (const attachment of attachments) {
			if (attachment == null || typeof attachment !== 'object') return null;
			const image = attachment as IObject;
			// createImage が取りに行かずに null を返す物は、数えない
			if (isDocument(image) && typeof image.url === 'string' && checkHttps(image.url)) urls.add(image.url);
		}
		if (urls.size === 0 || fileIds.length === 0) return null;

		const files = (await this.driveFilesRepository.findBy({ id: In(fileIds), userId: actor.id }))
			.filter(file => file.uri != null && urls.has(file.uri));
		const byUrl = new Map(files.map(file => [file.uri!, file]));
		// 行が無い URL や、同じ URL の行が 2 つあってどちらか決められないときは取りに行く
		if (byUrl.size !== urls.size || files.length !== urls.size) return null;
		// createImage が url を書き直す行は、今までどおりの道に任せる
		if (files.some(file => file.isLink && file.url !== file.uri)) return null;

		// 行はダウンロードして中身を調べたときに作られるので、作られてから期限内なら確かめた物とみなす
		const unproven = files.filter(file => {
			const age = Date.now() - this.idService.parse(file.id).date.getTime();
			return !(age >= 0 && age < ATTACHMENT_CHECK_TTL * 1000);
		});
		if (unproven.length > 0) {
			// Redis が使えないときは、相手に取りに行かない
			const checked = await this.redisClient.mget(unproven.map(file => attachmentCheckKey(file.id))).catch(() => null);
			if (checked?.includes(null)) return null;
		}

		return byUrl;
	}
}
