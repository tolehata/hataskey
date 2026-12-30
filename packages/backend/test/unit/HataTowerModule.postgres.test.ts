/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// つみつみハタキュの登録漏れを見つける。本物の module を立ち上げ、チャンネルと API が取り出せて動くことを確かめる。

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { ModuleRef } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { ServerModule } from '@/server/ServerModule.js';
import { ChannelsService } from '@/server/api/stream/ChannelsService.js';
import { ServerService } from '@/server/ServerService.js';
import * as endpoints from '@/server/api/endpoint-list.js';
import { endpointRegistry } from '@/server/api/endpoint-registry.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiBlocking, MiUser } from '@/models/_.js';

const NAMES = ['start', 'register', 'ranking', 'rooms', 'create-room', 'join-room', 'leave-room', ...['preview', 'create', 'list-mine', 'delete', 'pool', 'report'].map(n => `materials/${n}`)];
let app: TestingModule;
let db: DataSource;

beforeAll(async () => {
	app = await Test.createTestingModule({ imports: [GlobalModule, ServerModule] }).compile();
	await app.init();
	db = app.get(DI.db);
}, 120000);
afterAll(async () => {
	// HTTP の待ち受けは始めていないので、その後片付けは要らない
	vi.spyOn(ServerService.prototype, 'dispose').mockResolvedValue(undefined);
	await app?.close();
});

const call = async (name: string, params: object, me: MiUser | null): Promise<any> => {
	const { handler } = endpointRegistry.find(e => e.name === `hata/tower/${name}`)!;
	return await (await app.select(ServerModule).get(ModuleRef, { strict: true }).create(handler)).exec(params as never, me as never, null);
};

async function createUser() {
	const id = genAidx(Date.now());
	await db.getRepository(MiUser).insert({ id, username: id, usernameLower: id });
	return await db.getRepository(MiUser).findOneByOrFail({ id });
}

test('チャンネルを取り出せ、本体のログインだけに限っている', () => {
	const service = app.get(ChannelsService, { strict: false }).getChannelService('hataTowerRoom');
	expect(service).toMatchObject({ shouldShare: false, requireCredential: true, kind: null });
});

test('13 の API があり、順位と素材の抽選だけログイン不要', () => {
	const found = Object.entries(endpoints).filter(([name]) => name.startsWith('hata/tower/'));
	expect(found.map(([name]) => name).sort()).toEqual(NAMES.map(n => `hata/tower/${n}`).sort());
	expect(found.filter(([, e]) => !e.meta.requireCredential).map(([name]) => name)).toEqual(['hata/tower/ranking', 'hata/tower/materials/pool']);
});

test('一人用：札を受け取り、記録を送ると順位に載る', async () => {
	const me = await createUser();
	const { ticket } = await call('start', { mode: 'hatakyu' }, me);
	await expect(call('register', { ticket, height: 99999, placed: 5, fallen: 3 }, me)).rejects.toMatchObject({ code: 'IMPLAUSIBLE' });
	await expect(call('register', { ticket, height: 50, placed: 5, fallen: 3 }, me)).rejects.toMatchObject({ code: 'INVALID_TICKET' });
	await db.query('INSERT INTO hata_tower_best ("userId", mode, height, placed, "achievedAt") VALUES ($1, \'hatakyu\', 500, 12, now())', [me.id]);
	const { entries, mine } = await call('ranking', { mode: 'hatakyu' }, me);
	expect(mine).toMatchObject({ height: 500, placed: 12 });
	expect(entries.find((e: any) => e.user.id === me.id)).toMatchObject({ rank: mine.rank, height: 500, placed: 12 });
	expect((await call('ranking', { mode: 'hatakyu' }, null)).mine).toBeNull();
});

test('部屋：作る・一覧・入る・抜けるが通り、入れない理由を返す', async () => {
	const [host, guest, blocked] = [await createUser(), await createUser(), await createUser()];
	await db.getRepository(MiBlocking).insert({ id: genAidx(Date.now()), blockerId: host.id, blockeeId: blocked.id });
	const room = await call('create-room', { isPublic: true }, host);
	expect((await call('rooms', {}, guest)).map((r: any) => r.code)).toContain(room.code);
	expect((await call('rooms', {}, blocked)).map((r: any) => r.code)).not.toContain(room.code);
	await expect(call('join-room', { code: room.code }, blocked)).rejects.toMatchObject({ code: 'CANNOT_JOIN' });
	await expect(call('join-room', { code: '000000' }, guest)).rejects.toMatchObject({ code: 'NO_SUCH_ROOM' });
	expect((await call('join-room', { code: room.code }, guest)).players.map((p: any) => p.user.id)).toEqual([host.id, guest.id]);
	await call('leave-room', { code: room.code }, guest);
	await call('leave-room', { code: room.code }, host);
	expect((await call('rooms', {}, guest)).map((r: any) => r.code)).not.toContain(room.code);
});

test('素材の部屋と、素材の一人用の順位を選べる', async () => {
	const host = await createUser();
	const room = await call('create-room', { isPublic: false, mode: 'materials' }, host);
	expect(room).toMatchObject({ mode: 'materials', poolId: null });
	await call('leave-room', { code: room.code }, host);
	expect((await call('create-room', { isPublic: false }, host)).mode).toBe('hatakyu');

	expect(await call('start', { mode: 'materials' }, host)).toMatchObject({ ticket: expect.any(String) });
	await db.query('INSERT INTO hata_tower_best ("userId", mode, height, placed, "achievedAt") VALUES ($1, \'materials\', 300, 8, now())', [host.id]);
	expect((await call('ranking', { mode: 'materials' }, host)).mine).toMatchObject({ height: 300 });
	expect((await call('ranking', { mode: 'hatakyu' }, host)).mine).toBeNull();
});
