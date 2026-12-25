/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner.js';
import { In, type DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { AutoRenoteService } from '@/core/AutoRenoteService.js';
import { NoteCreateService } from '@/core/NoteCreateService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { RoleService } from '@/core/RoleService.js';
import { DI } from '@/di-symbols.js';
import { AUTO_RENOTE_INACTIVITY_MS, autoRenoteMonth } from '@/misc/auto-renote.js';
import { isQuote, isRenote } from '@/misc/is-renote.js';
import { genAidx } from '@/misc/id/aidx.js';
import { MiAutoRenoteAttempt, MiAutoRenoteSchedule, MiAutoRenoteUsage } from '@/models/AutoRenote.js';
import { MiBlocking, MiChannel, MiNote, MiUser } from '@/models/_.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 変更前の private な処理を写して、同じ DB で比べる。 */

/** まとめ読みと、列に並ばない活動の記録を入れる前の処理の写し。変えていない所は今の実装を使う。 */
function legacyOf(service: AutoRenoteService, db: DataSource, noteEntityService: NoteEntityService): AutoRenoteService {
	return Object.assign(Object.create(service), {
		async usage(this: any, userId: string, now: Date) {
			const repository = db.getRepository(MiAutoRenoteUsage);
			let usage = await repository.findOneBy({ userId });
			if (!usage) {
				usage = repository.create({ userId, month: autoRenoteMonth(now), count: 0, lastUsedAt: new Date(0) });
				await repository.insert(usage);
			} else if (usage.month !== autoRenoteMonth(now)) {
				await repository.update({ userId, month: usage.month }, { month: autoRenoteMonth(now), count: 0 });
				usage = await repository.findOneByOrFail({ userId });
			}
			return usage;
		},
		async recordActivity(this: any, userId: string) {
			await this.withOwner(userId, async () => {
				await this.refresh(userId);
				await this.usage(userId, new Date());
				await db.getRepository(MiAutoRenoteUsage).createQueryBuilder().update()
					.set({ lastUsedAt: () => 'GREATEST("lastUsedAt", CURRENT_TIMESTAMP)' }).where('"userId" = :userId', { userId }).execute();
			});
		},
		async target(this: any, ownerId: string, noteId: string, viewerId = ownerId) {
			const note = await db.getRepository(MiNote).findOneBy({ id: noteId });
			if (!note || note.userId !== ownerId || note.visibility !== 'public' || (isRenote(note) && !isQuote(note))) return null;
			const author = await db.getRepository(MiUser).findOneBy({ id: note.userId });
			if (!author || author.isDeleted || author.isSuspended) return null;
			if (!await noteEntityService.isVisibleForMe(note, viewerId) || !await noteEntityService.isChannelVisibleForMe(note, viewerId)) return null;
			if (note.userId !== viewerId && await db.getRepository(MiBlocking).existsBy([
				{ blockerId: note.userId, blockeeId: viewerId }, { blockerId: viewerId, blockeeId: note.userId },
			])) return null;
			if (note.channelId) {
				const channel = await db.getRepository(MiChannel).findOneBy({ id: note.channelId });
				if (!channel || channel.isPrivate || !channel.allowRenoteToExternal) return null;
			}
			return note;
		},
		async refresh(this: any, userId: string) {
			await this.settle(userId);
			await this.flushNotifications(userId);
			const now = new Date();
			const usage = await this.usage(userId, now);
			const user = await db.getRepository(MiUser).findOneBy({ id: userId });
			const schedules = await db.getRepository(MiAutoRenoteSchedule).findBy({ userId, status: 'active' });
			const reason = await this.ownerReason(user, usage, now);
			if (reason) {
				await this.stop(schedules, reason);
			} else {
				const unavailable = [];
				for (const schedule of schedules) {
					if (!await this.target(userId, schedule.noteId)) unavailable.push(schedule);
				}
				await this.stop(unavailable, 'unavailable');
			}
			await this.flushNotifications(userId);
		},
	});
}

const NOTE_KINDS = [
	'ok', 'localOnly', 'quote', 'channel', 'replyInChannel', 'home', 'followers', 'specified', 'others', 'pureRenote', 'deleted',
	'privateChannel', 'noExternal', 'replyToHidden', 'quoteOfHidden', 'deletedLater', 'followersLater', 'channelClosedLater',
] as const;
type NoteKind = typeof NOTE_KINDS[number];

describe('自動リノートの問い合わせをまとめる前と後（実際の DB）', () => {
	let app: TestingModule;
	let db: DataSource;
	let service: AutoRenoteService;
	let legacy: AutoRenoteService;
	const base = new Date();
	const at = (ms: number) => new Date(base.getTime() + ms);
	let serial = 0;
	// 前と後で同じ ID にする（aidx の末尾の通し番号は、作るたびに進むので使わない）
	const id = () => genAidx(base.getTime() - 86400000 + serial).slice(0, 8) + 'test' + (serial++).toString(36).padStart(4, '0');
	const insert = (entity: { new (): object }, row: object) => db.getRepository(entity).insert(row as never);
	const users: string[] = [];
	const channels: string[] = [];
	const policies = new Map<string, object>();
	const notices: unknown[][] = [];
	const created: unknown[] = [];
	const failNoticeOnce = new Set<string>();

	async function addUser(patch: Partial<MiUser> = {}) {
		const userId = id();
		await insert(MiUser, { id: userId, username: `u${userId}`, usernameLower: `u${userId}`, ...patch });
		users.push(userId);
		return userId;
	}

	async function addNote(userId: string, patch: Partial<MiNote> = {}) {
		const noteId = id();
		await insert(MiNote, { id: noteId, userId, userHost: null, text: 'text', visibility: 'public', localOnly: false, deliveryTargets: null, ...patch });
		return noteId;
	}

	async function addChannel(userId: string, patch: Partial<MiChannel> = {}) {
		const channelId = id();
		await insert(MiChannel, { id: channelId, userId, name: 'channel', isPrivate: false, allowRenoteToExternal: true, ...patch });
		channels.push(channelId);
		return channelId;
	}

	const schedule = (userId: string, noteId: string, patch: Partial<MiAutoRenoteSchedule> = {}) => {
		const row = { id: id(), userId, noteId, frequency: 'daily', time: '09:00', weekday: 0, day: 1, status: 'active', createdAt: base, updatedAt: base, nextRunAt: at(-30000), lastRunAt: null, notificationPending: false, notificationId: null, notificationReason: null, adminReason: null, ...patch };
		return insert(MiAutoRenoteSchedule, row).then(() => row.id);
	};
	const usage = (userId: string, patch: Partial<MiAutoRenoteUsage> = {}) => insert(MiAutoRenoteUsage, { userId, month: autoRenoteMonth(base), count: 0, lastUsedAt: at(-3600000), ...patch });

	async function clear() {
		// 利用者に連なる予約・回数・attempt・ノートは、外部キーで一緒に消える
		if (users.length > 0) await db.getRepository(MiNote).delete({ userId: In(users) });
		if (channels.length > 0) await db.getRepository(MiChannel).delete({ id: In(channels) });
		if (users.length > 0) await db.getRepository(MiUser).delete({ id: In(users) });
		users.length = channels.length = notices.length = created.length = 0;
		policies.clear();
	}

	async function countQueries(work: () => Promise<unknown>) {
		const query = vi.spyOn(PostgresQueryRunner.prototype, 'query');
		try {
			await work();
			return query.mock.calls.length;
		} finally {
			query.mockRestore();
		}
	}

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		db = app.get(DI.db);
		service = app.get(AutoRenoteService);
		legacy = legacyOf(service, db, app.get(NoteEntityService));
	}, 120000);

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'], now: base });
		const roleService = app.get(RoleService);
		const getUserPolicies = roleService.getUserPolicies.bind(roleService);
		vi.spyOn(roleService, 'getUserPolicies').mockImplementation(async userId => ({ ...await getUserPolicies(userId), autoRenoteMonthlyLimit: 1000, ...policies.get(userId ?? '') }));
		// 保存（回数・証拠・ノート）までは本物を通し、そのあとの配信だけ止める
		const noteCreateService = app.get(NoteCreateService);
		vi.spyOn(noteCreateService as any, 'postNoteCreated').mockResolvedValue(undefined);
		const fetchAndCreate = noteCreateService.fetchAndCreate.bind(noteCreateService);
		vi.spyOn(noteCreateService, 'fetchAndCreate').mockImplementation(async (user, data) => {
			created.push({ userId: user.id, ...data, autoRenoteAttemptId: undefined });
			return await fetchAndCreate(user, data);
		});
		vi.spyOn(app.get(NotificationService), 'createNotificationAsync').mockImplementation(async (userId, type, data: any) => {
			// 1 つの知らせの中の予約の並びは、前から DB 任せで決まっていない
			notices.push([userId, type, { ...data, scheduleIds: data.scheduleIds.toSorted() }]);
			if (failNoticeOnce.delete(userId)) throw new Error('notification failed');
			return null;
		});
	});

	afterEach(async () => {
		await clear();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	afterAll(async () => {
		await app?.close();
	});

	/** 同じ ID・同じ中身のデータを作る。あとで変える物を返す */
	async function seed() {
		serial = 0;
		const stranger = await addUser();
		const hidden = await addChannel(stranger, { isPrivate: true });
		const open = await addChannel(stranger);
		const noExternal = await addChannel(stranger, { allowRenoteToExternal: false });
		const closing = await addChannel(stranger);
		const hiddenNote = await addNote(stranger, { channelId: hidden });
		const openNote = await addNote(stranger, { channelId: open });
		const strangerNote = await addNote(stranger);
		const later = { deleted: [] as string[], followers: [] as string[], closing, suspended: '' };
		const make = async (userId: string, kind: NoteKind) => {
			const noteId = await addNote(userId, {
				ok: {}, localOnly: { localOnly: true }, deleted: {}, deletedLater: {}, followersLater: {},
				quote: { renoteId: strangerNote }, pureRenote: { renoteId: strangerNote, text: null },
				channel: { channelId: open }, replyInChannel: { channelId: open, replyId: openNote, replyUserId: stranger },
				privateChannel: { channelId: hidden }, noExternal: { channelId: noExternal }, channelClosedLater: { channelId: closing },
				replyToHidden: { replyId: hiddenNote, replyUserId: stranger }, quoteOfHidden: { renoteId: hiddenNote },
				home: { visibility: 'home' as const }, followers: { visibility: 'followers' as const }, specified: { visibility: 'specified' as const, visibleUserIds: [userId] },
				others: { userId: stranger },
			}[kind]);
			if (kind === 'deleted') await db.getRepository(MiNote).delete(noteId);
			if (kind === 'deletedLater') later.deleted.push(noteId);
			if (kind === 'followersLater') later.followers.push(noteId);
			return noteId;
		};
		// 過ぎすぎ・今・この後の各時刻と、ノートの種類を、互いに素な周期で混ぜる
		const times = [-30000, 30000, -6 * 60000, 90000, -120000, 3600000, -5 * 60000];
		const fill = async (userId: string, count: number, kinds: readonly NoteKind[] = NOTE_KINDS) => {
			const noteIds: string[] = [];
			for (const kind of kinds) noteIds.push(await make(userId, kind));
			for (let i = 0; i < count; i++) await schedule(userId, noteIds[(i * 5) % noteIds.length], { nextRunAt: at(times[i % times.length]) });
			return noteIds;
		};

		const mixed = await addUser(); await usage(mixed); await fill(mixed, 95);
		const healthy = await addUser(); await usage(healthy, { month: '2000-01', count: 9 }); await fill(healthy, 9, ['ok', 'localOnly', 'channel', 'quote']);
		for (const patch of [{ isSuspended: true }, { isDeleted: true }, { movedToUri: 'https://example.com/users/moved' }]) {
			const userId = await addUser(patch); await usage(userId); await fill(userId, 4);
		}
		const noRole = await addUser(); policies.set(noRole, { canAutoRenote: false }); await usage(noRole); await fill(noRole, 4); failNoticeOnce.add(noRole);
		const noPublic = await addUser(); policies.set(noPublic, { canPublicNote: false }); await usage(noPublic); await fill(noPublic, 3);
		const quota = await addUser(); policies.set(quota, { autoRenoteMonthlyLimit: 2 }); await usage(quota, { count: 1 }); await fill(quota, 8, ['ok', 'deleted']);
		const absent = await addUser(); await usage(absent, { lastUsedAt: at(-AUTO_RENOTE_INACTIVITY_MS) }); await fill(absent, 5);
		const absentSoon = await addUser(); await usage(absentSoon, { lastUsedAt: at(-AUTO_RENOTE_INACTIVITY_MS + 30000) }); await fill(absentSoon, 5, ['ok', 'quote']);
		const noUsage = await addUser(); await fill(noUsage, 2, ['ok']);
		later.suspended = await addUser(); await usage(later.suspended); await fill(later.suspended, 4, ['ok']);
		for (const posted of [false, true]) {
			for (const status of ['active', 'paused'] as const) {
				const userId = await addUser(); await usage(userId); const [noteId] = await fill(userId, 3, ['ok', 'home']);
				const scheduleId = await schedule(userId, noteId, { status, nextRunAt: status === 'active' ? at(-60000) : null });
				await insert(MiAutoRenoteAttempt, { id: id(), userId, scheduleId, scheduledAt: at(-60000), createdAt: at(-59000), posted, settled: false });
			}
		}
		const notified = await addUser(); await usage(notified, { month: '2000-01', count: 3 });
		await schedule(notified, strangerNote, { status: 'offline', nextRunAt: null, notificationPending: true, notificationId: 'earlier', notificationReason: 'offline' });
		const idle = await addUser(); await usage(idle, { month: '2000-01', count: 3, lastUsedAt: at(-AUTO_RENOTE_INACTIVITY_MS * 2) });
		for (const status of ['paused', 'quota', 'offline', 'role', 'unavailable', 'cancelled', 'error'] as const) await schedule(idle, strangerNote, { status, nextRunAt: null });
		await addUser();
		return later;
	}

	async function snapshot() {
		const owned = { where: { userId: In(users) } };
		const schedules = await db.getRepository(MiAutoRenoteSchedule).find({ ...owned, order: { id: 'ASC' } });
		const groups = new Map<string | null, string>();
		for (const s of schedules) if (!groups.has(s.notificationId)) groups.set(s.notificationId, s.id);
		const now = autoRenoteMonth(new Date());
		return {
			schedules: schedules.map(s => ({ ...s, notificationId: s.notificationId && groups.get(s.notificationId) })),
			// 月替わりは usage() が次に使うときに戻すので、使われる値で比べる。更新された日時は「今回」かどうかだけを見る
			usages: (await db.getRepository(MiAutoRenoteUsage).find({ ...owned, order: { userId: 'ASC' } })).map(u => ({
				userId: u.userId, count: u.month === now ? u.count : 0, lastUsedAt: u.lastUsedAt >= base ? 'updated' : u.lastUsedAt.getTime(),
			})),
			attempts: (await db.getRepository(MiAutoRenoteAttempt).find({ ...owned, order: { scheduleId: 'ASC', scheduledAt: 'ASC' } })).map(a => ({ ...a, id: undefined })),
			renotes: (await db.getRepository(MiNote).find({ ...owned, order: { id: 'ASC' } })).filter(n => isRenote(n) && !isQuote(n)).map(n => [n.userId, n.renoteId, n.visibility, n.localOnly]),
			created: structuredClone(created),
			notices: structuredClone(notices),
		};
	}

	/** 毎分の見回りを、途中で状態を変えながら回す */
	async function run(target: AutoRenoteService, activityFirst: boolean) {
		vi.setSystemTime(base);
		const later = await seed();
		const steps = [];
		const step = async (work: () => Promise<unknown>) => {
			const result = await work().then(() => 'ok', (err: Error) => err.message);
			steps.push({ result, ...await snapshot() });
		};
		const everyoneActs = async () => {
			const errors: string[] = [];
			for (const userId of users) await target.recordActivity(userId).catch((err: Error) => { errors.push(`${userId}: ${err.message}`); });
			if (errors.length > 0) throw new Error(errors.join('\n'));
		};
		if (activityFirst) await step(everyoneActs);
		const queries = await countQueries(() => step(() => target.process()));
		vi.setSystemTime(at(60000));
		await db.getRepository(MiNote).delete({ id: In(later.deleted) });
		await db.getRepository(MiNote).update({ id: In(later.followers) }, { visibility: 'followers' });
		await db.getRepository(MiChannel).update(later.closing, { isPrivate: true });
		await db.getRepository(MiUser).update(later.suspended, { isSuspended: true });
		await step(() => target.process());
		await step(everyoneActs);
		vi.setSystemTime(at(120000));
		await step(() => target.process());
		await clear();
		return { steps, queries };
	}

	test.each([false, true])('残る行・知らせ・作るリノートと順番が、まとめる前と同じ（先に全員が操作する: %s）', async activityFirst => {
		const before = await run(legacy, activityFirst);
		const after = await run(service, activityFirst);
		expect(after.steps).toEqual(before.steps);
		expect(after.queries).toBeLessThan(before.queries * 0.7);

		// 混ぜたつもりの状態が、実際に通っていること
		const last = after.steps.at(-1)!;
		expect(new Set(last.schedules.map(s => s.notificationReason))).toEqual(new Set([null, 'role', 'offline', 'quota', 'unavailable', 'error']));
		expect(last.created.length).toBeGreaterThan(10);
		expect(last.renotes.length).toBeGreaterThan(10);
		expect(after.steps[0].result).toContain(activityFirst ? 'notification failed' : 'Some auto-renote owners could not be processed');
		expect(after.steps.slice(1).every(s => s.result === 'ok')).toBe(true);
	}, 200000);

	test('時刻前の予約が 100 件あっても、見回りの問い合わせは予約の数に比例しない', async () => {
		const queriesOf = async (target: AutoRenoteService, count: number) => {
			const userId = await addUser(); await usage(userId);
			const channelId = await addChannel(userId);
			for (let i = 0; i < count; i++) await schedule(userId, await addNote(userId, i === 0 ? { channelId } : {}), { nextRunAt: at(3600000) });
			const queries = await countQueries(() => target.process());
			await clear();
			return queries;
		};
		await queriesOf(service, 1); // ロールなどのキャッシュを先に温める
		const few = await queriesOf(service, 2);
		expect(await queriesOf(service, 100)).toBe(few);
		expect(await queriesOf(legacy, 100)).toBeGreaterThan(200);
	}, 60000);

	test('見回りの後、投稿の直前に対象が消えたら投稿せず、同じ理由で止める', async () => {
		const results = [];
		for (const target of [legacy, service]) {
			serial = 0;
			const userId = await addUser(); await usage(userId);
			const noteId = await addNote(userId); await schedule(userId, noteId);
			const owned = (target as any).owned.bind(target);
			const spy = vi.spyOn(target as any, 'owned').mockImplementationOnce(async (...args: any[]) => {
				const row = await owned(...args);
				await db.getRepository(MiNote).delete(noteId);
				return row;
			});
			await target.process();
			expect(spy).toHaveBeenCalled();
			spy.mockRestore();
			results.push(await snapshot());
			await clear();
		}
		expect(results[1]).toEqual(results[0]);
		expect(results[1]).toMatchObject({ created: [], attempts: [], schedules: [{ status: 'unavailable' }], notices: [[expect.anything(), 'autoRenoteStopped', { reason: 'unavailable', count: 1 }]] });
	});

	test('することの無い人の活動の記録は 2 文で終わり、月・回数に触らず、日時を後退させない', async () => {
		const repository = db.getRepository(MiAutoRenoteUsage);
		const first = await addUser();
		expect(await countQueries(() => legacy.recordActivity(first))).toBeGreaterThan(8);
		const userId = await addUser();
		expect(await countQueries(() => service.recordActivity(userId))).toBe(2);
		const row = await repository.findOneByOrFail({ userId });
		expect(row).toMatchObject({ month: autoRenoteMonth(base), count: 0 });
		expect(row.lastUsedAt.getTime()).toBeGreaterThanOrEqual(base.getTime());

		await repository.update({ userId }, { month: '2000-01', count: 5, lastUsedAt: new Date(0) });
		expect(await countQueries(() => service.recordActivity(userId))).toBe(2);
		expect(await repository.findOneByOrFail({ userId })).toMatchObject({ month: '2000-01', count: 5 });
		expect((await service.list(userId, { limit: 10, offset: 0 })).usage).toMatchObject({ month: autoRenoteMonth(base), count: 0 });

		const future = at(3600000);
		await repository.update({ userId }, { lastUsedAt: future });
		await service.recordActivity(userId);
		expect((await repository.findOneByOrFail({ userId })).lastUsedAt).toEqual(future);
	});

	test('判定のすぐ後に予約が作られても、予約と最終利用日時が保たれる', async () => {
		const userId = await addUser();
		const noteId = await addNote(userId);
		const query = db.query.bind(db);
		vi.spyOn(db, 'query').mockImplementationOnce(async (...args: any[]) => {
			const result = await (query as any)(...args);
			await service.create(userId, { noteId, frequency: 'daily', time: '09:00' });
			return result;
		});
		await service.recordActivity(userId);
		expect(await db.getRepository(MiAutoRenoteSchedule).findBy({ userId })).toMatchObject([{ status: 'active', notificationPending: false }]);
		expect((await db.getRepository(MiAutoRenoteUsage).findOneByOrFail({ userId })).lastUsedAt.getTime()).toBeGreaterThanOrEqual(base.getTime());
	});

	test('最初の行を活動の記録に先に作られても、一覧は失敗しない', async () => {
		const userId = await addUser();
		const repository = db.getRepository(MiAutoRenoteUsage);
		vi.spyOn(repository, 'findOneBy').mockImplementationOnce(async () => {
			await service.recordActivity(userId);
			return null;
		});
		const result = await service.list(userId, { limit: 10, offset: 0 });
		expect(new Date(result.lastActiveAt).getTime()).toBeGreaterThanOrEqual(base.getTime());
	});
});
