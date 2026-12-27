/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import https from 'node:https';
import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import push from 'web-push';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { Packed } from '@/misc/json-schema.js';
import { getNoteSummary } from '@/misc/get-note-summary.js';
import type { MiMeta, MiSwSubscription, SwSubscriptionsRepository } from '@/models/_.js';
import { bindThis } from '@/decorators.js';
import { RedisKVCache } from '@/misc/cache.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';

// 旗鯖fork: 通知 1 件ごとに購読の全部へ送るので、数と時間に上限を置く
/** 1 人が持てる購読（端末・ブラウザ）の数 */
export const MAX_PUSH_SUBSCRIPTIONS = 32;
/** 送り始めてから、応答を受け取り終えるまでの上限 */
const PUSH_TIMEOUT_MS = 10 * 1000;
/** 応答の本文は使わない。これを超えて送ってくる相手とは切る */
const PUSH_MAX_RESPONSE_BYTES = 64 * 1024;

// Defined also packages/sw/types.ts#L13
type PushNotificationsTypes = {
	'notification': Packed<'Notification'>;
	'unreadAntennaNote': {
		antenna: { id: string, name: string };
		note: Packed<'Note'>;
	};
	'readAllNotifications': { ids: string[] };
	'readNotification': { id: string };
	'notificationChanged': { ids: string[] };
	newChatMessage: Packed<'ChatMessage'>;
};

// Reduce length because push message servers have character limits
function truncateBody<T extends keyof PushNotificationsTypes>(type: T, body: PushNotificationsTypes[T]): PushNotificationsTypes[T] {
	if (typeof body !== 'object') return body;

	return {
		...body,
		...(('note' in body && body.note) ? {
			note: {
				...body.note,
				// textをgetNoteSummaryしたものに置き換える
				text: getNoteSummary(('type' in body && body.type === 'renote') ? body.note.renote as Packed<'Note'> : body.note),

				cw: undefined,
				reply: undefined,
				renote: undefined,
				user: type === 'notification' ? undefined as any : body.note.user,
			},
		} : {}),
	};
}

@Injectable()
export class PushNotificationService implements OnApplicationShutdown {
	private subscriptionsCache: RedisKVCache<MiSwSubscription[]>;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.swSubscriptionsRepository)
		private swSubscriptionsRepository: SwSubscriptionsRepository,

		private httpRequestService: HttpRequestService,
	) {
		this.subscriptionsCache = new RedisKVCache<MiSwSubscription[]>(this.redisClient, 'userSwSubscriptions', {
			lifetime: 1000 * 60 * 60 * 1, // 1h
			memoryCacheLifetime: 1000 * 60 * 3, // 3m
			// 旗鯖fork: 上限を設ける前からの購読が多くても、新しい物だけに送る
			fetcher: (key) => this.swSubscriptionsRepository.find({
				where: { userId: key },
				order: { id: 'DESC' },
				take: MAX_PUSH_SUBSCRIPTIONS,
			}),
			toRedisConverter: (value) => JSON.stringify(value),
			fromRedisConverter: (value) => JSON.parse(value),
		});
	}

	@bindThis
	public isValidEndpoint(endpoint: string): boolean {
		let url: URL;
		try {
			url = new URL(endpoint);
		} catch {
			return false;
		}

		if (url.protocol !== 'https:') return false;
		if (url.username !== '' || url.password !== '') return false;

		return true;
	}

	@bindThis
	public async pushNotification<T extends keyof PushNotificationsTypes>(userId: string, type: T, body: PushNotificationsTypes[T]) {
		if (!this.meta.enableServiceWorker || this.meta.swPublicKey == null || this.meta.swPrivateKey == null) return;
		// 旗鯖fork: 連絡先に使えるのは https の URL だけで、http のサーバー（手元の試しなど）では web-push が例外を投げる。送れないので何もしない
		if (!this.config.url.startsWith('https://')) return;

		// アプリケーションの連絡先と、サーバーサイドの鍵ペアの情報を登録
		push.setVapidDetails(this.config.url,
			this.meta.swPublicKey,
			this.meta.swPrivateKey);

		const subscriptions = await this.subscriptionsCache.fetch(userId);

		for (const subscription of subscriptions) {
			if ([
				'readAllNotifications', 'readNotification', 'notificationChanged',
			].includes(type) && !subscription.sendReadMessage) continue;

			if (!this.isValidEndpoint(subscription.endpoint)) continue;

			const pushSubscription = {
				endpoint: subscription.endpoint,
				keys: {
					auth: subscription.auth,
					p256dh: subscription.publickey,
				},
			};

			// 旗鯖fork: web-push の sendNotification は応答の本文を上限なしで貯めるので、組み立てだけを任せて自分で送る
			this.postToEndpoint(pushSubscription, JSON.stringify({
				type,
				body: (type === 'notification' || type === 'unreadAntennaNote') ? truncateBody(type, body) : body,
				userId,
				dateTime: Date.now(),
			})).then(async statusCode => {
				if (statusCode === 410 || statusCode === 404) {
					await this.swSubscriptionsRepository.delete({
						userId: userId,
						endpoint: subscription.endpoint,
						auth: subscription.auth,
						publickey: subscription.publickey,
					});
					this.refreshCache(userId);
				}
			}).catch(() => {
				// 届かなかった通知は送り直さない
			});
		}
	}

	/** 旗鯖fork: 購読の宛先へ 1 度だけ送り、状態コードを返す。本文は読み捨てる */
	@bindThis
	private async postToEndpoint(subscription: push.PushSubscription, payload: string): Promise<number> {
		const details = push.generateRequestDetails(subscription, payload);
		const agent = this.httpRequestService.getAgentForHttps(new URL(details.endpoint));

		return await new Promise<number>((resolve, reject) => {
			const req = https.request(details.endpoint, { method: details.method, headers: details.headers, agent }, res => {
				resolve(res.statusCode ?? 0);
				let received = 0;
				res.on('data', (chunk: Buffer) => {
					received += chunk.length;
					if (received > PUSH_MAX_RESPONSE_BYTES) req.destroy();
				});
				// 状態コードは受け取り済みなので、本文の途中で切れても構わない
				res.on('error', () => {});
			});
			const timer = setTimeout(() => req.destroy(new Error('Push request timed out')), PUSH_TIMEOUT_MS);
			req.on('close', () => clearTimeout(timer));
			req.on('error', reject);
			req.end(details.body);
		});
	}

	@bindThis
	public refreshCache(userId: string): void {
		this.subscriptionsCache.refresh(userId);
	}

	@bindThis
	public dispose(): void {
		this.subscriptionsCache.dispose();
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
