/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EventEmitter } from 'node:events';
import { describe, expect, test, vi } from 'vitest';
import type { FindOperator } from 'typeorm';
import type { MiAntenna } from '@/models/Antenna.js';
import type { MiNote } from '@/models/Note.js';
import * as Acct from '@/misc/acct.js';
import { AntennaService } from '@/core/AntennaService.js';
import { UtilityService } from '@/core/UtilityService.js';

type NoteUser = { id: string; username: string; host: string | null; isBot: boolean };

const utility = new UtilityService({ host: 'Local.Example' } as never, {} as never);

function antenna(patch: Partial<MiAntenna> = {}): MiAntenna {
	return {
		id: 'a1', userId: 'owner1', name: 'a', src: 'all', lastUsedAt: new Date(0), userListId: null, userList: null, user: null,
		users: [], keywords: [], excludeKeywords: [], caseSensitive: false, localOnly: false, excludeBots: false, excludeOwnNotes: false,
		withReplies: true, withFile: false, excludeNotesInSensitiveChannel: false, isActive: true, expression: null, ...patch,
	};
}

function note(patch: Record<string, unknown> = {}): MiNote {
	return { id: 'n1', userId: 'u1', text: 'Hello', cw: null, visibility: 'public', visibleUserIds: [], replyId: null, fileIds: [], channel: null, ...patch } as never;
}

const user: NoteUser = { id: 'u1', username: 'Alice', host: null, isBot: false };

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

function fixture(antennas: MiAntenna[] = []) {
	// 'リスト:利用者' の組。試しの途中で書き換えて、所属の変更をまねる
	const members = new Set<string>();
	const followings: Record<string, Record<string, object>> = {};
	const sub = new EventEmitter();
	const findBy = vi.fn(async () => [...antennas]);
	const find = vi.fn(async ({ where }: { where: { userListId: FindOperator<string>; userId: string } }) =>
		(where.userListId.value as unknown as string[]).filter(id => members.has(`${id}:${where.userId}`)).map(userListId => ({ userListId })));
	const exists = vi.fn(async ({ where }: { where: { userListId: string; userId: string } }) => members.has(`${where.userListId}:${where.userId}`));
	const fetchFollowings = vi.fn(async (id: string) => followings[id] ?? {});
	const push = vi.fn();
	const service = new AntennaService(
		{ pipeline: () => ({ exec: async () => [] }) } as never, sub as never, { findBy } as never, { find } as never,
		{ userFollowingsCache: { fetch: fetchFollowings } } as never, utility, {} as never, { push } as never,
	);
	return {
		service, members, followings, findBy, find, exists, fetchFollowings, push,
		emit: (type: string, body: unknown) => { sub.emit('message', '', JSON.stringify({ channel: 'internal', message: { type, body } })); },
		match: async (n: MiNote = note(), u: NoteUser = user) => (await service.addNoteToAntennas(n, u)).map(a => a.id),
	};
}

/** 順を変える前の checkHitAntenna の写し */
async function legacyCheck(f: ReturnType<typeof fixture>, a: MiAntenna, n: MiNote, u: NoteUser): Promise<boolean> {
	if (a.excludeOwnNotes && n.userId === a.userId) return false;
	if (a.excludeNotesInSensitiveChannel && n.channel?.isSensitive) return false;
	if (a.excludeBots && u.isBot) return false;
	if (a.localOnly && u.host != null) return false;
	if (!a.withReplies && n.replyId != null) return false;
	if (n.visibility === 'specified') {
		if (n.userId !== a.userId) {
			if (n.visibleUserIds == null) return false;
			if (!n.visibleUserIds.includes(a.userId)) return false;
		}
	}
	if (n.visibility === 'followers') {
		const isFollowing = Object.hasOwn(await f.fetchFollowings(a.userId), n.userId);
		if (!isFollowing && a.userId !== n.userId) return false;
	}
	if (a.src === 'list') {
		if (a.userListId == null) return false;
		if (!await f.exists({ where: { userListId: a.userListId, userId: n.userId } })) return false;
	} else if (a.src === 'users' || a.src === 'users_blacklist') {
		const accts = a.users.map(x => {
			const { username, host } = Acct.parse(x);
			return utility.getFullApAccount(username, host).toLowerCase();
		});
		const included = accts.includes(utility.getFullApAccount(u.username, u.host).toLowerCase());
		if (a.src === 'users' ? !included : included) return false;
	}
	for (const [source, exclude] of [[a.keywords, false], [a.excludeKeywords, true]] as const) {
		const keywords = source.map(xs => xs.filter(x => x !== '')).filter(xs => xs.length > 0);
		if (keywords.length === 0) continue;
		if (n.text == null && n.cw == null) return false;
		const text = (n.text ?? '') + '\n' + (n.cw ?? '');
		const matched = keywords.some(and => and.every(keyword =>
			a.caseSensitive ? text.includes(keyword) : text.toLowerCase().includes(keyword.toLowerCase())));
		if (matched === exclude) return false;
	}
	if (a.withFile && n.fileIds && n.fileIds.length === 0) return false;
	return true;
}

