/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EventEmitter } from 'node:events';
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
import { NoteStreamingHidingService } from '@/server/api/stream/NoteStreamingHidingService.js';
import { StreamingChannelFanout } from '@/server/api/stream/StreamingChannelFanout.js';
import { HomeTimelineChannelService } from '@/server/api/stream/channels/home-timeline.js';
import Connection from '@/server/api/stream/Connection.js';
import { PrivateChannelNoteVisibilityError } from '@/misc/private-channel-note-visibility-error.js';
import { MiChannel, MiChannelMember, MiDriveFile, MiFollowing, MiNote, MiNoteReaction, MiPoll, MiUser, MiUserProfile } from '@/models/_.js';
import type { MiMeta } from '@/models/_.js';
import type { Packed } from '@/misc/json-schema.js';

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
	function load(names: string[], joined = true, from = notes) {
		return db.getRepository(MiNote).find({
			where: { id: In(names.map(name => from[name])) },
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

	// 旗鯖fork: 返信先のそのまた返信先（reply.reply）は載せない。それ以外は、根まで組み立てていたときと同じにする。
	describe('会話の深さ', () => {
		const talk: Record<string, MiNote['id']> = {};
		const talkViewers = ['viewer', 'stranger', 'followed', 'locked', 'open', 'admin', null];
		const depths = [1, 5, 30];

		/** 続けて返信する会話。名前は <名前>0（根）から <名前><深さ> まで。 */
		async function createTalk(name: string, depth: number, authors: string[], data: Partial<MiNote> = {}, root?: string) {
			for (let i = 0; i <= depth; i++) {
				const reply = i === 0 ? root : `${name}${i - 1}`;
				await createNote(`${name}${i}`, authors[i % authors.length], data, reply ? { reply } : {});
			}
		}

		beforeAll(async () => {
			const before = new Set(Object.keys(notes));
			for (const depth of depths) await createTalk(`plain${depth}-`, depth, ['open', 'followed']);
			// 返信先が、フォローしていない人から自分・他人への返信になる形と、フォローしている人の返信になる形
			await createTalk('followers', 6, ['viewer', 'locked', 'stranger', 'followed'], { visibility: 'followers' });
			await createTalk('direct', 5, ['viewer', 'locked'], { visibility: 'specified', visibleUserIds: [users.viewer.id, users.locked.id] });
			await createTalk('private', 5, ['viewer', 'open'], { channelId: channels.privateChannel });
			await createTalk('outside', 4, ['open', 'followed'], {}, 'private3');
			// 返信先が消えた会話。自分への返信だった投稿も、返信先が無ければ自分への返信とはみなさない
			await createTalk('broken', 3, ['viewer', 'locked', 'open'], { visibility: 'followers' });
			await db.getRepository(MiNote).delete({ id: notes.broken0 });
			// 返信先が投票・引用・自分のリアクションを持つ形
			await createNote('rich', 'open', { hasPoll: true, fileIds: [files.open], attachedFileTypes: ['image/png'], reactions: { '👍': 1 } }, { reply: 'plain5-5', renote: 'plain5-2' });
			await db.getRepository(MiPoll).insert({ noteId: notes.rich, choices: ['a', 'b'], votes: [1, 0], multiple: false, expiresAt: null, noteVisibility: 'public', userId: users.open.id, userHost: null });
			await db.getRepository(MiNoteReaction).insert({ id: genAidx(Date.now()), userId: users.viewer.id, noteId: notes.rich, reaction: '👍' });
			await createNote('toRich', 'followed', {}, { reply: 'rich' });
			await createNote('renoteDeep', 'followed', { text: null }, { renote: 'plain5-4' });
			// ほかの試しが数える notes とは分ける
			for (const name of Object.keys(notes)) {
				if (before.has(name)) continue;
				talk[name] = notes[name];
				delete notes[name];
			}
			delete talk.broken0;
		});

		afterAll(async () => {
			await db.getRepository(MiNote).delete({ id: In(Object.values(talk)) });
		});

		/** 変更前と同じく、会話の根まで組み立てる。 */
		async function withFullReplies<T>(run: () => Promise<T>): Promise<T> {
			const pack = service.pack;
			Object.defineProperty(service, 'pack', {
				configurable: true,
				value: (src: MiNote | string, me: { id: string } | null, options: Record<string, unknown>) => pack(src, me, { ...options, _omitReply: false }),
			});
			try {
				return await run();
			} finally {
				Object.defineProperty(service, 'pack', { configurable: true, value: pack });
			}
		}

		/** 変更前の結果から、省くと決めた reply.reply だけを除く。 */
		function trim<T extends Packed<'Note'> | null>(note: T, isReply = false): T {
			if (note == null) return note;
			const { reply, ...rest } = note;
			return {
				...rest,
				...(isReply || reply === undefined ? {} : { reply: trim(reply, true) }),
				...(note.renote === undefined ? {} : { renote: trim(note.renote) }),
			} as T;
		}

		const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));
		const forgetNodes = () => Object.assign(service, { channelVisibilityNodes: undefined });

		test.each(talkViewers)('reply.reply が無いことのほかは、根まで組み立てた物と同じ（閲覧者 %s）', async viewer => {
			for (const joined of [true, false]) {
				const source = await load(Object.keys(talk), joined, talk);
				const full = json(await withFullReplies(() => service.packMany(source, meOf(viewer))));
				const packed = json(await service.packMany(source, meOf(viewer)));
				expect(packed).toEqual(full.map(note => trim(note)));
				expect(packed).toEqual(json(await packOneByOne(source, viewer)));
				expect(full.some(note => note.reply?.reply?.reply != null)).toBe(true);
				expect(packed.some(note => note.reply != null && 'reply' in note.reply)).toBe(false);
			}
		});

		test('返信先の本人のリアクション・投票・引用・添付は残る', async () => {
			const [note] = await service.packMany(await load(['toRich'], true, talk), meOf('viewer'));
			expect(note.reply).toMatchObject({ id: talk.rich, myReaction: '👍', replyId: talk['plain5-5'], renoteId: talk['plain5-2'] });
			expect(note.reply?.poll?.choices).toHaveLength(2);
			expect(note.reply?.files).toHaveLength(1);
			expect(note.reply?.renote?.text).toBe('text of plain5-2');
			// 引用先・リノート先の返信先は 1 段残る
			expect(note.reply?.renote?.reply?.id).toBe(talk['plain5-1']);
			const [renote] = await service.packMany(await load(['renoteDeep'], true, talk), meOf('viewer'));
			expect(renote.renote?.reply?.id).toBe(talk['plain5-3']);
			expect(renote.renote?.reply?.reply).toBeUndefined();
		});

		test('会話の見え方（返信先は、本人・相手・フォロワーにだけ見える）', async () => {
			const replyTexts = async (name: string) => Object.fromEntries(await Promise.all(talkViewers.map(async viewer => {
				const [note] = await service.packMany(await load([name], true, talk), meOf(viewer));
				return [String(viewer), note === undefined ? 'なし' : note.reply?.text ?? null];
			})));
			// followers1 は locked から viewer への返信。返信先の返信先が省かれても viewer には見える
			expect(await replyTexts('followers2')).toEqual({ viewer: 'text of followers1', stranger: null, followed: null, locked: 'text of followers1', open: null, admin: 'text of followers1', null: null });
			expect(await replyTexts('broken2')).toEqual({ viewer: null, stranger: null, followed: null, locked: 'text of broken1', open: null, admin: 'text of broken1', null: null });
			expect(await replyTexts('direct4')).toEqual({ viewer: 'text of direct3', stranger: null, followed: null, locked: 'text of direct3', open: null, admin: 'text of direct3', null: null });
			// 省いた先祖が非公開チャンネルの投稿でも、会員・作成者・管理者のほかにはノートごと出さない（投稿者の本人も、先祖が見えなければ出さない）
			expect(await replyTexts('outside4')).toEqual({ viewer: 'text of outside3', stranger: 'text of outside3', followed: 'なし', locked: 'なし', open: 'なし', admin: 'text of outside3', null: 'なし' });
		});

		test('配信も、根まで組み立てた物を配ったときと同じ人に同じ物が届く', async () => {
			const streaming = new NoteStreamingHidingService(meta, service);
			for (const source of await load(Object.keys(talk), true, talk)) {
				const broadcast = () => service.pack(source, null, { skipHide: true, withReactionAndUserPairCache: true });
				const full = json(await withFullReplies(broadcast));
				const packed = json(await broadcast());
				expect(packed).toEqual(trim(full));
				forgetNodes();
				const results = await Promise.all(talkViewers.map(viewer => streaming.filter(packed, idOf(viewer))));
				forgetNodes();
				const expected = await Promise.all(talkViewers.map(viewer => streaming.filter(full, idOf(viewer))));
				expect(results).toEqual(expected.map(note => trim(note)));
			}
		});

		test('問い合わせの本数が、会話の深さによらない', async () => {
			const count = async (depth: number, run: (id: string) => Promise<unknown>) => {
				const id = talk[`plain${depth}-${depth}`];
				await run(id); // ロールと先祖の節のキャッシュを先に温める
				return (await countQueries(() => run(id))).sql.length;
			};
			const runs: ((id: string) => Promise<unknown>)[] = [
				async id => service.packMany(await db.getRepository(MiNote).find({ where: { id }, relations: { user: true, reply: { user: true }, renote: { user: true } } }), meOf('viewer')),
				id => service.pack(id, meOf('viewer')),
				id => service.pack(id, null, { skipHide: true, withReactionAndUserPairCache: true }),
			];
			for (const run of runs) {
				const [one, five, thirty] = [await count(1, run), await count(5, run), await count(30, run)];
				expect([five, thirty]).toEqual([one, one]);
				expect(await withFullReplies(() => count(30, run))).toBeGreaterThan(one + 28);
			}
		});

		test('先祖の節を覚えていないときは、軽い問い合わせが 1 段に 1 本。配信の人数では増えない', async () => {
			const streaming = new NoteStreamingHidingService(meta, service);
			const packed = json(await service.pack(talk['plain30-30'], null, { skipHide: true }));
			const deliver = () => Promise.all(Array.from({ length: 50 }, () => streaming.filter(packed, idOf('viewer'))));
			forgetNodes();
			expect((await countQueries(deliver)).from('note')).toBe(29); // 載っていない 28〜0 段目
			expect((await countQueries(deliver)).from('note')).toBe(0);
		});
	});

	describe('スタッフの閲覧', () => {
		test.each(['viewer', 'admin', null])('先にスタッフかを調べても、組み立てた結果は同じ（閲覧者 %s）', async viewer => {
			for (const joined of [true, false]) {
				const source = await load(Object.keys(notes), joined);
				const packed = await service.packMany(source, meOf(viewer));
				// 入れ物を渡すと、スタッフも先祖をたどる前の順になる
				const before = [];
				for (const note of source) {
					if (await service.isChannelVisibleForMe(note, idOf(viewer))) before.push(await service.pack(note, meOf(viewer), { _channelVisibilityContext: {} }));
				}
				expect(JSON.stringify(packed)).toBe(JSON.stringify(before));
				expect(JSON.stringify(await packOneByOne(source, viewer))).toBe(JSON.stringify(before));
			}
		});

		test('スタッフは先祖を引かない。ほかの人は今までどおりたどる', async () => {
			const source = await load(['replyToReply', 'inPrivateChannel']);
			const count = async (viewer: string) => {
				await service.packMany(source, meOf(viewer)); // ロールのキャッシュを先に温める
				Object.assign(service, { channelVisibilityNodes: undefined });
				const { from } = await countQueries(() => service.packMany(source, meOf(viewer)));
				return [from('note'), from('channel')];
			};
			expect(await count('admin')).toEqual([0, 1]);
			expect(await count('stranger')).toEqual([1, 1]);
		});
	});

	describe('配信の問い合わせ', () => {
		const crowd = Array.from({ length: 50 }, (_, index) => `crowd${index}`);
		const reacted = (index: number) => index % 3 === 0;
		const follows = (index: number) => index % 2 === 0;

		beforeAll(async () => {
			for (const [index, name] of crowd.entries()) {
				await createUser(name);
				if (follows(index)) await follow(name, 'locked');
				if (index % 5 === 0) await follow(name, 'followed');
				if (reacted(index)) await db.getRepository(MiNoteReaction).insert({ id: genAidx(Date.now()), userId: users[name].id, noteId: notes.public, reaction: `r${index}` });
			}
		});

		test('50 人の home に流したリノートとフォロワー限定のノートが、1 人ずつ判定した結果と一致し、問い合わせは 1 本', async () => {
			const streaming = new NoteStreamingHidingService(meta, service);
			const fanout = new StreamingChannelFanout();
			const homeTimeline = new HomeTimelineChannelService(service);
			const connections: Connection[] = [];
			const received = new Map<string, Packed<'Note'>[]>();
			try {
				for (const name of crowd) {
					const connection = new Connection({ getChannelService: () => homeTimeline } as never, {} as never, {} as never, {} as never, users[name], null, streaming);
					connections.push(connection);
					// 接続が持つフォローの写しは古いことがある。DB の判定だけで決まるよう、全員がフォロー中とする
					connection.following = { [users.locked.id]: { withReplies: true }, [users.followed.id]: { withReplies: true } };
					const subscriber = new EventEmitter();
					fanout.attach(subscriber);
					const messages: Packed<'Note'>[] = [];
					received.set(name, messages);
					await connection.listen(subscriber, Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, send: (data: string) => { messages.push(JSON.parse(data).body.body); } }) as never);
					await connection.connectChannel('home', {}, 'homeTimeline');
				}
				const publish = async (name: string) => {
					const [source] = await load([name]);
					const packed = JSON.parse(JSON.stringify(await service.pack(source, null, { skipHide: true })));
					for (const messages of received.values()) messages.length = 0;
					return await countQueries(async () => {
						fanout.dispatch('notesStream', packed);
						await vi.waitFor(() => { for (const messages of received.values()) expect(messages).toHaveLength(1); });
						return crowd.map(viewer => received.get(viewer)![0]);
					});
				};
				await publish('followersLocked'); // ロールのキャッシュを先に温める

				const renote = await publish('renoteOpen');
				expect(renote.from('note_reaction')).toBe(1);
				const reactions = [];
				for (const name of crowd) reactions.push((await db.getRepository(MiNoteReaction).findOneBy({ userId: users[name].id, noteId: notes.public }))?.reaction);
				expect(renote.result.map(note => note.renote?.myReaction)).toEqual(reactions);
				expect(reactions).toEqual(crowd.map((_, index) => reacted(index) ? `r${index}` : undefined));

				const followersOnly = await publish('followersLocked');
				expect(followersOnly.from('following')).toBe(1);
				const visible = [];
				for (const name of crowd) visible.push(await db.getRepository(MiFollowing).existsBy({ followerId: users[name].id, followeeId: users.locked.id }));
				expect(followersOnly.result.map(note => note.text != null)).toEqual(visible);
				expect(visible).toEqual(crowd.map((_, index) => follows(index)));

				// フォローを外した直後の次のノートでは、もう見えない
				await db.getRepository(MiFollowing).delete({ followerId: users.crowd0.id, followeeId: users.locked.id });
				expect((await publish('followersLocked')).result.map(note => note.text != null)).toEqual(visible.map((value, index) => index !== 0 && value));
			} finally {
				for (const connection of connections) connection.dispose();
			}
		}, 30000);

		test('投稿者の違うノートを同時に判定しても、1 人ずつの判定と一致する', async () => {
			const streaming = new NoteStreamingHidingService(meta, service);
			const names = ['followersLocked', 'followersFollowed', 'followersRemote', 'quoteLocked', 'replyToLocked', 'renoteOwnFollowers', 'directToMe', 'public'];
			const packed: Packed<'Note'>[] = [];
			for (const source of await load(names)) packed.push(JSON.parse(JSON.stringify(await service.pack(source, null, { skipHide: true }))));
			const pairs = [...crowd, ...viewers].flatMap(viewer => packed.map(note => [viewer, note] as const));
			const run = async ([viewer, note]: typeof pairs[number]) => await streaming.filter(note, idOf(viewer));
			const alone = [];
			for (const pair of pairs) alone.push(await run(pair));
			const { result, from } = await countQueries(() => Promise.all(pairs.map(run)));
			expect(result).toEqual(alone);
			expect(new Set(alone.map(note => note?.text ?? null)).size).toBeGreaterThan(5);
			// フォローを調べる相手は locked・followed・remote の 3 人
			expect(from('following')).toBeLessThanOrEqual(6);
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
