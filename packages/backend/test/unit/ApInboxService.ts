/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { setImmediate } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import { ApInboxService } from '@/core/activitypub/ApInboxService.js';
import type { IUpdate } from '@/core/activitypub/type.js';
import type { MiRemoteUser } from '@/models/User.js';

const actorUri = 'https://remote.example/users/alice';

// 旗鯖fork: 終わるたびにやり直すのをやめ、Redis の鍵がある間（6 時間）は試さない
test('stale actor refreshes coalesce while pending and wait for the cooldown after either outcome', async () => {
	const refresh = Promise.withResolvers<void>();
	const refreshActor = vi.fn().mockReturnValueOnce(refresh.promise)
		.mockRejectedValueOnce(new Error('fetch failed')).mockResolvedValue(undefined);
	const updatePerson = vi.fn((uri: string, resolver?: object) => resolver ? Promise.resolve() : refreshActor(uri));
	const person = { type: 'Person', id: actorUri };
	const resolver = { resolve: vi.fn().mockResolvedValue(person) };
	const error = vi.fn();
	const keys = new Set<string>();
	const set = vi.fn(async (key: string, ..._: unknown[]) => keys.has(key) ? null : (keys.add(key), 'OK'));
	const latest: { lastFetchedAt: Date | null } = { lastFetchedAt: null };
	// 裏の更新は DB と Redis を待ってから始まる
	const settle = async () => { for (let i = 0; i < 3; i++) await setImmediate(); };
	const service: ApInboxService = Object.assign(Object.create(ApInboxService.prototype), {
		staleActorRefreshes: new Set(),
		apResolverService: { createResolver: () => resolver },
		apPersonService: { updatePerson },
		usersRepository: { findOne: async () => latest },
		redisClient: { set },
		logger: { error, debug: vi.fn() },
	});
	const actor = { id: 'alice', uri: actorUri, lastFetchedAt: null } as MiRemoteUser;
	const deliver = () => service.performActivity(actor, { type: 'Unknown' });

	await Promise.all(Array.from({ length: 50 }, deliver));
	await settle();
	expect(refreshActor.mock.calls).toEqual([[actorUri]]);
	// 旗鯖fork: Hataskey の Update の処理はノートの編集のために活動の id を読む
	const update: IUpdate = { type: 'Update', id: `${actorUri}#update`, actor: actorUri, object: person };
	await expect(service.performActivity(actor, update)).resolves.toBe('ok: Person updated');
	expect(updatePerson).toHaveBeenLastCalledWith(actorUri, resolver, person);
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(1);

	refresh.resolve();
	await settle();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(1);
	expect(set).toHaveBeenLastCalledWith('stale-actor-refresh:alice', '1', 'EX', 60 * 60 * 6, 'NX');

	// 待ち時間が過ぎると 1 回だけ試し、失敗しても次の待ち時間まで試さない
	keys.clear();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(2);
	expect(error).toHaveBeenCalledWith(new Error('fetch failed'));
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(2);

	keys.clear();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(3);

	// DB ではもう新しくなっているなら、鍵も使わずにやめる
	keys.clear();
	latest.lastFetchedAt = new Date();
	await deliver();
	await settle();
	expect(refreshActor).toHaveBeenCalledTimes(3);
	expect(keys.size).toBe(0);
});
