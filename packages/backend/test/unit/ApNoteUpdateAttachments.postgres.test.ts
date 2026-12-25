/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type * as Redis from 'ioredis';
import { MockResolver } from '../misc/mock-resolver.js';
import { DB_MAX_IMAGE_COMMENT_LENGTH } from '@/const.js';
import { CoreModule } from '@/core/CoreModule.js';
import { DriveService } from '@/core/DriveService.js';
import { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import { IdService } from '@/core/IdService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { ApImageService } from '@/core/activitypub/models/ApImageService.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { isDocument, type IObject, type IPost } from '@/core/activitypub/type.js';
import { DI } from '@/di-symbols.js';
import { GlobalModule } from '@/GlobalModule.js';
import { checkHttps } from '@/misc/check-https.js';
import { toArray } from '@/misc/prelude/array.js';
import { truncate } from '@/misc/truncate.js';
import type { DriveFilesRepository, MiDriveFile, MiMeta, MiNote, NotesRepository } from '@/models/_.js';
import type { MiRemoteUser } from '@/models/User.js';

const DAY = 24 * 60 * 60 * 1000;
const png = fs.readFileSync(new URL('../resources/hw.png', import.meta.url));
/** 後ろに字を足した PNG。画像としては同じに読め、md5 だけが変わる */
const body = (seed: string) => Buffer.concat([png, Buffer.from(seed)]);

type Attachment = Record<string, unknown> | string | null;
const doc = (name: string, patch: Record<string, unknown> = {}): Record<string, unknown> => ({
	type: 'Document', mediaType: 'image/png', url: `${origin}/${name}.png`, name: `alt ${name}`, ...patch,
});

// 偽の相手サーバー。届いた要求をすべて記録する
let requests: string[] = [];
let respond: (path: string) => { status?: number; body?: Buffer };
let origin: string;
const server = http.createServer((req, res) => {
	requests.push(`${req.method} ${req.url} ${req.headers['user-agent']}`);
	const { status = 200, body: data = body(req.url!) } = respond(req.url!);
	res.writeHead(status, { 'content-type': 'image/png' }).end(status === 200 ? data : undefined);
});
const paths = (list = requests) => list.map(request => request.split(' ')[1].slice(1).replace('.png', ''));

let app: TestingModule;
let images: ApImageService;
let notes: ApNoteService;
let persons: ApPersonService;
let drive: DriveService;
let ids: IdService;
let redis: Redis.Redis;
let files: DriveFilesRepository;
let noteRows: NotesRepository;
const meta = {} as MiMeta;

beforeAll(async () => {
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await Test.createTestingModule({ imports: [GlobalModule, CoreModule] })
		.overrideProvider(DI.meta).useValue(meta)
		.compile();
	await app.init();
	app.enableShutdownHooks();
	images = app.get(ApImageService);
	notes = app.get(ApNoteService);
	persons = app.get(ApPersonService);
	drive = app.get(DriveService);
	ids = app.get(IdService);
	redis = app.get(DI.redis);
	files = app.get(DI.driveFilesRepository);
	noteRows = app.get(DI.notesRepository);
}, 60000);
afterAll(async () => {
	await app?.close();
	server.closeAllConnections();
	await new Promise(resolve => server.close(resolve));
});
beforeEach(() => {
	vi.spyOn(app.get(FederatedInstanceService), 'fetch').mockImplementation(() => new Promise(() => {}));
	for (const key of Object.keys(meta)) delete (meta as unknown as Record<string, unknown>)[key];
	Object.assign(meta, {
		cacheRemoteFiles: false, cacheRemoteSensitiveFiles: true, blockedHosts: [], sensitiveWords: [], prohibitedWords: [],
		mediaSilencedHosts: [], sensitiveMediaDetection: 'none',
	});
	respond = () => ({});
	requests = [];
});

/** 直す前の ApNoteService.updateNote の添付のくり返しと、ApImageService.createImage の写し */
async function legacyResolve(actor: MiRemoteUser, note: IPost): Promise<MiDriveFile[]> {
	const createImage = async (image: IObject): Promise<MiDriveFile | null> => {
		if (actor.isSuspended) throw new Error('actor has been suspended');
		if (!isDocument(image)) return null;
		if (image.url == null) return null;
		if (typeof image.url !== 'string') return null;
		if (!checkHttps(image.url)) return null;
		const shouldBeCached = meta.cacheRemoteFiles && (meta.cacheRemoteSensitiveFiles || !image.sensitive);
		const file = await drive.uploadFromUrl({
			url: image.url, user: actor, uri: image.url, sensitive: image.sensitive, isLink: !shouldBeCached,
			comment: truncate(image.name ?? undefined, DB_MAX_IMAGE_COMMENT_LENGTH),
		});
		if (!file.isLink || file.url === image.url) return file;
		await files.update({ id: file.id }, { url: image.url, uri: image.url });
		return await files.findOneByOrFail({ id: file.id });
	};
	const result: MiDriveFile[] = [];
	for (const attach of toArray(note.attachment)) {
		attach.sensitive ??= note.sensitive;
		const file = await createImage(attach);
		if (file) result.push(file);
	}
	return result;
}

let count = 0;
type World = Awaited<ReturnType<typeof createWorld>>;

/** 添付つきの投稿を 1 つ受け取った状態を作る。ageDays を渡すと、ファイルの行をその日数だけ前に作られた物にする */
async function createWorld(attachment: Attachment[], ageDays = 0) {
	const n = ++count;
	const host = `https://attach${n}.test`;
	const actorId = `${host}/users/alice${n}`;
	const resolver = new MockResolver(await app.resolve(LoggerService));
	resolver.register(actorId, {
		'@context': 'https://www.w3.org/ns/activitystreams', id: actorId, type: 'Person',
		preferredUsername: `alice${n}`, inbox: `${actorId}/inbox`, outbox: `${actorId}/outbox`,
	});
	const actor = await persons.createPerson(actorId, resolver);
	const post = { id: `${host}/notes/1`, type: 'Note', attributedTo: actorId, to: 'https://www.w3.org/ns/activitystreams#Public', content: 'before' };
	const created = await notes.createNote({ ...post, attachment: structuredClone(attachment) } as never, actor, resolver, true);
	const world = { actor, resolver, post, noteId: created!.id, original: [] as string[] };
	if (ageDays > 0) await age(world, ageDays);
	world.original = [...new Set((await row(world)).fileIds)];
	requests = [];
	return world;
}

const row = (world: { noteId: string }): Promise<MiNote> => noteRows.findOneByOrFail({ id: world.noteId });

async function age(world: { noteId: string }, days: number) {
	const { fileIds } = await row(world);
	const renamed = new Map<string, string>();
	for (const id of new Set(fileIds)) {
		renamed.set(id, ids.gen(Date.now() - days * DAY));
		await files.update({ id }, { id: renamed.get(id) });
	}
	await noteRows.update({ id: world.noteId }, { fileIds: fileIds.map(id => renamed.get(id)!) });
}

/** Update を 1 回受け取る。例外が出たときは、その文を返す */
async function update(world: World, attachment: Attachment[], patch: Record<string, unknown> = {}): Promise<string> {
	return await notes.updateNote({ ...world.post, content: 'after', attachment: structuredClone(attachment), ...patch } as never, await row(world), world.resolver, true)
		.then(result => result instanceof Error ? `returned: ${result.message}` : 'ok', error => `thrown: ${error.message}`);
}

/** 投稿と、その人のファイルの行のすべて。ランダムな列と時刻を除き、ID は「はじめの何番目の行か」に直す */
async function snapshot(world: World) {
	const note = await row(world);
	const all = await files.findBy({ userId: world.actor.id });
	const label = (id: string) => {
		const index = world.original.indexOf(id);
		return index === -1 ? `new ${all.find(file => file.id === id)?.uri}` : `original ${index}`;
	};
	return {
		text: note.text, types: note.attachedFileTypes, fileIds: note.fileIds.map(label),
		files: all.map(file => {
			const { id, userId, userHost, accessKey, thumbnailAccessKey, webpublicAccessKey, url, thumbnailUrl, webpublicUrl, ...rest } = file;
			return { ...rest, id: label(id), url: file.isLink ? url : url.replace(accessKey!, 'KEY') };
		}).sort((a, b) => `${a.id} ${a.uri}`.localeCompare(`${b.id} ${b.uri}`)),
	};
}

const isSubsequence = (part: string[], whole: string[]) => {
	let i = 0;
	for (const item of whole) if (i < part.length && part[i] === item) i++;
	return i === part.length;
};

type Case = {
	name: string; before: Attachment[]; after: Attachment[]; ageDays?: number; note?: Record<string, unknown>;
	/** 投稿を受け取ったあと、Update の前にすること */
	prepare?: (world: World) => Promise<void> | void;
	old: string[]; now: string[];
};

async function compare(c: Case) {
	const run = async (legacy: boolean) => {
		respond = () => ({});
		const world = await createWorld(c.before, c.ageDays);
		await c.prepare?.(world);
		requests = [];
		if (legacy) vi.spyOn(images, 'resolveUpdatedAttachments').mockImplementation(legacyResolve);
		const result = await update(world, c.after, c.note);
		return { result, requests: [...requests], state: await snapshot(world), world };
	};
	const now = await run(false);
	const old = await run(true);
	expect(paths(old.requests)).toEqual(c.old);
	expect(paths(now.requests)).toEqual(c.now);
	// URL だけでなく、メソッドと User-Agent も含めて前の並びの一部
	expect(isSubsequence(now.requests, old.requests)).toBe(true);
	return { old, now };
}

const cases: (() => Case)[] = [
	() => ({ name: '本文だけの編集', before: [doc('a'), doc('b'), doc('c')], after: [doc('a'), doc('b'), doc('c')], old: ['a', 'b', 'c'], now: [] }),
	() => ({ name: '説明を変えた', before: [doc('a')], after: [doc('a', { name: 'new alt' })], old: ['a'], now: [] }),
	() => ({ name: '説明を消した・ファイル名と同じにした', before: [doc('a'), doc('b')], after: [doc('a', { name: undefined }), doc('b', { name: 'b.png' })], old: ['a', 'b'], now: [] }),
	() => ({ name: '添付をセンシティブにした', before: [doc('a'), doc('b')], after: [doc('a'), doc('b', { sensitive: true })], old: ['a', 'b'], now: [] }),
	() => ({ name: '投稿をセンシティブにした', before: [doc('a'), doc('b', { sensitive: false })], after: [doc('a'), doc('b', { sensitive: false })], note: { sensitive: true }, old: ['a', 'b'], now: [] }),
	() => ({ name: 'センシティブを外した', before: [doc('a', { sensitive: true })], after: [doc('a', { sensitive: false })], old: ['a'], now: [] }),
	() => ({ name: '並べ替え', before: [doc('a'), doc('b'), doc('c')], after: [doc('c'), doc('a'), doc('b')], old: ['c', 'a', 'b'], now: [] }),
	() => ({ name: '1 つ消した', before: [doc('a'), doc('b'), doc('c')], after: [doc('a'), doc('c')], old: ['a', 'c'], now: [] }),
	() => ({ name: '全部消した', before: [doc('a')], after: [], old: [], now: [] }),
	() => ({ name: '同じ URL が 2 つ', before: [doc('a'), doc('a'), doc('b')], after: [doc('a'), doc('a', { sensitive: true }), doc('b')], old: ['a', 'a', 'b'], now: [] }),
	() => ({ name: '同じ URL を 2 つに増やした', before: [doc('a')], after: [doc('a'), doc('a')], old: ['a', 'a'], now: [] }),
	() => ({ name: '先頭が新しい', before: [doc('a'), doc('b')], after: [doc('x'), doc('a'), doc('b')], old: ['x', 'a', 'b'], now: ['x'] }),
	() => ({ name: '途中の 1 つだけが新しい', before: [doc('a'), doc('b'), doc('c')], after: [doc('a'), doc('x'), doc('c')], old: ['a', 'x', 'c'], now: ['a', 'x'] }),
	() => ({ name: '末尾が新しい', before: [doc('a'), doc('b')], after: [doc('a'), doc('b'), doc('x')], old: ['a', 'b', 'x'], now: ['a', 'b', 'x'] }),
	() => ({ name: '問い合わせの部分だけが違う URL', before: [doc('a')], after: [doc('a', { url: `${origin}/a.png?v=2` })], old: ['a?v=2'], now: ['a?v=2'] }),
	() => ({
		name: '添付でない物・URL の無い物・https でない物が混ざる', before: [doc('a'), doc('b')],
		after: [{ type: 'Link', href: `${origin}/z.png` }, doc('a'), doc('n', { url: undefined }), doc('n', { url: [`${origin}/n.png`] }), doc('n', { url: 'ftp://127.0.0.1/n.png' }), doc('b')],
		old: ['a', 'b'], now: [],
	}),
	() => ({ name: '末尾に null', before: [doc('a')], after: [doc('a'), null], old: ['a'], now: ['a'] }),
	() => ({ name: '末尾に文字列', before: [doc('a')], after: [doc('a'), `${origin}/b.png`], old: ['a'], now: ['a'] }),
	() => ({ name: '作られて 8 日の行', before: [doc('a'), doc('b')], after: [doc('a'), doc('b')], ageDays: 8, old: ['a', 'b'], now: ['a', 'b'] }),
	() => ({ name: '作られて 6 日の行', before: [doc('a'), doc('b')], after: [doc('a'), doc('b')], ageDays: 6, old: ['a', 'b'], now: [] }),
	() => ({
		name: '8 日の行で、相手の中身が変わっている', before: [doc('a'), doc('b')], after: [doc('a'), doc('b')], ageDays: 8,
		prepare: () => { respond = path => path === '/a.png' ? { body: body('changed') } : {}; }, old: ['a', 'b'], now: ['a', 'b'],
	}),
	() => ({
		name: 'ファイルの行が消えている', before: [doc('a'), doc('b')], after: [doc('a'), doc('b')],
		prepare: async world => { await files.delete({ id: world.original[0] }); }, old: ['a', 'b'], now: ['a'],
	}),
	() => ({
		name: '行の持ち主が違う', before: [doc('a')], after: [doc('a')],
		prepare: async world => { await files.update({ id: world.original[0] }, { userId: null }); }, old: ['a'], now: ['a'],
	}),
	() => ({
		name: '投稿が使っていないファイルとは比べない', before: [doc('a'), doc('b')], after: [doc('a'), doc('b')],
		prepare: async world => { await noteRows.update({ id: world.noteId }, { fileIds: [world.original[1]] }); }, old: ['a', 'b'], now: ['a'],
	}),
];

describe('投稿の Update で、URL の変わらない添付を取り直さない（FI-05）', () => {
	describe.each([false, true])('リモートのファイルを置く設定=%s', cacheRemoteFiles => {
		test.each(cases.map((make, i) => [i, make] as const))('前と同じ結果で、要求は前の並びの一部（%i）', async (_i, make) => {
			meta.cacheRemoteFiles = cacheRemoteFiles;
			const c = make();
			const { old, now } = await compare(c);
			expect(now.result, c.name).toBe(old.result);
			expect(now.state, c.name).toEqual(old.state);
		});
	});

	test('リンクの行の url が uri と違うときは、今までどおり取りに行って url を直す', async () => {
		const { old, now } = await compare({
			name: '', before: [doc('a')], after: [doc('a')], old: ['a'], now: ['a'],
			prepare: async world => { await files.update({ id: world.original[0] }, { url: `${origin}/other.png` }); },
		});
		expect(now.state.files[0].url).toBe(`${origin}/a.png`);
		expect(now.state).toEqual(old.state);
	});

	test('期限切れで直リンクに戻った行も、そのまま使う', async () => {
		meta.cacheRemoteFiles = true;
		const { old, now } = await compare({
			name: '', before: [doc('a')], after: [doc('a')], old: ['a'], now: [],
			prepare: async world => { await drive.deleteFileSync(await files.findOneByOrFail({ id: world.original[0] }), true); },
		});
		expect(now.state.files[0]).toMatchObject({ isLink: true, url: `${origin}/a.png` });
		expect(now.state).toEqual(old.state);
	});

	test.each([404, 429, 500])('前の添付が %i を返すとき、後ろの新しい添付へ、前は出なかった要求を出さない', async status => {
		const { old, now } = await compare({
			name: '', before: [doc('a'), doc('b')], after: [doc('a'), doc('x'), doc('y')], old: ['a'], now: ['a'],
			prepare: () => { respond = path => path === '/a.png' ? { status } : {}; },
		});
		expect(old.result).toMatch(/^thrown/);
		expect(now.result).toBe(old.result);
		expect(now.state).toEqual(old.state);
	});

	test('新しい添付が失敗したときは、前と同じ所で止まる', async () => {
		const { old, now } = await compare({
			name: '', before: [doc('a')], after: [doc('x'), doc('a')], old: ['x'], now: ['x'],
			prepare: () => { respond = () => ({ status: 500 }); },
		});
		expect(now.result).toBe(old.result);
		expect(now.state).toEqual(old.state);
	});

	test('変わっていない添付を相手が返せなくなっていても、編集は反映される（前は反映されなかった）', async () => {
		const { old, now } = await compare({
			name: '', before: [doc('a')], after: [doc('a')], old: ['a'], now: [],
			prepare: () => { respond = () => ({ status: 404 }); },
		});
		expect([old.result, old.state.text]).toEqual(['thrown: 404 Not Found', 'before']);
		expect([now.result, now.state.text]).toEqual(['ok', 'after']);
		expect(now.state.fileIds).toEqual(['original 0']);
	});

	test.each([404, 500])('投稿者の情報が古いときは省かず、%i なら前と同じ所で止まる', async status => {
		const { old, now } = await compare({
			name: '', before: [doc('a')], after: [doc('a')], old: ['a'], now: ['a'],
			prepare: async world => {
				respond = () => ({ status });
				// updateNote は、メモリに控えた投稿者の情報を使う
				(await persons.fetchPerson(world.post.attributedTo) as MiRemoteUser).lastFetchedAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
			},
		});
		expect(now.result).toBe(old.result);
		expect(now.state.text).toBe('before');
	});

	test('同じ URL のまま中身が変わったときは、7 日のあいだ前の画像のままになる', async () => {
		const changed = () => { respond = () => ({ body: body('changed') }); };
		const { old, now } = await compare({ name: '', before: [doc('a')], after: [doc('a')], old: ['a'], now: [], prepare: changed });
		expect(old.state.fileIds).toEqual([`new ${origin}/a.png`]);
		expect(now.state.fileIds).toEqual(['original 0']);
		// 期限を過ぎれば、次の Update で新しい中身になる
		await age(now.world, 8);
		requests = [];
		await update(now.world, [doc('a')]);
		expect(paths()).toEqual(['a']);
		expect((await row(now.world)).fileIds).toHaveLength(1);
		expect((await snapshot(now.world)).fileIds).toEqual([`new ${origin}/a.png`]);
	});

	test('古い行は 1 回だけ取り直し、期限の付いた記録を残す', async () => {
		const world = await createWorld([doc('a'), doc('b')], 30);
		await update(world, [doc('a'), doc('b')]);
		expect(paths()).toEqual(['a', 'b']);
		for (const id of world.original) {
			const ttl = await redis.ttl(`remoteAttachmentChecked:${id}`);
			expect(ttl).toBeGreaterThan(7 * 86400 - 60);
			expect(ttl).toBeLessThanOrEqual(7 * 86400);
		}
		requests = [];
		for (let i = 0; i < 3; i++) expect(await update(world, [doc('b'), doc('a')])).toBe('ok');
		expect(requests).toEqual([]);
		await redis.del(`remoteAttachmentChecked:${world.original[1]}`);
		await update(world, [doc('b'), doc('a')]);
		expect(paths()).toEqual(['b']);
	});

	test('同じ中身が別の URL で登録済みの行は、確かめた物として記録しない', async () => {
		meta.cacheRemoteFiles = true;
		respond = () => ({ body: body('same') });
		const world = await createWorld([doc('a')], 30);
		respond = () => ({ body: body('same') });
		await update(world, [doc('b')]);
		expect((await row(world)).fileIds).toEqual(world.original);
		expect(await redis.exists(`remoteAttachmentChecked:${world.original[0]}`)).toBe(0);
	});

	test('Redis が使えないときは取りに行かず、受け取りも失敗しない', async () => {
		const target = images as unknown as { redisClient: unknown };
		const real = target.redisClient;
		const fail = vi.fn().mockRejectedValue(new Error('redis is down'));
		try {
			target.redisClient = { mget: fail, set: fail };
			const world = await createWorld([doc('a')], 30);
			expect(await update(world, [doc('a')])).toBe('ok');
			expect(requests).toEqual([]);
			// 新しい添付は今までどおり取りに行き、記録に失敗しても投稿は変わる
			expect(await update(world, [doc('x')])).toBe('ok');
			expect(paths()).toEqual(['x']);
			expect(fail).toHaveBeenCalledTimes(2);
		} finally {
			target.redisClient = real;
		}
	});

	test('凍結された投稿者の添付は、行があっても使わない', async () => {
		const world = await createWorld([doc('a')]);
		await expect(images.resolveUpdatedAttachments({ ...world.actor, isSuspended: true } as MiRemoteUser, { attachment: [doc('a')] } as never, world.original))
			.rejects.toThrow('actor has been suspended');
		expect(requests).toEqual([]);
	});

	test('同時に届いても、要求は前より増えない', async () => {
		const run = async (legacy: boolean, days: number) => {
			const world = await createWorld([doc('a'), doc('b')], days);
			if (legacy) vi.spyOn(images, 'resolveUpdatedAttachments').mockImplementation(legacyResolve);
			await Promise.all([1, 2, 3].map(() => update(world, [doc('a'), doc('b')])));
			expect((await snapshot(world)).fileIds).toEqual(['original 0', 'original 1']);
			return requests.length;
		};
		expect(await run(false, 0)).toBe(0);
		expect(await run(false, 8)).toBeLessThanOrEqual(6);
		expect(await run(true, 0)).toBe(6);
	});

	test('アイコンなどが使う resolveImage は、今までどおり毎回取りに行く', async () => {
		const world = await createWorld([doc('a')]);
		await images.resolveImage(world.actor, doc('a') as never);
		await images.resolveImage(world.actor, doc('a') as never);
		expect(paths()).toEqual(['a', 'a']);
	});
});
