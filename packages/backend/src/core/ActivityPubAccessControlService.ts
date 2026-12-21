/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import httpSignature from '@peertube/http-signature';
import type { ApDbResolverService } from '@/core/activitypub/ApDbResolverService.js';
import { permitsNoteHost } from '@/core/activitypub/note-delivery.js';
import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { InstancesRepository, MiMeta } from '@/models/_.js';
import type { Config } from '@/config.js';
import { UtilityService } from '@/core/UtilityService.js';
import { bindThis } from '@/decorators.js';
import type Logger from '@/logger.js';
import { LoggerService } from '@/core/LoggerService.js';
import type { MiNote } from '@/models/Note.js';
import type { FastifyRequest } from 'fastify';

@Injectable()
export class ActivityPubAccessControlService {
	private logger: Logger;

	private static readonly userAgentPatterns: readonly RegExp[] = [
		// Mastodon
		/http\.rb\/[\d.]+\s+\(Mastodon\/[\d.]+;\s+\+https?:\/\/([^/\)]+)/i,
		// Pleroma
		/Pleroma\s+[\d.]+;\s+https?:\/\/([^/\s<]+)/i,
		// Misskey
		/Misskey\/[\d.]+\s+\(https?:\/\/([^/\)]+)/i,
		// Pixelfed
		/pixelfed\/[\d.]+\s+\(https?:\/\/([^/\)]+)/i,
		// Friendica
		/friendica-[\d.]+\s+\(https?:\/\/([^/\)]+)/i,
		// Generic ActivityPub pattern: contains hostname (厳密化)
		/https?:\/\/([a-zA-Z0-9.-]+[a-zA-Z0-9])/i,
	];

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.instancesRepository)
		private instancesRepository: InstancesRepository,

		private utilityService: UtilityService,
		private loggerService: LoggerService,
		@Inject('ApDbResolverService')
		private apDbResolverService: ApDbResolverService,
	) {
		this.logger = this.loggerService.getLogger('ap-access-control');
	}

	@bindThis
	public async checkNoteAccess(note: MiNote, request: FastifyRequest): Promise<boolean> {
		if (note.deliveryTargets == null) return true;
		// User-Agent は認証には使えない。同じ一覧に複数の限定投稿があっても署名の確認は一度だけ。
		let host = this.signedHosts.get(request);
		if (!host) {
			host = this.verifiedHost(request);
			this.signedHosts.set(request, host);
		}
		const remoteHost = await host;
		return remoteHost != null && permitsNoteHost(note.deliveryTargets, remoteHost);
	}

	private readonly signedHosts = new WeakMap<FastifyRequest, Promise<string | null>>();

	private async verifiedHost(request: FastifyRequest): Promise<string | null> {
		const dateHeader = request.headers['x-date'] == null ? 'date' : 'x-date';
		const date = request.headers[dateHeader];
		if (request.headers.host !== this.config.host || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) return null;
		try {
			const signature = httpSignature.parseRequest(request.raw, {
				headers: ['(request-target)', 'host', dateHeader], authorizationHeaderName: 'signature',
			});
			const actor = await this.apDbResolverService.getAuthUserFromKeyId(signature.keyId);
			if (actor?.user.host == null || !httpSignature.verifySignature(signature, actor.key.keyPem)) return null;
			return actor.user.host;
		} catch {
			return null;
		}
	}

	/**
	 * リクエストからリモートホストを推測
	 * User-Agentや他のヘッダーから推測
	 */
	@bindThis
	private extractRemoteHostFromRequest(request: FastifyRequest): string | null {
		const userAgent = request.headers['user-agent'];

		if (!userAgent || typeof userAgent !== 'string') {
			return null;
		}

		for (const pattern of ActivityPubAccessControlService.userAgentPatterns) {
			const match = userAgent.match(pattern);
			if (match && match[1]) {
				const host = match[1].toLowerCase();
				// 自分自身からのリクエストは除外
				if (host === this.config.host.toLowerCase()) {
					return null;
				}
				return this.utilityService.toPuny(host);
			}
		}

		return null;
	}

	/**
	 * リモートインスタンスのアクセス制限設定をチェック
	 */
	@bindThis
	private async checkInstanceRestrictions(host: string): Promise<{
		isBlocked: boolean;
		isSilenced: boolean;
		isQuarantined: boolean;
		reason?: string;
	}> {
		const isBlocked = this.utilityService.isBlockedHost(this.meta.blockedHosts, host);
		if (isBlocked) {
			return { isBlocked: true, isSilenced: false, isQuarantined: false, reason: 'blocked' };
		}

		const isSilenced = this.utilityService.isSilencedHost(this.meta.silencedHosts, host);

		const instance = await this.instancesRepository.findOneBy({ host });
		const isQuarantined = instance?.quarantineLimited ?? false;

		return {
			isBlocked: false,
			isSilenced,
			isQuarantined,
			reason: isQuarantined ? 'quarantined' : isSilenced ? 'silenced' : undefined,
		};
	}

	/**
	 * ActivityPubリクエストのアクセス制御を行います
	 * @param request FastifyRequest
	 * @returns アクセス許可の場合はnull、拒否の場合は理由を含むオブジェクト
	 */
	@bindThis
	public async checkAccess(request: FastifyRequest, allowLimitedHosts = false): Promise<{
		blocked: boolean;
		reason: string;
		host?: string;
	} | null> {
		const remoteHost = this.extractRemoteHostFromRequest(request);

		if (!remoteHost) {
			// リモートホストが特定できない場合はアクセスを許可
			// (通常のブラウザーやその他のクライアントからのアクセス)
			return null;
		}

		// インスタンス制限をチェック
		const restrictions = await this.checkInstanceRestrictions(remoteHost);

		// isBlocked と isQuarantined は常に拒否。
		// isSilenced は allowLimitedHosts が true の場合のみ許可。
		const shouldDeny = restrictions.isBlocked || restrictions.isQuarantined || (!allowLimitedHosts && restrictions.isSilenced);
		if (shouldDeny) {
			this.logger.info(`ActivityPub access denied from ${remoteHost}: ${restrictions.reason}`, {
				host: remoteHost,
				reason: restrictions.reason,
				userAgent: request.headers['user-agent'],
				path: request.url,
			});

			return {
				blocked: true,
				reason: restrictions.reason ?? 'restricted',
				host: remoteHost,
			};
		}

		// デバッグ用：許可されたアクセスもログ出力（verbose level）
		this.logger.debug(`ActivityPub access allowed from ${remoteHost}`, {
			host: remoteHost,
			userAgent: request.headers['user-agent'],
			path: request.url,
		});

		// アクセス許可
		return null;
	}
}
