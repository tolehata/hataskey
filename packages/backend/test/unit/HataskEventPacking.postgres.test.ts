/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { And, In, type DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { GlobalModule } from '@/GlobalModule.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiBlocking, MiUser } from '@/models/_.js';
import { MiHataskEvent } from '@/models/HataskEvent.js';
import { MiHataskRsvp } from '@/models/HataskRsvp.js';
import ListEndpoint from '@/server/api/endpoints/hatask/events/list.js';
import OwnedEndpoint from '@/server/api/endpoints/hatask/events/owned.js';
import { packHataskEvent } from '@/server/api/endpoints/hatask/events/_shared.js';
import { canViewHataskEvent, visibleHataskEventUser } from '@/server/api/endpoints/hatask/events/_visibility.js';

type PackedEvent = Awaited<ReturnType<typeof packHataskEvent>>;

const names = ['owner', 'friend', 'member', 'blocked', 'blocker', 'suspended', 'deleted', 'stranger'];

describe('共有の予定の一覧の組み立て（実際の DB）', () => {
	let app: TestingModule;
	let db: DataSource;
	const users: Record<string, string> = {};
	const id = () => genAidx(Date.now());

	/** 予定 1 件ごとに引く、まとめる前の回答者の求め方。 */
	async function respondersOneByOne(eventId: string, viewerId: string) {
		const event = await db.getRepository(MiHataskEvent).findOneByOrFail({ id: eventId });
		if (!event.rsvp) return [];
		const rsvps = (await db.getRepository(MiHataskRsvp).find({ where: { eventId } })).filter(rsvp => canViewHataskEvent(event, rsvp.userId));
		const people = rsvps.length === 0 ? [] : await db.getRepository(MiUser).findBy({ id: And(In(rsvps.map(rsvp => rsvp.userId)), visibleHataskEventUser(viewerId)) });
		return rsvps.flatMap(rsvp => {
			const user = people.find(person => person.id === rsvp.userId);
			return user == null ? [] : [{ userId: user.id, username: user.username, avatarUrl: user.avatarUrl, status: rsvp.status, respondedAt: rsvp.respondedAt.toISOString() }];
		});
	}

	async function countQueries<T>(run: () => Promise<T>): Promise<[T, number]> {
		const query = vi.spyOn(PostgresQueryRunner.prototype, 'query');
		try {
			const result = await run();
			return [result, query.mock.calls.length];
		} finally {
			query.mockRestore();
		}
	}

	const list = (viewer: string, limit = 50): Promise<PackedEvent[]> => new ListEndpoint(db.getRepository(MiHataskEvent) as never, db.getRepository(MiHataskRsvp) as never, db.getRepository(MiUser) as never)
		.exec({ limit, includeExpired: false }, { id: users[viewer] } as never, null, null);
	const owned = (viewer: string): Promise<PackedEvent[]> => new OwnedEndpoint(db.getRepository(MiHataskEvent) as never, db.getRepository(MiHataskRsvp) as never, db.getRepository(MiUser) as never)
		.exec({ limit: 100 }, { id: users[viewer] } as never, null, null);

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		for (const name of names) {
			users[name] = id();
			await db.getRepository(MiUser).insert({
				id: users[name], username: name + users[name], usernameLower: name + users[name], avatarUrl: name === 'friend' ? 'https://cherrypick.local/a.png' : null,
				isSuspended: name === 'suspended', isDeleted: name === 'deleted',
			});
		}
		for (const [blocker, blockee] of [['owner', 'blocked'], ['blocker', 'owner'], ['stranger', 'friend']]) {
			await db.getRepository(MiBlocking).insert({ id: id(), blockerId: users[blocker], blockeeId: users[blockee] });
		}
		for (let i = 0; i < 24; i++) {
			const eventId = id();
			const specified = i % 4 === 1;
			await db.getRepository(MiHataskEvent).insert({
				id: eventId, userId: users[names[i % 3 === 0 ? 0 : i % names.length]], title: `予定${i}`, emoji: '📅', date: `2099-01-${String(1 + i).padStart(2, '0')}`, dateEnd: '',
				timeStart: '', timeEnd: '', allDay: true, color: '#123456', rsvp: i % 5 !== 0, rsvpClosed: false,
				visibility: specified ? 'specified' : 'public', visibleUserIds: specified ? [users.member, users.blocked, users.suspended] : [], createdAt: new Date(1790000000000 + i),
			});
			// 予定ごとに順をずらして答える
			for (let k = 0; k < names.length; k++) {
				await db.getRepository(MiHataskRsvp).insert({
					id: id(), eventId, userId: users[names[(i + k) % names.length]], status: ['going', 'maybe', 'declined'][(i + k) % 3], respondedAt: new Date(1790000100000 + i * 1000 + k),
				});
			}
		}
	}, 120000);

	afterAll(async () => {
		await db.getRepository(MiUser).delete({ id: In(Object.values(users)) });
		await app.close();
	});

	test('どの閲覧者でも、1 件ずつ引いたときと同じ回答者・作成者・並びになる', async () => {
		for (const viewer of names) {
			for (const events of [await list(viewer), await owned(viewer)]) {
				for (const event of events) {
					expect(event.rsvpResponses, `${viewer} ${event.title}`).toEqual(await respondersOneByOne(event.id, users[viewer]));
					const creator = await db.getRepository(MiUser).findOneByOrFail({ id: event.userId });
					expect(event).toMatchObject({ username: creator.username, avatarUrl: creator.avatarUrl, isOwner: event.userId === users[viewer] });
					const stored = await db.getRepository(MiHataskEvent).findOneByOrFail({ id: event.id });
					expect(await packHataskEvent(stored, users[viewer], db.getRepository(MiHataskRsvp) as never, db.getRepository(MiUser) as never)).toEqual(event);
				}
			}
		}
	});

	test('ブロック関係にある人・凍結された人・公開範囲の外の人の回答は出ない', async () => {
		const rows = (await list('owner')).flatMap(event => event.rsvpResponses.map(response => ({ response: response.userId, event })));
		expect(rows.length).toBeGreaterThan(0);
		for (const name of ['blocked', 'blocker', 'suspended', 'deleted']) expect(rows.map(row => row.response)).not.toContain(users[name]);
		expect(rows.filter(row => row.event.visibility === 'specified').map(row => row.response).filter(userId => ![users.owner, users.member].includes(userId))).toEqual([]);
	});

	test('SQL の本数は、予定と回答者の数で増えない', async () => {
		const [few, fewCount] = await countQueries(() => list('friend', 2));
		const [many, manyCount] = await countQueries(() => list('friend'));
		expect([few.length, many.length > 10]).toEqual([2, true]);
		expect([fewCount, manyCount]).toEqual([4, 4]);
	});
});
