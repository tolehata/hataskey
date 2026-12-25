/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { In, type DataSource } from 'typeorm';
import { GlobalModule } from '@/GlobalModule.js';
import { CoreModule } from '@/core/CoreModule.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import { notificationFilterTypes, obsoleteNotificationTypes } from '@/types.js';
import {
	MiChannel, MiChannelInvitation, MiChannelMember, MiChatRoom, MiChatRoomInvitation, MiFollowRequest,
	MiMuting, MiNote, MiRole, MiUser, MiUserProfile,
} from '@/models/_.js';
import { MiHatadyLog } from '@/models/HatadyLog.js';
import { MiHatadyNotification } from '@/models/HatadyNotification.js';
import type { MiMeta } from '@/models/_.js';
import type { MiNotification } from '@/models/Notification.js';

process.env.NODE_ENV = 'test';

const id = () => genAidx(Date.now());

describe('NotificationEntityService.filterVisibleIds（DB 付き）', () => {
	let app: TestingModule;
	let db: DataSource;
	let meta: MiMeta;
	let service: NotificationEntityService;
	let noteEntityService: NoteEntityService;
	let userEntityService: UserEntityService;
	let originalRootUserId: MiMeta['rootUserId'];

	const missing = id();
	const users: Record<string, MiUser['id']> = {};
	const notes: Record<string, MiNote['id']> = {};
	const channels: Record<string, MiChannel['id']> = {};
	const invitations: Record<string, string> = {};
	const hatady: Record<string, string> = {};
	const logs: Record<string, string> = {};
	let roleId: string;

	// viewer: ふつうの人／member: 非公開チャンネルの参加者／admin: 管理者
	const viewers = ['viewer', 'member', 'admin'];
	const visibleNotifiers = ['friend', 'remote'];
	const hiddenNotifiers = ['muted', 'suspended', 'mutedInstance', 'missing'];
	const notifiers = [...visibleNotifiers, ...hiddenNotifiers];

	async function createUser(name: string, data: Partial<MiUser> = {}, profile: Partial<MiUserProfile> = {}) {
		users[name] = id();
		const username = secureRndstr(16);
		await db.getRepository(MiUser).insert({ ...data, id: users[name], username, usernameLower: username.toLowerCase() });
		await db.getRepository(MiUserProfile).insert({ ...profile, userId: users[name] } as never);
	}

	async function createNote(name: string, author: string, data: Partial<MiNote> = {}, target: { reply?: string; renote?: string } = {}) {
		notes[name] = id();
		await db.getRepository(MiNote).insert({
			text: `text of ${name}`, visibility: 'public', deliveryTargets: null, ...data,
			id: notes[name], userId: users[author],
			...(target.reply ? { replyId: notes[target.reply] } : {}),
			...(target.renote ? { renoteId: notes[target.renote] } : {}),
		} as never);
	}

	let sequence = 0;

	function notification(type: string, data: Record<string, unknown> = {}): MiNotification {
		return { id: `n${++sequence}`, createdAt: new Date().toISOString(), type, ...data } as unknown as MiNotification;
	}

	const custom = { customBody: 'body', customHeader: null, customIcon: null, customLink: null };
	const noteTypes = ['note', 'mention', 'reply', 'renote', 'quote', 'reaction', 'pollEnded'];
	/** 閲覧者によらず見えるノートと、非公開チャンネルに関わるノート。 */
	const openNotes = ['public', 'followers', 'direct', 'inPublicChannel', 'replyToPublic', 'renotePublic'];
	const privateNotes = ['inPrivate', 'replyToPrivate', 'quotePrivate', 'renotePrivate', 'deepReplyToPrivate'];

	/** 全種類の通知に、隠れる理由を総当たりで混ぜた一覧。expected は一般の閲覧者に見えるはずの物。 */
	function makeNotifications(): { notification: MiNotification; expected: boolean }[] {
		const items: { notification: MiNotification; expected: boolean }[] = [];
		const add = (expected: boolean, type: string, data?: Record<string, unknown>) => items.push({ notification: notification(type, data), expected });

		for (const type of noteTypes) {
			for (const notifier of notifiers) {
				for (const note of [...openNotes, ...privateNotes, 'deleted']) {
					add(visibleNotifiers.includes(notifier) && openNotes.includes(note), type, { notifierId: users[notifier] ?? missing, noteId: notes[note] ?? missing });
				}
			}
		}
		for (const note of [...openNotes, ...privateNotes, 'deleted']) add(openNotes.includes(note), 'scheduledNotePosted', { noteId: notes[note] ?? missing });

		for (const notifier of notifiers) {
			const notifierId = users[notifier] ?? missing;
			const visible = visibleNotifiers.includes(notifier);
			add(visible, 'follow', { notifierId });
			add(visible, 'followRequestAccepted', { notifierId, message: null });
			// 申請が残っているのは friend と muted だけ。
			add(notifier === 'friend', 'receiveFollowRequest', { notifierId });
			add(visible, 'removedFromPrivateChannel', { ...custom, notifierId });
			add(visible, 'addedToPrivateChannel', { ...custom, notifierId });
			for (const invitation of ['pending', 'rejected', 'others', 'canceled']) {
				add(visible && invitation === 'pending', 'addedToPrivateChannel', { ...custom, notifierId, channelInvitationId: invitations[invitation] ?? missing });
			}
			add(visible, 'chatRoomInvitationReceived', { notifierId, invitationId: invitations.chat });
			add(false, 'chatRoomInvitationReceived', { notifierId, invitationId: missing });
		}
		// notifierId が null の物は隠れ、項目そのものが無い物は出る。
		for (const type of ['addedToPrivateChannel', 'removedFromPrivateChannel']) {
			add(false, type, { ...custom, notifierId: null });
			add(true, type, custom);
		}

		add(true, 'roleAssigned', { roleId });

		const hatadyItem = (expected: boolean, source: string, data: Record<string, unknown>) =>
			add(expected, 'hatady', { sourceNotificationId: hatady[source] ?? missing, ...data });
		hatadyItem(true, 'milestone', { subtype: 'milestone', targetType: 'none', targetId: null });
		hatadyItem(false, 'milestone', { subtype: 'goalDone', targetType: 'none', targetId: null });
		hatadyItem(false, 'deleted', { subtype: 'milestone', targetType: 'none', targetId: null });
		hatadyItem(false, 'canceled', { subtype: 'milestone', targetType: 'none', targetId: null });
		hatadyItem(true, 'follow', { subtype: 'follow', targetType: 'none', targetId: null, notifierId: users.friend });
		hatadyItem(false, 'mutedFollow', { subtype: 'follow', targetType: 'none', targetId: null, notifierId: users.muted });
		hatadyItem(true, 'reaction', { subtype: 'reaction', targetType: 'log', targetId: logs.public, notifierId: users.friend });
		hatadyItem(false, 'reaction', { subtype: 'reaction', targetType: 'log', targetId: logs.private, notifierId: users.friend });
		hatadyItem(false, 'reaction', { subtype: 'reaction', targetType: 'log', targetId: missing, notifierId: users.friend });

		for (const type of ['app', 'hataFeed', 'hataskFlowerReady', 'hataskFlowerBloomed', 'hataskZukanUpdated', 'hataskFestivalBloomed', 'hataskDecorationUnlocked', 'earthquake']) add(true, type, custom);
		add(true, 'scheduledNotePostFailed', { noteDraftId: missing });
		add(true, 'autoRenoteStopped', { reason: 'quota', scheduleIds: [], count: 0 });
		add(true, 'achievementEarned', { achievement: 'notes1' });
		add(true, 'exportCompleted', { exportedEntity: 'note', fileId: missing });
		add(true, 'login', { userIp: '127.0.0.1' });
		add(true, 'createToken');
		add(true, 'test');
		for (const type of obsoleteNotificationTypes) add(false, type, { notifierId: users.friend });
		// 知らない種類は、いまの packMany と同じ扱いにする。
		add(true, 'unknownFutureType');
		return items;
	}

	/** 決まった順の並べ替え。失敗したときに同じ並びを作れるようにする。 */
	function shuffled<T>(items: T[], seed: number): T[] {
		let state = seed;
		const next = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
		return items.map(item => ({ item, key: next() })).sort((a, b) => a.key - b.key).map(x => x.item);
	}

	async function countQueries(run: () => Promise<unknown>) {
		const runner = db.createQueryRunner();
		const spy = vi.spyOn(Object.getPrototypeOf(runner), 'query');
		try {
			await run();
			return spy.mock.calls.length;
		} finally {
			spy.mockRestore();
			await runner.release();
		}
	}

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] }).compile();
		await app.init();
		app.enableShutdownHooks();
		db = app.get<DataSource>(DI.db);
		meta = app.get<MiMeta>(DI.meta);
		service = app.get(NotificationEntityService);
		noteEntityService = app.get(NoteEntityService);
		userEntityService = app.get(UserEntityService);

		for (const viewer of viewers) await createUser(viewer, {}, { mutedInstances: ['muted.test'] });
		await createUser('friend');
		await createUser('remote', { host: 'remote.test' });
		await createUser('muted');
		await createUser('suspended', { isSuspended: true });
		await createUser('mutedInstance', { host: 'muted.test' });
		for (const viewer of viewers) await db.getRepository(MiMuting).insert({ id: id(), muterId: users[viewer], muteeId: users.muted });
		originalRootUserId = meta.rootUserId;
		meta.rootUserId = users.admin;

		for (const [name, isPrivate] of [['public', false], ['private', true]] as const) {
			channels[name] = id();
			await db.getRepository(MiChannel).insert({ id: channels[name], name, userId: users.friend, isPrivate });
		}
		await db.getRepository(MiChannelMember).insert({ id: id(), createdAt: new Date(), channelId: channels.private, userId: users.member });

		await createNote('public', 'friend');
		await createNote('followers', 'friend', { visibility: 'followers' });
		await createNote('direct', 'friend', { visibility: 'specified', visibleUserIds: [] });
		await createNote('inPublicChannel', 'friend', { channelId: channels.public });
		await createNote('replyToPublic', 'friend', {}, { reply: 'public' });
		await createNote('renotePublic', 'friend', { text: null }, { renote: 'public' });
		await createNote('inPrivate', 'friend', { channelId: channels.private });
		await createNote('replyToPrivate', 'friend', {}, { reply: 'inPrivate' });
		await createNote('quotePrivate', 'friend', {}, { renote: 'inPrivate' });
		await createNote('renotePrivate', 'friend', { text: null }, { renote: 'inPrivate' });
		await createNote('deepReplyToPrivate', 'friend', {}, { reply: 'replyToPrivate' });

		for (const follower of ['friend', 'muted']) {
			await db.getRepository(MiFollowRequest).insert({ id: id(), followerId: users[follower], followeeId: users.viewer });
		}
		for (const [name, userId, status] of [['pending', users.viewer, 'pending'], ['others', users.member, 'pending']] as const) {
			invitations[name] = id();
			await db.getRepository(MiChannelInvitation).insert({ id: invitations[name], createdAt: new Date(), channelId: channels.private, userId, status });
		}
		invitations.rejected = id();
		await db.getRepository(MiChannelInvitation).insert({ id: invitations.rejected, createdAt: new Date(), channelId: channels.public, userId: users.viewer, status: 'rejected' });
		const roomId = id();
		await db.getRepository(MiChatRoom).insert({ id: roomId, name: 'room', ownerId: users.friend });
		invitations.chat = id();
		await db.getRepository(MiChatRoomInvitation).insert({ id: invitations.chat, userId: users.viewer, roomId });
		roleId = id();
		await db.getRepository(MiRole).insert({ id: roleId, updatedAt: new Date(), lastUsedAt: new Date(), name: 'role', description: '' });

		for (const visibility of ['public', 'private']) {
			logs[visibility] = id();
			await db.getRepository(MiHatadyLog).insert({ id: logs[visibility], createdAt: new Date(), studiedAt: new Date(), userId: users.friend, title: 'log', subject: 'subject', visibility });
		}
		for (const [name, type, notifierId, deletedAt] of [
			['milestone', 'milestone', null, null], ['deleted', 'milestone', null, new Date()],
			['follow', 'follow', users.friend, null], ['mutedFollow', 'follow', users.muted, null], ['reaction', 'reaction', users.friend, null],
		] as const) {
			hatady[name] = id();
			await db.getRepository(MiHatadyNotification).insert({ id: hatady[name], createdAt: new Date(), notifieeId: users.viewer, notifierId, type, deletedAt });
		}
	});

	afterAll(async () => {
		meta.rootUserId = originalRootUserId;
		await db.getRepository(MiNote).delete({ id: In(Object.values(notes)) });
		await db.getRepository(MiChannel).delete({ id: In(Object.values(channels)) });
		await db.getRepository(MiRole).delete({ id: roleId });
		await db.getRepository(MiUser).delete({ id: In(Object.values(users)) });
		await app.close();
	});

	test('一覧にはすべての種類の通知が入っている', () => {
		const types = new Set<string>(makeNotifications().map(x => x.notification.type));
		for (const type of [...notificationFilterTypes, ...obsoleteNotificationTypes]) expect(types, type).toContain(type);
	});

	test('ふつうの人には、見えるはずの通知だけが packMany と filterVisibleIds の両方に残る', async () => {
		const items = makeNotifications();
		const expected = items.filter(x => x.expected).map(x => x.notification.id);
		const all = items.map(x => x.notification);
		expect((await service.packMany(all, users.viewer)).map(x => x.id)).toEqual(expected);
		expect([...await service.filterVisibleIds(all, users.viewer)].sort()).toEqual([...expected].sort());
	});

	test('どの閲覧者でも、どう並べて切り分けても、packMany と同じ通知が残る', async () => {
		const visibleCounts: Record<string, number> = {};
		for (const viewer of viewers) {
			const all = makeNotifications().map(x => x.notification);
			for (let seed = 1; seed <= 6; seed++) {
				const part = shuffled(all, seed).slice(0, seed === 1 ? all.length : 40 * seed);
				const packed = (await service.packMany(part, users[viewer])).map(x => x.id).sort();
				expect([...await service.filterVisibleIds(part, users[viewer])].sort(), `${viewer} ${seed}`).toEqual(packed);
				if (seed === 1) visibleCounts[viewer] = packed.length;
			}
		}
		// 参加者と管理者には非公開チャンネルのノートの分も見えている（判定が空振りしていない）。
		expect(visibleCounts.member).toBeGreaterThan(visibleCounts.viewer);
		expect(visibleCounts.admin).toBeGreaterThan(visibleCounts.viewer);
	});

	test('1 件ずつ見ても、packMany と同じ判定になる', async () => {
		for (const { notification: item, expected } of makeNotifications().filter((_, index) => index % 7 === 0 || index > 504)) {
			expect((await service.filterVisibleIds([item], users.viewer)).has(item.id), JSON.stringify(item)).toBe(expected);
			expect((await service.packMany([item], users.viewer)).length === 1, JSON.stringify(item)).toBe(expected);
		}
	});

	test('ノートの通知が何件あっても、ノートも利用者も pack せず、問い合わせは増えない', async () => {
		const packNotes = vi.spyOn(noteEntityService, 'packMany');
		const packUsers = vi.spyOn(userEntityService, 'packMany');
		try {
			const make = (count: number) => Array.from({ length: count }, (_, index) => notification('reaction', {
				notifierId: users[visibleNotifiers[index % 2]], noteId: notes[openNotes[index % openNotes.length]], reaction: '👍',
			}));
			await service.filterVisibleIds(make(6), users.viewer); // キャッシュを温める
			const few = await countQueries(() => service.filterVisibleIds(make(6), users.viewer));
			const many = await countQueries(() => service.filterVisibleIds(make(500), users.viewer));
			expect(packNotes).not.toHaveBeenCalled();
			expect(packUsers).not.toHaveBeenCalled();
			expect(many).toBe(few);
			// 通知した人・ノート・チャンネルの 3 つだけ。
			expect(many).toBeLessThanOrEqual(3);
			expect(many).toBeLessThan(await countQueries(() => service.packMany(make(500), users.viewer)));
			expect(await countQueries(() => service.filterVisibleIds([], users.viewer))).toBe(0);
		} finally {
			packNotes.mockRestore();
			packUsers.mockRestore();
		}
	});
});
