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
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DI } from '@/di-symbols.js';
import { genAidx } from '@/misc/id/aidx.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import { PrivateChannelNoteVisibilityError } from '@/misc/private-channel-note-visibility-error.js';
import { MiChannel, MiChannelMember, MiDriveFile, MiFollowing, MiNote, MiNoteReaction, MiPoll, MiUser, MiUserProfile } from '@/models/_.js';
import type { MiMeta } from '@/models/_.js';

process.env.NODE_ENV = 'test';

const HOUR = 1000 * 60 * 60;

describe('NoteEntityService（DB 付き）', () => {
	let app: TestingModule;
	let db: DataSource;
	let meta: MiMeta;
	let service: NoteEntityService;
	let driveFileEntityService: DriveFileEntityService;
	let userEntityService: UserEntityService;
	let originalRootUserId: MiMeta['rootUserId'];

	const users: Record<string, MiUser> = {};
	const notes: Record<string, MiNote['id']> = {};
	const files: Record<string, MiDriveFile['id']> = {};
	const channels: Record<string, MiChannel['id']> = {};

	// null は未ログイン
	const viewers = [null, 'viewer', 'stranger', 'admin', 'open', 'followed', 'locked', 'remote', 'remoteViewer'];
	const idOf = (viewer: string | null) => viewer == null ? null : users[viewer].id;
	const meOf = (viewer: string | null) => viewer == null ? null : { id: users[viewer].id };

	async function createUser(name: string, data: Partial<MiUser> = {}) {
		const id = genAidx(Date.now());
		const username = secureRndstr(16);
		await db.getRepository(MiUser).insert({ ...data, id, username, usernameLower: username.toLowerCase() });
		await db.getRepository(MiUserProfile).insert({ userId: id });
		users[name] = await db.getRepository(MiUser).findOneByOrFail({ id });
	}

	async function createNote(name: string, author: string, data: Partial<MiNote> = {}, target: { reply?: string; renote?: string } = {}, time = Date.now()) {
		const id = genAidx(time);
		const reply = target.reply ? await db.getRepository(MiNote).findOneByOrFail({ id: notes[target.reply] }) : null;
		const renote = target.renote ? await db.getRepository(MiNote).findOneByOrFail({ id: notes[target.renote] }) : null;
		await db.getRepository(MiNote).insert({
			text: `text of ${name}`, visibility: 'public', deliveryTargets: null,
			...data,
			id, userId: users[author].id, userHost: users[author].host,
			replyId: reply?.id ?? null, replyUserId: reply?.userId ?? null, replyUserHost: reply?.userHost ?? null,
			renoteId: renote?.id ?? null, renoteUserId: renote?.userId ?? null, renoteUserHost: renote?.userHost ?? null,
		});
		notes[name] = id;
	}

	async function follow(follower: string, followee: string) {
		await db.getRepository(MiFollowing).insert({ id: genAidx(Date.now()), followerId: users[follower].id, followeeId: users[followee].id });
	}

	/** TL などの呼び出し元と同じ JOIN。joined が false なら note の行だけ。 */
	function load(names: string[], joined = true) {
		return db.getRepository(MiNote).find({
			where: { id: In(names.map(name => notes[name])) },
			relations: joined ? { user: true, reply: { user: true }, renote: { user: true }, channel: true } : {},
			order: { id: 'DESC' },
		});
	}

	async function countQueries<T>(run: () => Promise<T>) {
		const runner = db.createQueryRunner();
		const spy = vi.spyOn(Object.getPrototypeOf(runner), 'query');
		try {
			const result = await run();
			const sql = spy.mock.calls.map(([query]) => String(query));
			return { result, sql, from: (table: string) => sql.filter(query => query.includes(`FROM "${table}" `)).length };
		} finally {
			spy.mockRestore();
			await runner.release();
		}
	}

	/** hint を渡さない、1 件ずつの組み立て。まとめた取得の答え合わせに使う。 */
	async function packOneByOne(source: MiNote[], viewer: string | null) {
		const packed = [];
		for (const note of source) {
			try {
				packed.push(await service.pack(note, meOf(viewer)));
			} catch (err) {
				if (!(err instanceof PrivateChannelNoteVisibilityError)) throw err;
			}
		}
		return packed;
	}

	beforeAll(async () => {
		const services = [NoteEntityService, DriveFileEntityService, UserEntityService];
		app = await Test.createTestingModule({
			imports: [GlobalModule, CoreModule],
			providers: services.map(x => ({ provide: x.name, useExisting: x })),
		}).compile();
		await app.init();
		app.enableShutdownHooks();

		db = app.get<DataSource>(DI.db);
		meta = app.get<MiMeta>(DI.meta);
		service = app.get(NoteEntityService);
		driveFileEntityService = app.get(DriveFileEntityService);
		userEntityService = app.get(UserEntityService);

		await createUser('viewer');
		await createUser('stranger');
		await createUser('admin');
		await createUser('open');
		await createUser('followed');
		await createUser('locked');
		await createUser('agedFollowed', { makeNotesFollowersOnlyBefore: -3600 });
		await createUser('agedLocked', { makeNotesFollowersOnlyBefore: Math.floor(Date.now() / 1000) - 3600 });
		await createUser('expired', { makeNotesHiddenBefore: -3600 });
		await createUser('signin', { requireSigninToViewContents: true });
		await createUser('remote', { host: 'remote.test' });
		await createUser('remoteViewer', { host: 'viewer.test' });
		for (const followee of ['followed', 'agedFollowed']) await follow('viewer', followee);
		originalRootUserId = meta.rootUserId;
		meta.rootUserId = users.admin.id;

		for (const [name, data] of [['publicChannel', {}], ['privateChannel', { isPrivate: true }]] as const) {
			channels[name] = genAidx(Date.now());
			await db.getRepository(MiChannel).insert({ id: channels[name], name, userId: users.stranger.id, ...data });
		}
		await db.getRepository(MiChannelMember).insert({ id: genAidx(Date.now()), createdAt: new Date(), channelId: channels.privateChannel, userId: users.viewer.id });

		for (const owner of ['open', 'followed']) {
			files[owner] = genAidx(Date.now());
			await db.getRepository(MiDriveFile).insert({
				id: files[owner], userId: users[owner].id, md5: '', name: `${owner}.png`, type: 'image/png', size: 1,
				url: `https://local.test/${owner}.png`, storedInternal: false, properties: { width: 1, height: 2 },
			});
		}

		const old = Date.now() - HOUR * 5;
		await createNote('public', 'open', { fileIds: [files.open], attachedFileTypes: ['image/png'], reactions: { '👍': 1 } });
		await createNote('home', 'open', { visibility: 'home' });
		await createNote('mine', 'viewer', { visibility: 'followers' });
		await createNote('followersFollowed', 'followed', { visibility: 'followers', fileIds: [files.followed, files.open] });
		await createNote('followersFollowed2', 'followed', { visibility: 'followers' });
		await createNote('followersLocked', 'locked', { visibility: 'followers' });
		await createNote('followersMention', 'locked', { visibility: 'followers', mentions: [users.viewer.id] });
		await createNote('followersReplyToMe', 'locked', { visibility: 'followers' }, { reply: 'mine' });
		await createNote('followersRemote', 'remote', { visibility: 'followers' });
		await createNote('directToMe', 'locked', { visibility: 'specified', visibleUserIds: [users.viewer.id] });
		await createNote('directToOther', 'locked', { visibility: 'specified', visibleUserIds: [users.stranger.id] });
		await createNote('agedFollowed', 'agedFollowed', {}, {}, old);
		await createNote('agedLocked', 'agedLocked', { visibility: 'home' }, {}, old);
		await createNote('agedLockedRecent', 'agedLocked');
		await createNote('expired', 'expired', {}, {}, old);
		await createNote('signin', 'signin');
		await createNote('remote', 'remote', { hasPoll: true });
		await db.getRepository(MiPoll).insert({ noteId: notes.remote, choices: ['a', 'b'], votes: [1, 0], multiple: false, expiresAt: null, noteVisibility: 'public', userId: users.remote.id, userHost: 'remote.test' });
		await createNote('replyToPublic', 'followed', {}, { reply: 'public' });
		await createNote('replyToLocked', 'open', {}, { reply: 'followersLocked' });
		await createNote('replyToReply', 'stranger', {}, { reply: 'replyToLocked' });
		await createNote('renoteOpen', 'followed', { text: null }, { renote: 'public' });
		await createNote('renoteOwnFollowers', 'followed', { text: null, visibility: 'followers' }, { renote: 'followersFollowed' });
		await createNote('quoteLocked', 'open', {}, { renote: 'followersLocked' });
		await createNote('quoteAged', 'stranger', {}, { renote: 'agedLocked' });
		await createNote('inPublicChannel', 'open', { channelId: channels.publicChannel });
		await createNote('inPrivateChannel', 'open', { channelId: channels.privateChannel });
		await createNote('quotePrivateChannel', 'open', {}, { renote: 'inPrivateChannel' });
		await db.getRepository(MiNoteReaction).insert({ id: genAidx(Date.now()), userId: users.viewer.id, noteId: notes.public, reaction: '👍' });
	});

	afterAll(async () => {
		meta.rootUserId = originalRootUserId;
		await db.getRepository(MiNote).delete({ id: In(Object.values(notes)) });
		await db.getRepository(MiChannel).delete({ id: In(Object.values(channels)) });
		await db.getRepository(MiDriveFile).delete({ id: In(Object.values(files)) });
		await db.getRepository(MiUser).delete({ id: In(Object.values(users).map(user => user.id)) });
		await app.close();
	});

	describe('packMany', () => {
		test.each(viewers)('まとめて組み立てた JSON が、1 件ずつ組み立てた物と完全に同じ（閲覧者 %s）', async viewer => {
			for (const joined of [true, false]) {
				const source = await load(Object.keys(notes), joined);
				const packed = await service.packMany(source, meOf(viewer));
				expect(packed.length).toBeGreaterThan(20);
				expect(JSON.stringify(packed)).toBe(JSON.stringify(await packOneByOne(source, viewer)));
			}
		});

		test('フォローしている人の分だけ見え、参照先も同じ判定になる', async () => {
			const packed = await service.packMany(await load(Object.keys(notes)), meOf('viewer'));
			const nameOf = new Map(Object.entries(notes).map(([name, id]) => [id, name]));
			expect(packed.filter(note => note.isHidden).map(note => nameOf.get(note.id)).sort())
				.toEqual(['agedLocked', 'directToOther', 'expired', 'followersLocked', 'followersRemote']);
			const byName = new Map(packed.map(note => [nameOf.get(note.id), note]));
			expect(byName.get('replyToLocked')?.reply?.isHidden).toBe(true);
			expect(byName.get('quoteLocked')?.renote?.isHidden).toBe(true);
			expect(byName.get('quoteAged')?.renote?.isHidden).toBe(true);
			expect(byName.get('renoteOwnFollowers')?.renote?.text).toBe('text of followersFollowed');
			expect(byName.has('inPrivateChannel')).toBe(true);
		});

		test('JOIN 済みの投稿者を引き直さず、フォローは 1 回だけ調べる', async () => {
			const source = await load(['followersFollowed', 'followersFollowed2', 'followersLocked', 'followersRemote', 'agedFollowed', 'agedLocked', 'renoteOwnFollowers', 'quoteLocked', 'replyToLocked', 'replyToPublic']);
			const { from } = await countQueries(() => service.packMany(source, meOf('viewer')));
			expect(from('user')).toBe(0);
			expect(from('following')).toBe(1);
		});

		test('フォローで決まるノートが無ければ、フォローを調べない', async () => {
			const names = ['public', 'home', 'mine', 'followersMention', 'followersReplyToMe', 'directToMe', 'agedLockedRecent', 'renoteOpen'];
			expect((await countQueries(async () => service.packMany(await load(names), meOf('viewer')))).from('following')).toBe(0);
			// 管理者はフォローを見ずに判定する
			const locked = await load(['followersLocked', 'agedLocked']);
			expect((await countQueries(() => service.packMany(locked, meOf('admin')))).from('following')).toBe(0);
		});
	});

	describe('shouldHideNote の hint', () => {
		test('調べていない人を「フォローしていない」とみなさず、DB に聞く', async () => {
			const [followed] = await load(['followersFollowed']);
			const packed = await service.pack(followed, meOf('viewer'), { skipHide: true });
			const unchecked = { checkedIds: new Set<string>(), followingIds: new Set<string>() };
			expect(await service.shouldHideNote(packed, idOf('viewer'), { following: unchecked })).toBe(false);
			expect(await service.isVisibleForMe(followed, idOf('viewer'), { following: unchecked })).toBe(true);
			const checked = { checkedIds: new Set([followed.userId]), followingIds: new Set<string>() };
			expect(await service.shouldHideNote(packed, idOf('viewer'), { following: checked })).toBe(true);
			expect(await service.isVisibleForMe(followed, idOf('viewer'), { following: checked })).toBe(false);
		});
	});

	describe('fetchDiffs', () => {
		test.each(viewers)('hint 無しの isVisibleForMe と同じノートだけを返す（閲覧者 %s）', async viewer => {
			const source = await load(Object.keys(notes), false);
			for (const policy of ['all', 'local', 'none'] as const) {
				const original = meta.ugcVisibilityForVisitor;
				meta.ugcVisibilityForVisitor = policy;
				try {
					const expected = [];
					for (const note of source) if (await service.isVisibleForMe(note, idOf(viewer))) expected.push(note.id);
					const diffs = await service.fetchDiffs(source.map(note => note.id), idOf(viewer));
					expect(diffs.map(diff => diff.id).sort()).toEqual(expected.sort());
					// 応答に、判定のために引いた投稿者などを混ぜない
					for (const diff of diffs) expect(Object.keys(diff)).toEqual(['id', 'reactions', 'reactionEmojis']);
				} finally {
					meta.ugcVisibilityForVisitor = original;
				}
			}
		});

		test('リモートの人同士は、フォローが分からなくても見えるままにする', async () => {
			const ids = [notes.followersRemote, notes.followersLocked];
			expect((await service.fetchDiffs(ids, idOf('remoteViewer'))).map(diff => diff.id)).toEqual([notes.followersRemote]);
			expect(await service.fetchDiffs(ids, idOf('viewer'))).toEqual([]);
		});

		test('問い合わせの本数が、ノートの件数によらない', async () => {
			const few = ['public', 'followersFollowed'];
			const many = Object.keys(notes).filter(name => !name.includes('Channel'));
			const count = async (names: string[], viewer: string | null) => {
				await service.fetchDiffs(names.map(name => notes[name]), idOf(viewer)); // 参照先・ロールのキャッシュを先に温める
				return (await countQueries(() => service.fetchDiffs(names.map(name => notes[name]), idOf(viewer)))).sql.length;
			};
			// ノート・投稿者（閲覧者を含む）・フォロー
			expect(await count(few, 'viewer')).toBe(3);
			expect(await count(many, 'viewer')).toBe(3);
			expect(await count(few, null)).toBe(2);
			expect(await count(many, null)).toBe(2);
		});
	});

	describe('DriveFileEntityService.packMany', () => {
		test('withUser のときだけ持ち主を組み立て、ほかの項目は変わらない', async () => {
			const source = await db.getRepository(MiDriveFile).find({ where: { id: In(Object.values(files)) }, order: { id: 'ASC' } });
			const spy = vi.spyOn(userEntityService, 'packMany');
			try {
				const withoutUser = await driveFileEntityService.packMany(source);
				const map = await driveFileEntityService.packManyByIdsMap([...source.map(file => file.id), 'missing']);
				expect(spy).not.toHaveBeenCalled();
				expect(withoutUser.map(file => [file.userId, file.user])).toEqual([[users.open.id, null], [users.followed.id, null]]);
				expect(source.map(file => map.get(file.id))).toEqual(withoutUser);
				expect(map.get('missing')).toBeNull();

				const withUser = await driveFileEntityService.packMany(source, { withUser: true });
				expect(spy).toHaveBeenCalledOnce();
				expect(withUser).toEqual(await Promise.all(withoutUser.map(async file => ({ ...file, user: await userEntityService.pack(file.userId!) }))));
			} finally {
				spy.mockRestore();
			}
		});
	});
});