describe('アンテナの照合（WS-08）', () => {
	test('数千通りの組み合わせで、前の判定と結果も並びも同じ', async () => {
		let seed = 20261225;
		const random = () => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed / 2147483648;
		};
		const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
		const chance = (rate: number) => random() < rate;
		const words = ['hello', 'Hello', 'WORLD', 'İstanbul', 'はた', '\n', '', 'straße'];
		const keywords = () => Array.from({ length: pick([0, 0, 1, 2]) }, () => Array.from({ length: pick([0, 1, 1, 2]) }, () => pick(words)));
		const accts = ['@Alice', 'alice@local.example', '@bob@ドメイン.example', 'BOB@XN--ECKWD4C7C.example', '@bob', '', '@carol@remote.example'];

		const antennas = Array.from({ length: 150 }, (_, i) => antenna({
			id: `a${i}`, userId: pick(['owner1', 'owner2', 'u1']), src: pick(['home', 'all', 'users', 'list', 'list', 'users_blacklist']),
			userListId: pick(['l1', 'l2', 'l3', null]), users: Array.from({ length: pick([0, 1, 3]) }, () => pick(accts)),
			keywords: keywords(), excludeKeywords: chance(0.4) ? keywords() : [], caseSensitive: chance(0.5), localOnly: chance(0.1),
			excludeBots: chance(0.2), excludeOwnNotes: chance(0.2), withReplies: chance(0.8), withFile: chance(0.1), excludeNotesInSensitiveChannel: chance(0.2),
		}));
		const f = fixture(antennas);
		for (const key of ['l1:u1', 'l2:u2', 'l3:u1', 'l3:u2']) f.members.add(key);
		f.followings.owner1 = { u1: {} };
		f.followings.owner2 = { u2: {} };
		const users: NoteUser[] = [user, { id: 'u2', username: 'bob', host: 'ドメイン.example', isBot: false }, { id: 'u3', username: 'carol', host: 'remote.example', isBot: true }];

		const hits: Record<string, number> = {};
		for (let i = 0; i < 60; i++) {
			const author = pick(users);
			const n = note({
				id: `n${i}`, userId: author.id, text: pick([null, 'hello world', 'Hello はた', 'İstanbul STRASSE straße', '']), cw: pick([null, null, 'WORLD', 'hello']),
				visibility: pick(['public', 'home', 'followers', 'followers', 'specified']), visibleUserIds: pick([[], ['owner1'], ['owner2', 'u1'], undefined]),
				replyId: chance(0.2) ? 'r1' : null, fileIds: pick([[], ['f1'], undefined]), channel: pick([null, { isSensitive: true }, { isSensitive: false }]),
			});
			const expected: string[] = [];
			for (const a of antennas) {
				const hit = await legacyCheck(f, a, n, author);
				if (hit) {
					expected.push(a.id);
					hits[a.src] = (hits[a.src] ?? 0) + 1;
				}
				if (await f.service.checkHitAntenna(a, n, author) !== hit) throw new Error(`Mismatch: ${JSON.stringify({ a, n, author, hit })}`);
			}
			f.push.mockClear();
			expect(await f.match(n, author)).toEqual(expected);
			expect(f.push.mock.calls.map(([key, noteId, limit]) => [key, noteId, limit])).toEqual(expected.map(id => [`antennaTimeline:${id}`, n.id, 200]));
		}
		// どの種類も、当たる場合を通っていること
		for (const src of ['home', 'all', 'users', 'list', 'users_blacklist']) expect(hits[src]).toBeGreaterThan(20);
	});

	test('リストの所属は 1 本の問い合わせにまとめ、語で外れたアンテナの分は聞かない', async () => {
		const antennas = [
			...Array.from({ length: 20 }, (_, i) => antenna({ id: `hit${i}`, src: 'list', userListId: `l${i % 10}`, keywords: [['hello']] })),
			...Array.from({ length: 20 }, (_, i) => antenna({ id: `miss${i}`, src: 'list', userListId: `m${i}`, keywords: [['nothing']] })),
		];
		const f = fixture(antennas);
		f.members.add('l3:u1');
		expect(await f.match()).toEqual(['hit3', 'hit13']);
		expect(f.find).toHaveBeenCalledTimes(1);
		expect(f.find.mock.calls[0][0].where.userListId.value).toEqual(Array.from({ length: 10 }, (_, i) => `l${i}`));
		for (const a of antennas) await legacyCheck(f, a, note(), user);
		expect(f.exists).toHaveBeenCalledTimes(40);

		f.find.mockClear();
		expect(await f.match(note({ text: 'other' }))).toEqual([]);
		expect(f.find).not.toHaveBeenCalled();
	});

	test('リストの所属はノートごとに聞き直し、外したあとのノートを入れない', async () => {
		const f = fixture([antenna({ src: 'list', userListId: 'l1' })]);
		expect(await f.match()).toEqual([]);
		f.members.add('l1:u1');
		expect(await f.match()).toEqual(['a1']);
		f.members.delete('l1:u1');
		expect(await f.match()).toEqual([]);
	});

	test('アンテナを更新すると、語と利用者の照合も新しい設定になる', async () => {
		const f = fixture([antenna({ src: 'users', users: ['@alice'], keywords: [['hello']] })]);
		expect(await f.match()).toEqual(['a1']);
		f.emit('antennaUpdated', antenna({ src: 'users', users: ['@bob'], keywords: [['hello']] }));
		expect(await f.match()).toEqual([]);
		f.emit('antennaUpdated', antenna({ src: 'users', users: ['@bob', '@alice'], keywords: [['bye']] }));
		expect(await f.match()).toEqual([]);
		f.emit('antennaUpdated', antenna({ src: 'users', users: ['@alice'], keywords: [['HELLO']] }));
		expect(await f.match()).toEqual(['a1']);
		f.emit('antennaUpdated', antenna({ src: 'users', users: ['@alice'], keywords: [['HELLO']], caseSensitive: true }));
		expect(await f.match()).toEqual([]);
		f.emit('antennaDeleted', antenna());
		expect(await f.service.getAntennas()).toEqual([]);
	});
});

