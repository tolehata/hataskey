/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomInt } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import promiseLimit from 'promise-limit';
import { DataSource, In, Not } from 'typeorm';
import { HATA_TOWER_SHAPES } from 'misskey-bubble-game';
import type { HataTowerShape } from 'misskey-bubble-game';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { createTemp } from '@/misc/create-temp.js';
import type { Packed } from '@/misc/json-schema.js';
import { CacheService } from '@/core/CacheService.js';
import { DownloadService } from '@/core/DownloadService.js';
import { DriveService } from '@/core/DriveService.js';
import { HataTermsService } from '@/core/HataTermsService.js';
import { IdService } from '@/core/IdService.js';
import { InternalStorageService } from '@/core/InternalStorageService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { RoleService } from '@/core/RoleService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { MiDriveFile, MiHataTowerMaterial, MiHataTowerMaterialReport } from '@/models/_.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiUser } from '@/models/User.js';
import { makeSticker, StickerError } from './hata-tower/sticker.js';
import type { Sticker } from './hata-tower/sticker.js';

const FILE_TYPES = ['image/png', 'image/apng', 'image/webp', 'image/jpeg'];
const FILE_MAX_BYTES = 5 * 1024 * 1024;
/** 同時に縁取りする画像の数（この処理の中で） */
const STICKERS_MAX = 2;
const POOL_MAX = 60;
const POOL_PER_USER = 10;
/** 素材がこの数に満たなければ、ハタキュで補う */
const POOL_MIN = 10;
const REPORTS_SHOWN = 10;

export type HataTowerPool = Packed<'HataTowerPool'>;

export class HataTowerMaterialError extends Error {
	constructor(public readonly reason: 'consentRequired' | 'limitExceeded' | 'invalidFile' | 'tooSmall' | 'notFound' | 'alreadyReported') {
		super(`Hata tower material: ${reason}`);
	}
}

/** 旗鯖fork: つみつみハタキュの素材。追加するときに形と縁取りした絵を作り、遊ぶ回ごとに公開中の物から選ぶ */
@Injectable()
export class HataTowerMaterialService {
	private limitStickers = promiseLimit<Sticker>(STICKERS_MAX);

	constructor(
		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.meta)
		private meta: MiMeta,

