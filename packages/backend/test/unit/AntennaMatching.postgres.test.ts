/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { AntennaService } from '@/core/AntennaService.js';
import { MiAntenna, MiUser, MiUserList, MiUserListMembership } from '@/models/_.js';

// 試験用の DB で、イベントの出ない削除（リスト自体・利用者の CASCADE）の直後の照合を確かめる。
let db: DataSource;
beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => {
	await db?.destroy();
});

test('リストの追加・削除・リスト自体の削除・利用者の削除が、次のノートから効く', async () => {
	await db.getRepository(MiUser).insert(['wsowner', 'wsalice', 'wsbob'].map(id => ({ id, username: id, usernameLower: id })) as never);
	await db.getRepository(MiUserList).insert(['wsl1', 'wsl2', 'wsl3'].map(id => ({ id, userId: 'wsowner', name: id })) as never);
	const memberships = db.getRepository(MiUserListMembership);
	const join = (userListId: string, userId: string) => memberships.insert({ id: `${userListId}${userId}`, userId, userListId, userListUserId: 'wsowner' });
	await join('wsl1', 'wsalice');
	await join('wsl2', 'wsalice');
	await join('wsl2', 'wsbob');
	await db.getRepository(MiAntenna).insert(['wsl1', 'wsl2', 'wsl3'].map(id => ({
		id: `an${id}`, lastUsedAt: new Date(), userId: 'wsowner', name: id, src: 'list', userListId: id, keywords: [['hello']], excludeKeywords: [], withFile: false,
	})) as never);

	const find = vi.spyOn(memberships, 'find');
	const service = new AntennaService(
		{ pipeline: () => ({ exec: async () => [] }) } as never, new EventEmitter() as never, db.getRepository(MiAntenna) as never, memberships as never,
		{} as never, {} as never, {} as never, { push: () => {} } as never,
	);
	const match = async (userId: string) => (await service.addNoteToAntennas(
		{ id: 'n1', userId, text: 'Hello', cw: null, visibility: 'public', replyId: null, fileIds: [] } as never,
		{ id: userId, username: userId, host: null, isBot: false },
	)).map(a => a.id).sort();

	expect(await match('wsalice')).toEqual(['anwsl1', 'anwsl2']);
	expect(await match('wsbob')).toEqual(['anwsl2']);
	expect(find).toHaveBeenCalledTimes(2);

	await join('wsl3', 'wsalice');
	expect(await match('wsalice')).toEqual(['anwsl1', 'anwsl2', 'anwsl3']);
	await memberships.delete({ userId: 'wsalice', userListId: 'wsl1' });
	expect(await match('wsalice')).toEqual(['anwsl2', 'anwsl3']);
	await db.getRepository(MiUserList).delete('wsl2');
	expect(await match('wsalice')).toEqual(['anwsl3']);
	expect(await match('wsbob')).toEqual([]);
	await db.getRepository(MiUser).delete('wsalice');
	expect(await match('wsalice')).toEqual([]);
});
