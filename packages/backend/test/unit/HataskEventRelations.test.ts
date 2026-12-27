/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-26): 予定の一覧・参加の回答・回答者の一覧で、ブロック関係と凍結を見る。

import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { And, DataSource, Equal, In, type FindOperator, type FindManyOptions } from 'typeorm';
import { entities } from '@/postgres.js';
import { MiHataskEvent } from '@/models/HataskEvent.js';
import { MiHataskRsvp } from '@/models/HataskRsvp.js';
import { MiUser } from '@/models/User.js';
import ListEndpoint from '@/server/api/endpoints/hatask/events/list.js';
import RsvpEndpoint from '@/server/api/endpoints/hatask/events/rsvp.js';
import { packHataskEvent } from '@/server/api/endpoints/hatask/events/_shared.js';
import { visibleHataskEventUser } from '@/server/api/endpoints/hatask/events/_visibility.js';
import { hataskSqlite } from '../hatask-sqlite.js';

const me = (id: string) => ({ id }) as never;
const event = (overrides: Partial<MiHataskEvent> = {}): MiHataskEvent => ({ id: 'event', userId: 'owner', user: null, title: '予定', emoji: '📅', date: '2030-09-10', dateEnd: '', timeStart: '', timeEnd: '', allDay: true, color: '#123456', rsvp: true, rsvpClosed: false, visibility: 'public', visibleUserIds: [], createdAt: new Date('2026-09-10'), ...overrides });

const { query } = hataskSqlite(`
	CREATE TABLE "user" (id TEXT PRIMARY KEY, "isSuspended" boolean DEFAULT FALSE, "isDeleted" boolean DEFAULT FALSE);
	CREATE TABLE blocking ("blockerId" TEXT, "blockeeId" TEXT);
	INSERT INTO "user" (id) VALUES ('owner'), ('friend'), ('blocked'), ('blocker'), ('stranger');
	INSERT INTO "user" VALUES ('suspended', TRUE, FALSE), ('deleted', FALSE, TRUE);
	INSERT INTO blocking VALUES ('owner', 'blocked'), ('blocker', 'owner'), ('stranger', 'friend');
`);

// 条件の SQL を実際に流して、残る利用者を返す
function visibleUsers(viewerId: string): string[] {
	const operator = visibleHataskEventUser(viewerId);
	expect(operator.objectLiteralParameters).toEqual({ eventViewerId: viewerId });
	return query(`SELECT u.id FROM "user" u WHERE ${operator.getSql!('u.id').replaceAll(':eventViewerId', '$1')} ORDER BY u.id`, [viewerId]).map(row => String(row.id));
}

const usersRepository = {
	find: vi.fn(async ({ where: { id } }: { where: { id: FindOperator<string> } }) => {
		const [ids, relation] = id.value as unknown as [FindOperator<string>, FindOperator<string> | undefined];
		const users = (ids.value as unknown as string[]).map(userId => ({ id: userId, username: userId, avatarUrl: null }));
		if (relation == null) return users; // 作成者の名前には条件を付けない
		const visible = visibleUsers((relation.objectLiteralParameters as { eventViewerId: string }).eventViewerId);
		return users.filter(user => visible.includes(user.id));
	}),
	existsBy: async (where: { id: FindOperator<string> }) => {
		const [author, relation] = where.id.value as unknown as [FindOperator<string>, FindOperator<string>];
		return visibleUsers((relation.objectLiteralParameters as { eventViewerId: string }).eventViewerId).includes(author.value);
	},
};