		private cacheService: CacheService,
		private downloadService: DownloadService,
		private driveService: DriveService,
		private hataTermsService: HataTermsService,
		private idService: IdService,
		private internalStorageService: InternalStorageService,
		private moderationLogService: ModerationLogService,
		private roleService: RoleService,
		private userEntityService: UserEntityService,
	) {
	}

	@bindThis
	public async preview(me: { id: MiUser['id'] }, fileId: MiDriveFile['id']): Promise<{ kind: Sticker['kind']; dataUrl: string }> {
		const { sticker } = await this.prepare(me, fileId);
		return { kind: sticker.kind, dataUrl: `data:image/webp;base64,${sticker.webp.toString('base64')}` };
	}

	@bindThis
	public async create(me: { id: MiUser['id'] }, p: { fileId: MiDriveFile['id']; title: string }): Promise<Packed<'HataTowerMaterial'>> {
		const { file, sticker, limit } = await this.prepare(me, p.fileId);
		const image = await this.saveImage(sticker.webp);
		try {
			return await this.db.transaction(async manager => {
				// 同じ人の追加を 1 つずつ通し、上限を超えないようにする
				await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hata-tower-material:${me.id}`]);
				if (await this.countUsed(me.id, manager) >= limit) throw new HataTowerMaterialError('limitExceeded');
				const id = this.idService.gen();
				await manager.insert(MiHataTowerMaterial, { id, userId: me.id, title: p.title.trim(), sourceFileId: file.id, imageFileId: image.id, shape: sticker.shape });
				// 外で読むと、DB の複製が遅れているときに見つからない
				return this.pack(await manager.findOneOrFail(MiHataTowerMaterial, { where: { id }, relations: { imageFile: true } }));
			});
		} catch (err) {
			await this.driveService.deleteFile(image);
			throw err;
		}
	}

	/** 追加できる人かと画像を確かめ、縁取りする */
	private async prepare(me: { id: MiUser['id'] }, fileId: MiDriveFile['id']): Promise<{ file: MiDriveFile; sticker: Sticker; limit: number }> {
		if (!await this.hataTermsService.hasAgreed(me.id, 'towerMaterial')) throw new HataTowerMaterialError('consentRequired');
		const limit = (await this.roleService.getUserPolicies(me.id)).hataTowerMaterialLimit;
		if (await this.countUsed(me.id) >= limit) throw new HataTowerMaterialError('limitExceeded');

		const file = await this.db.manager.findOneBy(MiDriveFile, { id: fileId, userId: me.id });
		if (file == null || file.isSensitive || file.isLink || file.size > FILE_MAX_BYTES || !FILE_TYPES.includes(file.type)) throw new HataTowerMaterialError('invalidFile');
		try {
			return { file, limit, sticker: await this.limitStickers(async () => makeSticker(await this.readFile(file))) };
		} catch (err) {
			if (err instanceof StickerError) throw new HataTowerMaterialError(err.reason === 'tooSmall' ? 'tooSmall' : 'invalidFile');
			throw err;
		}
	}

	private async readFile(file: MiDriveFile): Promise<Buffer> {
		if (file.storedInternal) return await readFile(this.internalStorageService.resolvePath(file.accessKey!));
		const [path, cleanup] = await createTemp();
		try {
			await this.downloadService.downloadUrl(file.url, path, { maxBytes: FILE_MAX_BYTES });
			return await readFile(path);
		} finally {
			cleanup();
		}
	}

	private async saveImage(webp: Buffer): Promise<MiDriveFile> {
		const [path, cleanup] = await createTemp();
		try {
			await writeFile(path, webp);
			return await this.driveService.addFile({ user: null, path, name: 'hata-tower-material.webp', force: true });
		} finally {
			cleanup();
		}
	}

	private async countUsed(userId: MiUser['id'], manager = this.db.manager): Promise<number> {
		return await manager.countBy(MiHataTowerMaterial, { userId, status: Not('removed') });
	}

	@bindThis
	public async listMine(me: { id: MiUser['id'] }): Promise<{ limit: number; used: number; items: Packed<'HataTowerMaterial'>[] }> {
		const [policies, items] = await Promise.all([
			this.roleService.getUserPolicies(me.id),
			this.db.manager.find(MiHataTowerMaterial, { where: { userId: me.id }, relations: { imageFile: true }, order: { id: 'DESC' } }),
		]);
		return { limit: policies.hataTowerMaterialLimit, used: items.filter(i => i.status !== 'removed').length, items: items.map(this.pack) };
	}

	/** 本人が削除する。非表示か通報ありなら、絵だけを消し、運営が片付けるまで数に入れておく（入れ直して逃れられないように） */
	@bindThis
	public async delete(me: { id: MiUser['id'] }, id: MiHataTowerMaterial['id']): Promise<void> {
		const image = await this.db.transaction(async manager => {
			const material = await manager.findOne(MiHataTowerMaterial, { where: { id, userId: me.id }, lock: { mode: 'pessimistic_write' } });
			const isWatched = material?.status === 'hidden' || (material?.reportCount ?? 0) > 0;
			if (material == null || (isWatched && material.imageFileId == null)) throw new HataTowerMaterialError('notFound');
			const image = material.imageFileId == null ? null : await manager.findOneBy(MiDriveFile, { id: material.imageFileId });
			if (isWatched) await manager.update(MiHataTowerMaterial, { id }, { status: 'hidden', imageFileId: null });
			else await manager.delete(MiHataTowerMaterial, { id });
			return image;
		});
		if (image != null) await this.driveService.deleteFile(image);
	}

	/** 利用者が削除される前に、その人の素材の絵を消す。素材の行は利用者の行といっしょに消える */
	@bindThis
	public async deleteImagesOf(userId: MiUser['id']): Promise<void> {
		const materials = await this.db.manager.find(MiHataTowerMaterial, { where: { userId }, relations: { imageFile: true } });
		for (const { imageFile } of materials) if (imageFile != null) await this.driveService.deleteFileSync(imageFile);
	}

	/** 1 回遊ぶための素材を選ぶ。viewerIds は見る人の全員（未ログインなら空） */
	@bindThis
	public async pool(viewerIds: MiUser['id'][]): Promise<HataTowerPool> {
		const isClosed = viewerIds.length === 0 && this.meta.ugcVisibilityForVisitor === 'none';
		const hidden = await Promise.all(viewerIds.flatMap(id => [
			this.cacheService.userBlockingCache.fetch(id),
			this.cacheService.userBlockedCache.fetch(id),
			this.cacheService.userMutingsCache.fetch(id),
		]));
		const picked = isClosed ? [] : await this.db.query(`SELECT id FROM (
				SELECT m.id, ROW_NUMBER() OVER (PARTITION BY m."userId" ORDER BY random()) AS n
				FROM hata_tower_material m JOIN "user" u ON u.id = m."userId"
				WHERE m.status = 'public' AND m."imageFileId" IS NOT NULL AND NOT u."isSuspended" AND NOT u."isDeleted"
					AND m."userId" <> ALL($1::varchar[]) AND ($2 OR NOT u."requireSigninToViewContents")
			) p WHERE n <= ${POOL_PER_USER} ORDER BY random() LIMIT ${POOL_MAX}`,
		[[...new Set(hidden.flatMap(set => [...set]))], viewerIds.length > 0]) as { id: string }[];
		const materials = await this.db.manager.find(MiHataTowerMaterial, { where: { id: In(picked.map(p => p.id)) }, relations: { imageFile: true, user: true } });

		const shapes: HataTowerShape[] = [];
		const images: HataTowerPool['images'] = {};
		for (const { id, title, shape, imageFile, user } of materials) {
			if (imageFile == null || user == null) continue;
			const name = `m:${id}`;
			shapes.push({ ...shape, name });
			images[name] = { url: urlOf(imageFile), title, author: { id: user.id, username: user.username, name: user.name } };
		}
		const rest = [...HATA_TOWER_SHAPES];
		while (shapes.length < POOL_MIN) shapes.push(...rest.splice(randomInt(rest.length), 1));
		return { shapes, images };
	}

	@bindThis
	public async report(me: { id: MiUser['id'] }, id: MiHataTowerMaterial['id'], reason: string): Promise<void> {
		await this.db.transaction(async manager => {
			// 数え直しと運営の操作が重ならないよう、素材の行を押さえる
			const material = await manager.findOne(MiHataTowerMaterial, { where: { id, status: Not('removed') }, lock: { mode: 'pessimistic_write' } });
			if (material == null || material.userId === me.id) throw new HataTowerMaterialError('notFound');
			if (await manager.existsBy(MiHataTowerMaterialReport, { materialId: id, userId: me.id })) throw new HataTowerMaterialError('alreadyReported');
			await manager.insert(MiHataTowerMaterialReport, { materialId: id, userId: me.id, reason, createdAt: new Date() });
			await manager.increment(MiHataTowerMaterial, { id }, 'reportCount', 1);
		});
	}

	/** 通報のある物を先に、新しい順 */
	@bindThis
	public async listForStaff(me: MiUser, p: { filter: 'all' | 'reported' | 'hidden'; limit: number; offset: number }) {
		const query = this.db.manager.createQueryBuilder(MiHataTowerMaterial, 'm')
			.leftJoinAndSelect('m.imageFile', 'image')
			.where('m.status <> \'removed\'')
			.orderBy('m.reportCount', 'DESC')
			.addOrderBy('m.id', 'DESC')
			.limit(p.limit)
			.offset(p.offset);
		if (p.filter === 'reported') query.andWhere('m.reportCount > 0');
		if (p.filter === 'hidden') query.andWhere('m.status = \'hidden\'');
		const [materials, total] = await query.getManyAndCount();

		const reports = materials.length === 0 ? [] : await this.db.manager.createQueryBuilder(MiHataTowerMaterialReport, 'r')
			.where('r.materialId IN (:...ids)', { ids: materials.map(m => m.id) })
			.orderBy('r.createdAt', 'DESC')
			.getMany();
		const byMaterial = Map.groupBy(reports, r => r.materialId);
		const shown = new Map(materials.map(m => [m.id, (byMaterial.get(m.id) ?? []).slice(0, REPORTS_SHOWN)]));
		const userIds = new Set(materials.flatMap(m => [m.userId, ...shown.get(m.id)!.map(r => r.userId)]));
		const users = new Map((await this.userEntityService.packMany([...userIds], me, { schema: 'UserLite' })).map(u => [u.id, u]));
		return {
			total,
			items: materials.flatMap(m => users.has(m.userId) ? [{
				...this.pack(m),
				user: users.get(m.userId)!,
				reportCount: m.reportCount,
				reports: shown.get(m.id)!.flatMap(r => users.has(r.userId) ? [{ user: users.get(r.userId)!, reason: r.reason, createdAt: r.createdAt.toISOString() }] : []),
			}] : []),
		};
	}

	@bindThis
	public async moderate(staff: { id: MiUser['id'] }, id: MiHataTowerMaterial['id'], action: 'hide' | 'show' | 'delete', reason: string): Promise<void> {
		const material = await this.db.manager.findOne(MiHataTowerMaterial, { where: { id, status: Not('removed') }, relations: { imageFile: true, user: true } });
		// 本人が絵を削除した素材は、片付ける（削除する）ことしかできない
		if (material == null || (action === 'show' && material.imageFile == null)) throw new HataTowerMaterialError('notFound');
		const changed = await this.db.manager.update(MiHataTowerMaterial, { id, status: Not('removed') }, {
			status: ({ hide: 'hidden', show: 'public', delete: 'removed' } as const)[action],
			reportCount: 0,
			...(action === 'delete' ? { imageFileId: null } : {}),
		});
		// 読んでから変えるまでの間に、ほかの人が消した
		if (!changed.affected) throw new HataTowerMaterialError('notFound');
		if (action === 'delete' && material.imageFile != null) await this.driveService.deleteFile(material.imageFile);
		await this.moderationLogService.log(staff, 'moderateHataTowerMaterial', {
			action, reason, materialId: id, title: material.title, userId: material.userId, userUsername: material.user?.username ?? null,
		});
	}

	@bindThis
	private pack(material: MiHataTowerMaterial): Packed<'HataTowerMaterial'> {
		return {
			id: material.id,
			createdAt: this.idService.parse(material.id).date.toISOString(),
			title: material.title,
			status: material.status,
			imageUrl: material.imageFile == null ? null : urlOf(material.imageFile),
		};
	}
}

const urlOf = (file: MiDriveFile) => file.webpublicUrl ?? file.url;