describe('照合に使う件数の上限', () => {
	const filler = (n: number) => Array.from({ length: n }, (_, i) => [`none${i}`]);

	test('保存の上限を超えた前からの設定も、照合の上限までは今までどおり働く', async () => {
		expect(await fixture([antenna({ keywords: [...filler(999), ['hello']] })]).match()).toEqual(['a1']);
		expect(await fixture([antenna({ excludeKeywords: [...filler(999), ['hello']] })]).match()).toEqual([]);
	});

	test('照合の上限より後ろの語は見ない。語が無い扱いにもしない', async () => {
		expect(await fixture([antenna({ keywords: [...filler(1000), ['hello']] })]).match()).toEqual([]);
		expect(await fixture([antenna({ keywords: [Array(90000).fill('none')] })]).match()).toEqual([]);
	});
});

describe('アンテナの最初の読み込み（WS-08）', () => {
	test('並んだ要求は 1 回の読み込みを共有し、その間の作成・更新・削除を落とさない', async () => {
		const f = fixture();
		const load = deferred<MiAntenna[]>();
		f.findBy.mockReturnValueOnce(load.promise);
		// 読み込む前の変更は DB の側にある
		f.emit('antennaCreated', antenna({ id: 'before' }));
		const waiting = [f.match(), f.match(), f.service.getAntennas().then(xs => xs.map(a => a.id))];
		f.emit('antennaCreated', antenna({ id: 'created' }));
		f.emit('antennaCreated', antenna({ id: 'both' }));
		f.emit('antennaUpdated', antenna({ id: 'updated', name: 'new' }));
		f.emit('antennaDeleted', antenna({ id: 'deleted' }));
		f.emit('antennaCreated', antenna({ id: 'gone' }));
		f.emit('antennaDeleted', antenna({ id: 'gone' }));
		load.resolve(['before', 'both', 'updated', 'deleted'].map(id => antenna({ id, name: 'old' })));

		const expected = ['before', 'both', 'updated', 'created'];
		expect(await Promise.all(waiting)).toEqual([expected, expected, expected]);
		expect(f.findBy).toHaveBeenCalledTimes(1);
		expect((await f.service.getAntennas()).find(a => a.id === 'updated')?.name).toBe('new');

		// 読み込みに入っていた物の作成が遅れて届いても、二重にしない
		f.emit('antennaCreated', antenna({ id: 'before' }));
		expect(await f.match()).toEqual(expected);
		expect(f.findBy).toHaveBeenCalledTimes(1);
	});

	test('読み込みに失敗したら、次の要求で読み直す', async () => {
		const f = fixture([antenna()]);
		const load = deferred<MiAntenna[]>();
		f.findBy.mockReturnValueOnce(load.promise);
		const waiting = Promise.allSettled([f.match(), f.match()]);
		f.emit('antennaCreated', antenna({ id: 'stale' }));
		load.reject(new Error('database is down'));
		expect((await waiting).map(x => x.status)).toEqual(['rejected', 'rejected']);
		expect(await f.match()).toEqual(['a1']);
		expect(f.findBy).toHaveBeenCalledTimes(2);
	});
});