describe('予定とブロック・凍結', () => {
	const db = new DataSource({ type: 'postgres', entities });
	beforeAll(async () => { await (db as unknown as { buildMetadatas: () => Promise<void> }).buildMetadatas(); });
	beforeEach(() => { usersRepository.find.mockClear(); });

	test('ブロックは両方向で効き、凍結・削除された人も除く。ほかの人どうしのブロックは関係しない', () => {
		expect(visibleUsers('owner')).toEqual(['friend', 'owner', 'stranger']);
		expect(visibleUsers('blocked')).toEqual(['blocked', 'blocker', 'friend', 'stranger']);
	});

	test('一覧は、件数で切る前に SQL で作者を絞り、自分の予定は条件なしで残す', async () => {
		let sql = '';
		let parameters: Record<string, unknown> = {};
		const find = vi.fn(async (options: FindManyOptions<MiHataskEvent>) => {
			const builder = db.createQueryBuilder(MiHataskEvent, 'event').setFindOptions(options);
			sql = builder.getQuery();
			parameters = builder.getParameters();
			return [];
		});
		await new ListEndpoint({ find } as never, {} as never, {} as never).exec({ includeExpired: true }, me('owner'), null, null);
		const [where] = /WHERE[\s\S]*(?=ORDER BY)/.exec(sql)!;
		expect(where.match(/person\.id = "event"\."userId"/g)).toHaveLength(2);
		expect(where.match(/blocking\."blockeeId" = "event"\."userId"/g)).toHaveLength(2);
		expect(where).toMatch(/ OR \(+"event"\."userId" = :orm_param_\d+\)+ OR /);
		expect(parameters).toMatchObject({ eventViewerId: 'owner' });
		expect(sql).toMatch(/LIMIT 30/);
	});

	test('ID の条件と組み合わせても、列と引数が正しく入る', () => {
		for (const id of [Equal('owner'), In(['owner', 'friend'])]) {
			const builder = db.createQueryBuilder(MiUser, 'target').setFindOptions({ where: { id: And(id, visibleHataskEventUser('viewer')) } });
			const [sql, parameters] = builder.getQueryAndParameters();
			expect(sql).toContain('person.id = "target"."id"');
			expect(sql).not.toContain(':eventViewerId');
			expect(parameters).toContain('viewer');
		}
	});

	test.each([['friend', true], ['owner', true], ['blocked', false], ['blocker', false]])('%s の参加の回答は %s', async (userId, allowed) => {
		const insert = vi.fn();
		const manager = { query: async () => [], getRepository: (entity: unknown) => entity === MiHataskEvent ? { findOne: async () => event() } : entity === MiHataskRsvp ? { findOneBy: async () => null, insert } : usersRepository };
		const result = new RsvpEndpoint({ transaction: async (run: (m: unknown) => unknown) => run(manager) } as never, { gen: () => 'rsvp' } as never)
			.exec({ eventId: 'event', status: 'going' }, me(userId), null, null);
		if (allowed) await expect(result).resolves.toEqual({ id: 'rsvp', status: 'going' });
		else await expect(result).rejects.toMatchObject({ code: 'NO_SUCH_EVENT' });
		expect(insert).toHaveBeenCalledTimes(allowed ? 1 : 0);
	});

	test('凍結された人の予定には回答できない', async () => {
		const manager = { query: async () => [], getRepository: (entity: unknown) => entity === MiHataskEvent ? { findOne: async () => event({ userId: 'suspended' }) } : usersRepository };
		await expect(new RsvpEndpoint({ transaction: async (run: (m: unknown) => unknown) => run(manager) } as never, {} as never)
			.exec({ eventId: 'event', status: 'going' }, me('friend'), null, null)).rejects.toMatchObject({ code: 'NO_SUCH_EVENT' });
	});

	test('回答者の一覧から、見る人とブロック関係にある人と凍結された人を除き、並びは保つ', async () => {
		const responses = ['stranger', 'blocked', 'suspended', 'friend', 'blocker', 'deleted'].map(userId => ({ eventId: 'event', userId, status: 'going', respondedAt: new Date() }));
		const rsvps = { find: async () => responses } as never;
		const ids = async (viewerId: string) => (await packHataskEvent(event(), viewerId, rsvps, usersRepository as never)).rsvpResponses.map(row => row.userId);
		expect(await ids('owner')).toEqual(['stranger', 'friend']);
		expect(await ids('blocked')).toEqual(['stranger', 'blocked', 'friend', 'blocker']);
		expect(usersRepository.find).toHaveBeenCalledTimes(4);
	});
});
