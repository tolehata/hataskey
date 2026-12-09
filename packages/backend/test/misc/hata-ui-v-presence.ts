/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HataUiVPresenceService のテストの組み立て（メモリと Redis の両方のテストで使う）。
// DB と Nest を使わず、ロール・ブロック・人の形・知らせを作り物に差し替える。

import { EventEmitter } from 'node:events';
import { vi } from 'vitest';
import { HataUiVPresenceService } from '@/core/HataUiVPresenceService.js';
import type { PresenceStore } from '@/core/hata-ui-v/presence-store.js';
import type { MiUser } from '@/models/User.js';

export type Published = { channel: string; type: string; body: Record<string, unknown> };

export const lite = (id: string) => ({ id, username: id, host: null, avatarUrl: null });

export const user = (id: string, extra: Partial<MiUser> = {}) =>
	({ id, username: id, host: null, isSuspended: false, isDeleted: false, ...extra }) as MiUser;

export const ids = (members: { id: string }[]) => members.map(m => m.id);

export function presenceFixture(store: PresenceStore, opts: { roomIdPrefix?: string } = {}) {
	const upper = new Set<string>(); // 2F の方針（canUseHatabonfireUpperFloor）がある人
	const blocks: [string, string][] = []; // [ブロックした人, された人]
	const published: Published[] = [];
	const subscriber = new EventEmitter();
	const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
	let rooms = 0;
	const record = (channel: string, type: string, body: Record<string, unknown>) => {
		published.push({ channel, type, body });
		return Promise.resolve(1);
	};

	const service = new HataUiVPresenceService(
		store,
		subscriber as never,
		{ getUserPolicies: async (id: string) => ({ canUseHatabonfireUpperFloor: upper.has(id) }) } as never,
		{
			userBlockingCache: { fetch: async (id: string) => new Set(blocks.filter(([a]) => a === id).map(([, b]) => b)) },
			userBlockedCache: { fetch: async (id: string) => new Set(blocks.filter(([, b]) => b === id).map(([a]) => a)) },
		} as never,
		{
			pack: async (u: string | MiUser) => lite(typeof u === 'string' ? u : u.id),
			// 来た順に並べ直すのはサービスの役目。わざと逆の順で返す
			packMany: async (us: (string | MiUser)[]) => us.map(u => lite(typeof u === 'string' ? u : u.id)).reverse(),
		} as never,
		{ gen: () => `${opts.roomIdPrefix ?? 'room'}${++rooms}` } as never,
		{
			publishHataUiVRoomStream: (roomId: string, type: string, body: Record<string, unknown>) => record(`hataUiVRoom:${roomId}`, type, body),
			publishHataUiVUserStream: (userId: string, type: string, body: Record<string, unknown>) => record(`hataUiVUser:${userId}`, type, body),
		} as never,
		{ getLogger: () => logger } as never,
	);

	const of = (type: string) => published.filter(p => p.type === type);
	const internal = (type: string, body: Record<string, unknown>) =>
		subscriber.emit('message', 'host', JSON.stringify({ channel: 'internal', message: { type, body } }));

	return { service, upper, blocks, published, subscriber, logger, of, internal };
}

// 知らせを受けたあとの非同期の処理（メモリの保存は Promise だけで進む）を流しきる
export const flush = () => new Promise<void>(resolve => setImmediate(resolve));
