/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { CDID, ComputeCCID, ComputeCKID, GenerateIdentity, LoadKey, NotFoundError, ServerOfflineError, Sign } from '@concrnt/client';
import { ConcrntListGoneError, ConcrntService, isConcrntOffline, CONCRNT_SCHEMAS as schemas, CONCRNT_TWEMOJI_URL, concrntProfileUri, concrntProfileWebUrl, concrntTimelineUri, newConcrntPostKey, normalizeConcrntMessage } from './service.js';
import { concrntOwnPostProfile } from './post-key.js';
import type { Api, Document, Server, SignedDocument } from '@concrnt/client';
import type { ConcrntServiceOptions } from './service.js';
import type { ConcrntOperation, ConcrntPinnedList } from './types.js';
import { ConcrntStorage } from './storage.js';
import { ConcrntProtocolError, createConcrntApi, parseConcrntSubkey } from './protocol.js';

const self = 'con1self';
const other = 'con1other';
const home = 'self.example';
const original = `${concrntProfileUri(other, 'work')}/posts/original`;
const date = new Date('2026-10-21T00:00:00.000Z');

function record(key: string, schema: string, value: unknown, author = self): Document<unknown> {
	return { kind: 'record', key, schema, value, author, createdAt: date };
}

function signed(document: Document<unknown>, ccfs = `ccfs://${other}/concrnt/receipt`): SignedDocument {
	return { cckv: document.key ?? '', ccfs, document: JSON.stringify(document), proof: { type: 'fixture', signature: 'fixture' } };
}

/**
 * ConcrntStorage.saveOperation と同じ決まりの onOperation（本物の ConcrntStorage を記憶の中だけで使う。送った記録の試しの共通の部品）。
 * 初めの保存は create。それからの保存で段の数・id・document を変えると投げ、claimStep の段は前の保存で prepared・今回 submitting でなければ投げる。
 * saved は保存できた記録の写し。seed は送り直しの試しで「保存してあった記録」を置き直す（試しが段を prepared に戻したもの）。
 */
function strictOperationStore() {
	const values = new Map<string, unknown>();
	const storage = new ConcrntStorage({
		get: async <T>(key: string) => structuredClone(values.get(key)) as T | undefined,
		set: async (key, value) => { values.set(key, structuredClone(value)); },
		delete: async key => { values.delete(key); },
		keys: async () => [...values.keys()],
		clear: async () => { values.clear(); },
	});
	const owner = 'hataskey.example/fixture';
	const saved: ConcrntOperation[] = [];
	const onOperation: NonNullable<ConcrntServiceOptions['onOperation']> = async (operation, options) => {
		await storage.saveOperation(owner, operation, options);
		saved.push(structuredClone(operation));
	};
	const seed = async (operation: ConcrntOperation) => {
		for (const key of [...values.keys()]) if (key.endsWith(`operation:${operation.ccid}:${operation.id}`)) values.delete(key);
		await storage.saveOperation(owner, structuredClone(operation), { create: true });
	};
	return { onOperation, saved, seed };
}

function setup(options: ConcrntServiceOptions = {}) {
	const store = strictOperationStore();
	const docs = new Map<string, Document<unknown>>();
	for (const ccid of [self, other]) {
		for (const profile of ['main', 'work']) {
			const uri = concrntProfileUri(ccid, profile);
			docs.set(uri, record(uri, schemas.profile, { username: `${ccid}/${profile}` }, ccid));
			const timeline = concrntTimelineUri(ccid, profile, 'home');
			docs.set(timeline, record(timeline, 'https://schema.concrnt.world/t/user.json', {}, ccid));
			const lists = `${uri}/lists`;
			docs.set(lists, record(lists, 'pinned', [], ccid));
		}
	}
	docs.set(original, { ...record(original, schemas.markdown, { body: '元投稿の本文は転載しない' }, other), distributes: [concrntTimelineUri(other, 'work', 'home')] });
	const lookup = async (uri: string) => {
		const document = docs.get(uri);
		if (!document) throw new Error('missing');
		return structuredClone(document);
	};
	const api = {
		cache: {},
		getServer: vi.fn(async (_domain: string, _options?: unknown) => ({ domain: home, meta: { nickname: '接続先サーバー', logo: 'https://cdn.example/server.png' } }) as Server),
		getDocument: vi.fn(lookup),
		getResource: vi.fn(async (uri: string) => signed(await lookup(uri))),
		resolveDomain: vi.fn(async (owner: string) => owner === other ? 'source.example' : home),
		queryAll: vi.fn(async (_query: unknown) => [] as SignedDocument[]),
		query: vi.fn(async (_query: unknown) => ({ items: [] as SignedDocument[], next: null as string | null, prev: null })),
		getTimelineRanged: vi.fn(async (_timelines?: string[], _params?: unknown, _domain?: string) => [] as { href: string; timestamp: Date }[]),
		getAssociationCounts: vi.fn(async () => ({} as Record<string, number>)),
		getAssociationsAll: vi.fn(async () => [] as SignedDocument[]),
		getAssociations: vi.fn(async (_uri?: string, _query?: unknown) => ({ items: [] as SignedDocument[], next: null as string | null, prev: null })),
		commit: vi.fn(async (document: Document<unknown>, _domain?: string) => signed(document)),
		requestConcrntApi: vi.fn(async (_host?: string, _endpoint?: string, _args?: unknown) => [] as unknown),
		callConcrntApi: vi.fn(async (_host?: string, _endpoint?: string, _args?: unknown, _init?: unknown) => ({ content: { url: 'https://storage.example/upload?signed=one', file: { url: 'https://storage.example/image.png' } } })),
	};
	const anonymous = { cache: {}, getDocument: vi.fn(lookup) };
	const service = new ConcrntService(api as unknown as Api, self, home, { anonymousApi: anonymous as unknown as Api, onOperation: store.onOperation, ...options });
	return { api, anonymous, docs, service, store };
}

describe('コンカレントの読み取り', () => {
	test('表示用サーバー情報は接続時のキャッシュだけから取り出す', async () => {
		const { api, service } = setup();
		await expect(service.getServerInfo()).resolves.toEqual({ domain: home, name: '接続先サーバー', iconUrl: 'https://cdn.example/server.png' });
		expect(api.getServer).toHaveBeenCalledExactlyOnceWith(home, { cache: 'cache-only' });
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('サーバー情報のキャッシュが使えなくてもドメイン表示へ戻す', async () => {
		const { api, service } = setup();
		api.getServer.mockRejectedValue(new ConcrntProtocolError('capability'));
		await expect(service.getServerInfo()).resolves.toEqual({ domain: home, name: home });
		expect(api.getServer).toHaveBeenCalledExactlyOnceWith(home, { cache: 'cache-only' });
	});

	test('別ドメインのサーバー名とアイコンを採用しない', async () => {
		const { api, service } = setup();
		api.getServer.mockResolvedValue({ domain: 'other.example', meta: { nickname: '別ドメイン', logo: 'https://other.example/icon.png' } } as Server);
		await expect(service.getServerInfo()).resolves.toEqual({ domain: home, name: home });
	});

	test('プロフィール一覧は所有者と直下のキーを確認し、既存データを作成しない', async () => {
		const { api, service } = setup();
		api.queryAll.mockResolvedValue([
			signed(record(concrntProfileUri(self, 'work'), schemas.profile, { username: '作業' })),
			signed(record(concrntProfileUri(self, 'main'), schemas.profile, { username: 'メイン' })),
			signed(record(concrntProfileUri(other, 'main'), schemas.profile, { username: '別の人' }, other)),
			signed(record(`${concrntProfileUri(self, 'main')}/posts/x`, schemas.profile, { username: '子文書' })),
		]);
		expect((await service.getProfiles()).map(profile => profile.id)).toEqual(['main', 'work']);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('未作成のリストは自動作成しない', async () => {
		const { api, service } = setup();
		api.getDocument.mockRejectedValue(new NotFoundError('missing', concrntProfileUri(self, 'main')));
		expect(await service.getLists('main')).toEqual([]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('ピン設定だけが404でも既存リストの選択とタイムライン取得を続ける', async () => {
		const { api, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const listUri = `${parent}/friends`;
		const source = concrntTimelineUri(other, 'work', 'home');
		api.getDocument.mockRejectedValue(new ConcrntProtocolError('network', 404));
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string };
			return q.parent === parent ? [signed(record(listUri, schemas.list, { name: '友達', iconURL: 'https://emoji.example/friends.png' }))]
				: q.prefix === `${listUri}/` ? [signed(record(`${listUri}/ref`, schemas.reference, { href: source }))] : [];
		});
		await expect(service.getLists('main')).resolves.toMatchObject([{ uri: listUri, name: '友達', iconUrl: 'https://emoji.example/friends.png', timelines: [source], pinned: false }]);
		await expect(service.getTimeline('main', listUri)).resolves.toMatchObject({ items: [], next: null, unavailable: 0, timelines: [concrntTimelineUri(self, 'main', 'home'), source] });
		expect(api.getTimelineRanged.mock.calls[0]?.[0]).toEqual([concrntTimelineUri(self, 'main', 'home'), source]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('読み終えたリストを渡せば、リストを読み直さずに同じ TL を読む。別のリストなら読み直す', async () => {
		const { api, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const listUris = ['a', 'b', 'c', 'd', 'e'].map(id => `${parent}/${id}`);
		const source = concrntTimelineUri(other, 'work', 'home');
		api.getDocument.mockRejectedValue(new ConcrntProtocolError('network', 404));
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string };
			return q.parent === parent ? listUris.map(uri => signed(record(uri, schemas.list, { name: 'リスト' })))
				: listUris.some(uri => q.prefix === `${uri}/`) ? [signed(record(`${q.prefix}ref`, schemas.reference, { href: source }))] : [];
		});
		const requests = () => api.getDocument.mock.calls.length + api.queryAll.mock.calls.length;
		const lists = await service.getLists('main');
		expect(requests()).toBe(7);
		const given = await service.getTimeline('main', listUris[0], undefined, { list: lists[0] });
		expect(requests()).toBe(7);
		expect(given.timelines).toEqual([concrntTimelineUri(self, 'main', 'home'), source]);
		expect((await service.getTimeline('main', listUris[1], undefined, { list: lists[0] })).timelines).toEqual(given.timelines);
		expect(requests()).toBe(14);
	});

	test('TL は頭から途切れずに読めた分ずつ渡し、同時の読み込みと読む数は増やさない', async () => {
		const { api, service } = setup();
		const uris = Array.from({ length: 10 }, (_, index) => `${concrntProfileUri(other, 'work')}/posts/p${index}`);
		api.getTimelineRanged.mockResolvedValue(uris.map(href => ({ href, timestamp: date.toISOString() })) as never);
		const waiting = new Map<string, () => void>();
		let running = 0;
		let most = 0;
		const read = vi.spyOn(service, 'getMessage').mockImplementation(async uri => {
			most = Math.max(most, ++running);
			await new Promise<void>(resolve => { waiting.set(uri, resolve); });
			running--;
			if (uri === uris[2]) throw new ConcrntProtocolError('network', 403);
			// 3 と 4 は同じ投稿を指す
			return { uri: uri === uris[4] ? uris[3] : uri } as never;
		});
		const batches: string[][] = [];
		const result = service.getTimeline('main', undefined, undefined, { onItems: items => { batches.push(items.map(item => item.uri)); } });
		const finish = async (index: number) => {
			await vi.waitFor(() => expect(waiting.has(uris[index])).toBe(true));
			waiting.get(uris[index])!();
			for (let tick = 0; tick < 5; tick++) await Promise.resolve();
		};
		await finish(1);
		expect(batches).toEqual([]);
		await finish(0);
		expect(batches).toEqual([[uris[0], uris[1]]]);
		await finish(3);
		await finish(4);
		expect(batches).toHaveLength(1);
		await finish(2);
		expect(batches).toEqual([[uris[0], uris[1]], [uris[3]]]);
		for (const index of [5, 6, 7, 8, 9]) await finish(index);
		const page = await result;
		expect(batches.flat()).toEqual(page.items.map(item => item.uri));
		expect(page.unavailable).toBe(1);
		expect(read).toHaveBeenCalledTimes(10);
		expect(most).toBe(6);
	});

	// 旗鯖fork: 本物のサーバーで、公式アプリで作った古いリストが parent と schema の絞り込みに出なかった（parent だけなら出る。V6・裁定 34）。
	test('リストは parent だけで読んで schema で手元で絞り、ピンにだけある自分のリストは 1 件ずつ読んで足す', async () => {
		const { api, docs, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const queried = `${parent}/1700000000001`;
		const legacy = `${parent}/sq6v47jd149h0q4j0068ppqzat0`;
		const missing = `${parent}/1787905205231`;
		const notList = `${parent}/note`;
		const foreign = `${concrntProfileUri(other, 'main')}/lists/1`;
		const work = `${concrntProfileUri(self, 'work')}/lists/1`;
		docs.set(parent, record(parent, schemas.pinnedLists, [{ uri: legacy }, { uri: missing }, { uri: notList }, { uri: foreign }, { uri: work }, { uri: queried }]));
		docs.set(legacy, record(legacy, schemas.list, { name: '公式アプリのリスト' }));
		docs.set(notList, record(notList, schemas.markdown, { body: 'リストではない' }));
		docs.set(foreign, record(foreign, schemas.list, { name: 'ほかの人' }, other));
		docs.set(work, record(work, schemas.list, { name: '別のプロフィール' }));
		api.getDocument.mockImplementation(async (uri: string) => {
			const document = docs.get(uri);
			if (!document) throw new ConcrntProtocolError('network', 404);
			return structuredClone(document);
		});
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string; schema?: string };
			// サーバーは schema で絞ると古いリストを落とす。parent だけなら、schema 違いの行も混ぜて返す。
			if (q.parent === parent) return q.schema ? [signed(record(queried, schemas.list, { name: '新しいリスト' }))] : [
				signed(record(queried, schemas.list, { name: '新しいリスト' })),
				signed(record(`${parent}/other`, 'https://schema.concrnt.world/s/other.json', { name: '別の文書' })),
			];
			return [];
		});
		const lists = await service.getLists('main');
		expect(lists.map(list => [list.uri, list.name, list.pinned])).toEqual([[legacy, '公式アプリのリスト', true], [queried, '新しいリスト', true]]);
		expect(api.queryAll).toHaveBeenCalledWith({ parent }, home, { cache: 'no-cache' });
		// ピンにだけある URI は、自分の main のリストの形のものだけを読む（ほかの人・別のプロフィールは読まない）。
		const read = api.getDocument.mock.calls.map(call => call[0]);
		expect(read).toEqual(expect.arrayContaining([legacy, missing, notList]));
		expect(read).not.toContain(foreign);
		expect(read).not.toContain(work);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('ピンにだけあるリストが読めないときは、黙って飛ばしてほかのリストを出す', async () => {
		const { api, docs, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const queried = `${parent}/1700000000001`;
		const broken = `${parent}/1700000000002`;
		docs.set(parent, record(parent, schemas.pinnedLists, [{ uri: broken }, { uri: queried }]));
		api.getDocument.mockImplementation(async (uri: string) => {
			if (uri === broken) throw new ConcrntProtocolError('network', 500);
			const document = docs.get(uri);
			if (!document) throw new ConcrntProtocolError('network', 404);
			return structuredClone(document);
		});
		api.queryAll.mockImplementation(async query => (query as { parent?: string }).parent === parent ? [signed(record(queried, schemas.list, { name: '新しいリスト' }))] : []);
		expect((await service.getLists('main')).map(list => list.uri)).toEqual([queried]);
	});

	test.each([
		new ConcrntProtocolError('network', 403),
		new ConcrntProtocolError('network', 500),
		new ConcrntProtocolError('network'),
		new ConcrntProtocolError('auth', 404),
		new ConcrntProtocolError('capability', 404),
		Object.assign(new Error('unknown'), { status: 404 }),
		Object.assign(new Error('wrong status type'), { code: 'network', status: '404' }),
	])('ピン設定の取得失敗を404欠落以外は無視しない: %s', async error => {
		const { api, service } = setup();
		api.getDocument.mockRejectedValue(error);
		await expect(service.getLists('main')).rejects.toBe(error);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test.each(['lists', 'references'])('ピン以外の%s取得の404は欠落扱いで成功させない', async failedQuery => {
		const { api, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const listUri = `${parent}/friends`;
		const error = new ConcrntProtocolError('network', 404);
		api.getDocument.mockRejectedValue(new ConcrntProtocolError('network', 404));
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string };
			if (failedQuery === 'lists' || q.prefix) throw error;
			return [signed(record(listUri, schemas.list, { name: '友達' }))];
		});
		await expect(service.getLists('main')).rejects.toBe(error);
		expect(api.commit).not.toHaveBeenCalled();
	});

	// 旗鯖fork: 2 段目の「ホーム」は自分のホームの TL だけを見るタブ（設計書 6.2）。先頭のピンのリストは混ぜない。
	test('ホームはピンがあっても自分のhomeだけを読み、取得失敗を区別する', async () => {
		const { api, docs, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const listUri = `${parent}/friends`;
		const source = concrntTimelineUri(other, 'work', 'home');
		docs.set(parent, record(parent, 'pinned', [{ uri: listUri, defaultPostHome: true }]));
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string };
			return q.parent === parent ? [signed(record(listUri, schemas.list, { name: '友達' }))]
				: q.prefix === `${listUri}/` ? [signed(record(`${listUri}/ref`, schemas.reference, { href: source }))] : [];
		});
		api.getTimelineRanged.mockResolvedValue([{ href: original, timestamp: date }, { href: `${original}-missing`, timestamp: date }]);
		const page = await service.getTimeline('main');
		expect(api.getTimelineRanged.mock.calls[0]?.[0]).toEqual([concrntTimelineUri(self, 'main', 'home')]);
		expect(page.timelines).toEqual([concrntTimelineUri(self, 'main', 'home')]);
		expect(page.items.map(item => item.uri)).toEqual([original]);
		expect(page.unavailable).toBe(1);
		expect(api.commit).not.toHaveBeenCalled();
	});

	// 旗鯖fork: 探すから開いたコミュニティの TL（設計書 6.10）。リストを読まず、そのコミュニティの TL だけ。
	test('コミュニティの TL はその TL だけを読み、リストも自分のホームも混ぜない。URI でないものは聞かずに投げる', async () => {
		const { api, service } = setup();
		const community = 'cckv://stars.example/concrnt.world/communities/stars';
		api.getTimelineRanged.mockResolvedValue([{ href: original, timestamp: date }]);
		const page = await service.getCommunityTimeline(community);
		expect(api.getTimelineRanged.mock.calls[0]?.[0]).toEqual([community]);
		expect(page.timelines).toEqual([community]);
		expect(page.items.map(item => item.uri)).toEqual([original]);
		expect(api.queryAll).not.toHaveBeenCalled();
		await expect(service.getCommunityTimeline('https://evil.example/x')).rejects.toThrow();
		expect(api.getTimelineRanged).toHaveBeenCalledTimes(1);
	});

	test('TL の情報はコミュニティの説明とバナーも返す（バナーは https だけ）', async () => {
		const { docs, service } = setup();
		const community = 'cckv://stars.example/concrnt.world/communities/stars';
		docs.set(community, record(community, schemas.communityTimeline, { name: '夜空と星', description: '星景の写真', banner: 'https://cdn.example/stars.png', icon: 'https://cdn.example/icon.png' }, other));
		await expect(service.getTimelineInfo(community)).resolves.toMatchObject({ name: '夜空と星', description: '星景の写真', banner: 'https://cdn.example/stars.png', iconUrl: 'https://cdn.example/icon.png' });
		const insecure = 'cckv://stars.example/concrnt.world/communities/insecure';
		docs.set(insecure, record(insecure, schemas.communityTimeline, { name: 'x', banner: 'http://cdn.example/stars.png' }, other));
		expect((await service.getTimelineInfo(insecure)).banner).toBeUndefined();
	});

	test('新着の取りに行きは TL の先頭の URI だけを読み、投稿の中身は取らない', async () => {
		const { api, service } = setup();
		const source = concrntTimelineUri(other, 'work', 'home');
		api.getTimelineRanged.mockResolvedValue([{ href: `${original}-new`, timestamp: date }, { href: original, timestamp: date }, { href: original, timestamp: date }]);
		await expect(service.getRecentTimelineUris([source])).resolves.toEqual([`${original}-new`, original]);
		expect(api.getTimelineRanged).toHaveBeenCalledWith([source], { limit: 40 }, home);
		expect(api.getDocument).not.toHaveBeenCalled();
		await expect(service.getRecentTimelineUris([])).resolves.toEqual([]);
		expect(api.getTimelineRanged).toHaveBeenCalledTimes(1);
	});

		test('未知schemaをMarkdownへ変換せず、mediaのaltとflagを保持する', () => {
		const unknown = normalizeConcrntMessage(original, record(original, 'https://unknown.example/schema', { body: 'html<script>' }, other));
		expect(unknown.kind).toBe('unsupported');
		expect(unknown.body).toBe('');
		const media = normalizeConcrntMessage(original, record(original, schemas.media, { body: '画像', medias: [{ mediaURL: 'https://cdn.example/a.png', mediaType: 'image/png', altText: '説明', flag: 'sensitive' }] }, other));
		expect(media.media[0]).toMatchObject({ alt: '説明', flag: 'sensitive' });
		expect(media.visibility).toBe('unknown');
	});

	test('MFMの投稿は本文・flag・絵文字を読む。flagが空・字でないときは無い扱い', () => {
		const mfm = normalizeConcrntMessage(original, record(original, schemas.mfm, { body: '$[tada やあ]', flag: 'ネタバレ', emojis: { hata: { imageURL: 'https://e.example/h.png' } } }, other));
		expect(mfm).toMatchObject({ kind: 'mfm', body: '$[tada やあ]', flag: 'ネタバレ' });
		expect(mfm.emojis.hata.imageURL).toBe('https://e.example/h.png');
		for (const flag of ['', '  ', 1, null, {}]) {
			expect(normalizeConcrntMessage(original, record(original, schemas.mfm, { body: 'a', flag }, other)).flag).toBeUndefined();
		}
	});

	test('APの投稿は外のnote URLを持ち、httpsでなければ未対応', () => {
		const ap = normalizeConcrntMessage(original, record(original, schemas.apNote, { noteURL: 'https://m.example/notes/1', actorURL: 'https://m.example/users/a' }, other));
		expect(ap).toMatchObject({ kind: 'ap', body: '', external: { origin: 'ap', noteUrl: 'https://m.example/notes/1', actorUrl: 'https://m.example/users/a' } });
		const noActor = normalizeConcrntMessage(original, record(original, schemas.apNote, { noteURL: 'https://m.example/notes/1', actorURL: 'http://m.example/users/a' }, other));
		expect(noActor.external).toEqual({ origin: 'ap', noteUrl: 'https://m.example/notes/1', actorUrl: undefined });
		for (const noteURL of ['http://m.example/notes/1', 'javascript:alert(1)', undefined]) {
			const bad = normalizeConcrntMessage(original, record(original, schemas.apNote, { noteURL }, other));
			expect(bad.kind).toBe('unsupported');
			expect(bad.external).toBeUndefined();
		}
	});

	test('Blueskyの投稿はdidとat URIを持ち、欠けていれば未対応', () => {
		const bsky = normalizeConcrntMessage(original, record(original, schemas.atprotoRecord, { did: 'did:plc:x', atUri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'c' }, other));
		expect(bsky).toMatchObject({ kind: 'atproto', external: { origin: 'bluesky', did: 'did:plc:x', atUri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'c' } });
		expect(normalizeConcrntMessage(original, record(original, schemas.atprotoRecord, { did: 'did:plc:x' }, other)).kind).toBe('unsupported');
	});

	test('通知は選択サブprofileをqueryし、配送referenceを解決する', async () => {
		const { api, docs, service } = setup();
		const uri = `ccfs://${self}/concrnt/notification`;
		docs.set(uri, { kind: 'association', author: other, schema: schemas.rerouteAssociation, associate: original, value: { targetURI: `${original}-quote`, profileURI: concrntProfileUri(other, 'work') }, createdAt: date });
		api.query.mockResolvedValue({ items: [signed(record(`${concrntTimelineUri(self, 'work', 'notify')}/ref`, schemas.reference, { href: uri }))], next: 'cursor', prev: null });
		const page = await service.getNotifications('work');
		expect(api.query.mock.calls[0]?.[0]).toMatchObject({ prefix: `${concrntTimelineUri(self, 'work', 'notify')}/` });
		expect(page.items[0]).toMatchObject({ type: 'reroute', targetUri: original, messageUri: `${original}-quote`, authorProfile: 'work' });
		expect(page.next).toBe('cursor');
		expect(api.commit).not.toHaveBeenCalled();
	});
});

describe('コンカレントの公開確認と引用送信', () => {
	test('引用コメントと元リンクをMarkdownへ載せ、関連付けの向きと通知先を保持する', async () => {
		const events: string[] = [];
		const { api, anonymous, service } = setup({ onOperation: async operation => { events.push(`save:${operation.steps.map(step => step.state).join(',')}`); } });
		api.commit.mockImplementation(async (document, domain) => {
			events.push(`commit:${domain}`);
			expect(events.at(-2)).toContain('submitting');
			return signed(document);
		});
		const result = await service.publish({ profile: 'work', body: '引用コメント', quoteOf: original, visibility: 'public' });
		expect(result.status).toBe('complete');
		expect(api.commit).toHaveBeenCalledTimes(2);
		const q = api.commit.mock.calls[0]![0];
		const a = api.commit.mock.calls[1]![0];
		expect(q.schema).toBe(schemas.markdown);
		expect(q.key).toContain(`${concrntProfileUri(self, 'work')}/posts/`);
		expect(q.value).toEqual({ body: `引用コメント\n\nhttps://concrnt.world/post/${encodeURIComponent(original)}` });
		expect(a).toMatchObject({ kind: 'association', schema: schemas.rerouteAssociation, associate: original, value: { targetURI: q.key, profileURI: concrntProfileUri(self, 'work') }, distributes: [concrntTimelineUri(self, 'work', 'activity'), concrntTimelineUri(other, 'work', 'notify')] });
		expect(a.key).toBeUndefined();
		expect(api.commit.mock.calls[1]![1]).toBe('source.example');
		expect(anonymous.getDocument.mock.calls.some(([uri]) => uri === original)).toBe(true);
	});

	test('匿名で元投稿を読めない場合は返信も引用も送信しない', async () => {
		const { api, anonymous, service } = setup();
		anonymous.getDocument.mockImplementation(async uri => {
			if (uri === original) throw new Error('denied');
			return record(uri, schemas.profile, {});
		});
		await expect(service.publish({ profile: 'main', body: '返信', replyTo: original, visibility: 'public' })).rejects.toThrow();
		await expect(service.publish({ profile: 'main', body: '引用', quoteOf: original, visibility: 'public' })).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('匿名クライアントの未指定や認証キャッシュ共有は送信を許さない', async () => {
		const { api } = setup();
		const client = api as unknown as Api;
		expect(() => new ConcrntService(client, self, home, { anonymousApi: client })).toThrow('独立');
		await expect(new ConcrntService(client, self, home).publish({ profile: 'main', body: '投稿', visibility: 'public' })).rejects.toThrow('匿名');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('匿名で読めても未知policyやread用defaultがあれば公開として送らない', async () => {
		const { api, docs, service } = setup();
		const uri = concrntProfileUri(self, 'main');
		for (const entry of [
			{ url: 'https://custom.example/dynamic.json' },
			{ url: 'https://policy.concrnt.world/t/write-public.json', defaults: { 'record:read': 'no' } },
			{ url: 'https://policy.concrnt.world/t/inline-read-write.json', params: { isReadPublic: false } },
		]) {
			docs.set(uri, { ...record(uri, schemas.profile, {}), policy: { entries: [entry] } });
			await expect(service.publish({ profile: 'main', body: '投稿', visibility: 'public' })).rejects.toThrow('公開範囲');
		}
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('既知の書込みだけを制御するpolicyは匿名確認と併用できる', async () => {
		const { api, docs, service } = setup();
		const uri = concrntTimelineUri(self, 'main', 'home');
		docs.set(uri, { ...record(uri, 'timeline', {}), policy: { entries: [{ url: 'https://policy.concrnt.world/t/write-public.json' }] } });
		expect((await service.publish({ profile: 'main', body: '投稿', visibility: 'public' })).status).toBe('complete');
		expect(api.commit).toHaveBeenCalledTimes(1);
	});

	test('引用元のプロフィールや投稿先に未知policyがあれば本文が読めても引用を止める', async () => {
		const { api, docs, service } = setup();
		const uri = concrntProfileUri(other, 'work');
		docs.set(uri, { ...record(uri, schemas.profile, {}, other), policy: { entries: [{ url: 'https://custom.example/private-rule' }] } });
		await expect(service.publish({ profile: 'main', body: '引用', quoteOf: original, visibility: 'public' })).rejects.toThrow('公開範囲');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('画像返信はCFMの画像へ変換し、表現できないflagを落とさない', async () => {
		const { api, service } = setup();
		const media = { url: 'https://cdn.example/photo).png', type: 'image/png', alt: '風景' };
		await service.publish({ profile: 'main', body: '返信', replyTo: original, media: [media], visibility: 'public' });
		expect(api.commit.mock.calls[0]![0]).toMatchObject({ schema: schemas.reply, value: { body: '返信\n\n![風景](https://cdn.example/photo%29.png)', targetURI: original } });
		const count = api.commit.mock.calls.length;
		await expect(service.publish({ profile: 'main', body: '返信', replyTo: original, media: [{ ...media, flag: 'sensitive' }], visibility: 'public' })).rejects.toThrow('フラグ');
		expect(api.commit.mock.calls.length).toBe(count);
	});

	test('返信の投稿先は元投稿の集合に固定し、pickerや自身homeを追加しない', async () => {
		const { api, service } = setup();
		await service.publish({ profile: 'main', body: '返信', replyTo: original, postHome: true, destinations: ['cckv://different.example/community'], visibility: 'public' });
		expect(api.commit.mock.calls[0]![0].distributes).toEqual([concrntTimelineUri(other, 'work', 'home')]);
	});

	test('返信元の投稿先が空なら投稿も画像presignも開始しない', async () => {
		const { api, docs, service } = setup();
		docs.set(original, record(original, schemas.markdown, { body: '投稿先不明' }, other));
		await expect(service.publish({ profile: 'main', body: '返信', replyTo: original, visibility: 'public' })).rejects.toThrow('返信元の投稿先');
		await expect(service.prepareImageUpload(new File(['test'], 'test.png', { type: 'image/png' }), { profile: 'main', replyTo: original, visibility: 'public' })).rejects.toThrow('返信元の投稿先');
		expect(api.commit).not.toHaveBeenCalled();
		expect(api.callConcrntApi).not.toHaveBeenCalled();
	});
});

describe('コンカレントの絵文字購読の読取り', () => {
	test('購読referenceのパックを匿名GETし、リストを作成せず画像URLを取得する', async () => {
		const publicFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ emojis: [
			{ shortcode: 'flower', imageURL: 'https://emoji.example/flower.png' },
			{ shortcode: 'unsafe', imageURL: 'javascript:alert(1)' },
		] }), { headers: { 'Content-Type': 'application/json' } }));
		const { api, service } = setup({ publicFetch: publicFetch as typeof fetch });
		api.queryAll.mockResolvedValue([signed(record(`cckv://${self}/concrnt.world/emojipacks/one`, schemas.reference, { href: 'https://packs.example/flowers.json' }))]);
		expect(await service.getEmojis('work')).toEqual([{ shortcode: 'flower', imageUrl: 'https://emoji.example/flower.png' }]);
		// Package hosts (GitHub raw/gist) redirect; world-app follows them, and the landing URL is re-checked.
		expect(publicFetch.mock.calls[0]).toEqual(['https://packs.example/flowers.json', expect.objectContaining({ credentials: 'omit', redirect: 'follow', referrerPolicy: 'no-referrer' })]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('購読パックはパックごとに名前とアイコンを保ち、安全でない転送先のパックは捨てる', async () => {
		const publicFetch = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			const response = new Response(JSON.stringify(url.includes('cats')
				? { name: 'ねこ', iconURL: 'https://emoji.example/cat-icon.png', emojis: [{ shortcode: 'cat', imageURL: 'https://emoji.example/cat.png' }] }
				: { name: '転送', emojis: [{ shortcode: 'x', imageURL: 'https://emoji.example/x.png' }] }));
			if (!url.includes('cats')) Object.defineProperty(response, 'url', { value: 'http://files.internal/pack.json' });
			return response;
		});
		const { api, service } = setup({ publicFetch: publicFetch as typeof fetch });
		api.queryAll.mockResolvedValue([
			signed(record(`cckv://${self}/concrnt.world/emojipacks/cats`, schemas.reference, { href: 'https://packs.example/cats.json' })),
			signed(record(`cckv://${self}/concrnt.world/emojipacks/moved`, schemas.reference, { href: 'https://packs.example/moved.json' })),
		]);
		expect(await service.getEmojiPackages()).toEqual([{ url: 'https://packs.example/cats.json', name: 'ねこ', iconUrl: 'https://emoji.example/cat-icon.png', emojis: [{ shortcode: 'cat', imageUrl: 'https://emoji.example/cat.png' }] }]);
	});

	test('購読未作成なら公式既定パックを読むだけで保存を増やさない', async () => {
		const publicFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{"emojis":[]}'));
		const { api, service } = setup({ publicFetch: publicFetch as typeof fetch });
		expect(await service.getEmojis('main')).toEqual([]);
		expect(String(publicFetch.mock.calls[0]?.[0])).toContain('gist.githubusercontent.com/totegamma/');
		expect(api.commit).not.toHaveBeenCalled();
	});
});

describe('コンカレントの送信結果の照合', () => {
	test('別タブの古いprepared履歴は、送信中・確定後・削除後のいずれも再commitしない', async () => {
		const values = new Map<string, unknown>();
		const storage = new ConcrntStorage({
			get: async <T>(key: string) => structuredClone(values.get(key)) as T | undefined,
			set: async (key, value) => { values.set(key, structuredClone(value)); },
			delete: async key => { values.delete(key); },
			keys: async () => [...values.keys()],
			clear: async () => { values.clear(); },
		});
		const owner = 'hataskey.example/fixture';
		let stale: ConcrntOperation | undefined;
		const onOperation: NonNullable<ConcrntServiceOptions['onOperation']> = async (operation, options) => {
			if (options?.create) stale = structuredClone(operation);
			await storage.saveOperation(owner, operation, options);
		};
		const first = setup({ onOperation });
		let finish!: (value: SignedDocument) => void;
		first.api.commit.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
		const pending = first.service.publish({ profile: 'main', body: '一度だけ送信する', visibility: 'public' });
		await vi.waitFor(() => expect(first.api.commit).toHaveBeenCalledOnce());
		const second = setup({ onOperation });
		const retry = async () => {
			expect(stale).toBeDefined();
			const result = await second.service.retryOperation(structuredClone(stale!));
			expect(result.status).toBe('failed');
			expect(second.api.commit).not.toHaveBeenCalled();
		};
		await retry();
		expect((await storage.loadOperations(owner, self))[0]!.steps[0]!.state).toBe('submitting');
		finish(signed(first.api.commit.mock.calls[0]![0]));
		expect((await pending).status).toBe('complete');
		await retry();
		expect((await storage.loadOperations(owner, self))[0]!.status).toBe('complete');
		await storage.removeOwner(owner);
		await retry();
		expect(await storage.loadOperations(owner, self)).toEqual([]);
	});

	test('投稿本体の応答が失われたら再送せず、同じ文書の受理確認後に関連付けだけを送る', async () => {
		const { api, service } = setup();
		let accepted: Document<unknown> | undefined;
		api.commit.mockImplementationOnce(async document => { accepted = document; throw new Error('response lost'); });
		const first = await service.publish({ profile: 'main', body: '引用', quoteOf: original, visibility: 'public' });
		expect(first.status).toBe('unknown');
		expect(first.operation.steps.map(step => step.state)).toEqual(['unknown', 'prepared']);
		await expect(service.retryOperation(first.operation)).rejects.toThrow('結果が不明');
		expect(api.commit).toHaveBeenCalledTimes(1);
		api.getResource.mockResolvedValue(signed(accepted!));
		const checked = await service.resolveOperation(first.operation);
		expect(checked.status).toBe('partial');
		const completed = await service.retryOperation(first.operation);
		expect(completed.status).toBe('complete');
		expect(api.commit).toHaveBeenCalledTimes(2);
		expect(api.commit.mock.calls[1]![0].kind).toBe('association');
	});

	test('存在しないという応答や別のpayloadでは不明を解除しない', async () => {
		const { api, service } = setup();
		api.commit.mockRejectedValue(new Error('offline'));
		const result = await service.publish({ profile: 'main', body: '投稿', visibility: 'public' });
		api.getResource.mockRejectedValueOnce(new Error('404'));
		expect((await service.resolveOperation(result.operation)).status).toBe('unknown');
		const different = JSON.parse(result.operation.steps[0]!.document) as Document<unknown>;
		different.value = { body: '別の投稿' };
		api.getResource.mockResolvedValue(signed(different));
		expect((await service.resolveOperation(result.operation)).status).toBe('unknown');
		await expect(service.retryOperation(result.operation)).rejects.toThrow();
		expect(api.commit).toHaveBeenCalledTimes(1);
	});

	test('通知associationだけ不明な場合は同一associationを探し、投稿本体を再送しない', async () => {
		const { api, service } = setup();
		api.commit.mockImplementationOnce(async doc => signed(doc)).mockRejectedValueOnce(new Error('lost'));
		const result = await service.publish({ profile: 'main', body: '引用', quoteOf: original, visibility: 'public' });
		expect(result.status).toBe('partial');
		const association = JSON.parse(result.operation.steps[1]!.document) as Document<unknown>;
		api.getAssociationsAll.mockResolvedValue([signed(association)]);
		expect((await service.resolveOperation(result.operation)).status).toBe('complete');
		expect(api.commit).toHaveBeenCalledTimes(2);
		expect(api.getResource).not.toHaveBeenCalled();
	});

	test('journalが保存できなければ送信せず、プロフィール変更時の中断で次phaseを止める', async () => {
		const refused = setup({ onOperation: async () => { throw new Error('disk full'); } });
		expect((await refused.service.publish({ profile: 'main', body: '投稿', visibility: 'public' })).status).toBe('failed');
		expect(refused.api.commit).not.toHaveBeenCalled();
		const controller = new AbortController();
		const active = setup({ signal: controller.signal, onOperation: async operation => {
			if (operation.steps[0]?.state === 'confirmed') controller.abort();
		} });
		const result = await active.service.publish({ profile: 'main', body: '引用', quoteOf: original, visibility: 'public' });
		expect(result.status).toBe('partial');
		expect(result.operation.steps.map(step => step.state)).toEqual(['confirmed', 'prepared']);
		expect(active.api.commit).toHaveBeenCalledTimes(1);
	});

	test('別アカウントのjournalを再実行しない', async () => {
		const { api, service } = setup();
		const forged: ConcrntOperation = { version: 1, id: 'other', ccid: other, domain: home, profile: 'main', createdAt: date.toISOString(), type: 'post', status: 'prepared', steps: [{ id: 'record', domain: home, document: JSON.stringify(record(original, schemas.markdown, { body: '別人' }, other)), state: 'prepared' }] };
		await expect(service.retryOperation(forged)).rejects.toThrow('アカウント');
		expect(api.commit).not.toHaveBeenCalled();
	});
});

describe('コンカレントの画像送信', () => {
	function file() {
		const image = new File(['test'], 'sample.png', { type: 'image/png' });
		Object.defineProperty(image, 'arrayBuffer', { value: async () => new TextEncoder().encode('test').buffer });
		return image;
	}

	test('presignとPUTを分離し、外部storageへ認証情報を付けない', async () => {
		const upload = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({ ok: true }) as Response);
		const { api, service } = setup({ uploadFetch: upload as typeof fetch });
		const image = file();
		const options = { profile: 'main', visibility: 'public' as const };
		const ticket = await service.prepareImageUpload(image, options);
		expect(upload).not.toHaveBeenCalled();
		expect(api.callConcrntApi.mock.calls[0]?.[1]).toBe('net.concrnt.storage.presign');
		const media = await service.uploadPreparedImage(image, ticket, options);
		expect(media).toMatchObject({ url: 'https://storage.example/image.png', type: 'image/png' });
		expect(upload.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', credentials: 'omit', redirect: 'error', cache: 'no-store', headers: { 'Content-Type': 'image/png' } });
		await expect(service.uploadPreparedImage(image, ticket, options)).rejects.toThrow('準備');
		expect(upload).toHaveBeenCalledTimes(1);
	});

	test('公開確認に失敗した画像や書き換えられた送信先をアップロードしない', async () => {
		const upload = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({ ok: true }) as Response);
		const { api, anonymous, service } = setup({ uploadFetch: upload as typeof fetch });
		const image = file();
		const options = { profile: 'main', visibility: 'public' as const };
		const ticket = await service.prepareImageUpload(image, options);
		ticket.uploadUrl = 'https://different.example/upload';
		await expect(service.uploadPreparedImage(image, ticket, options)).rejects.toThrow('準備');
		anonymous.getDocument.mockRejectedValue(new Error('private'));
		await expect(service.uploadImage(image, options)).rejects.toThrow();
		expect(upload).not.toHaveBeenCalled();
		expect(api.callConcrntApi).toHaveBeenCalledTimes(1);
	});
});

describe('CTL表示のための読み取り', () => {
	function reaction(author: string, imageUrl: string, shortcode: string): SignedDocument {
		return signed({ kind: 'association', schema: schemas.reaction, author, associate: original, value: { imageUrl, shortcode }, createdAt: date } as Document<unknown>, `ccfs://${author}/reaction`);
	}

	test('投稿者名が無いときにCCIDを名前として返さない', () => {
		const message = normalizeConcrntMessage(original, record(original, schemas.markdown, { body: '本文' }, other));
		expect(message.authorName).toBe('');
		expect(message.author).toBe(other);
	});

	test('リアクションした人を絵文字ごとに取得し、名前とアイコンを解決する', async () => {
		const { api, service } = setup();
		api.getAssociations.mockResolvedValue({ items: [reaction(other, 'https://cdn.example/like.png', 'like'), reaction(other, 'https://cdn.example/like.png', 'like'), reaction(self, 'https://cdn.example/other.png', 'nope')], next: null, prev: null });
		const result = await service.getReactionUsers(original, 'https://cdn.example/like.png', 10);
		// The reaction list and its reactors are read through the server that holds the post.
		expect(api.getAssociations).toHaveBeenCalledWith(original, { schema: schemas.reaction, variant: 'https://cdn.example/like.png', limit: 10 }, 'source.example');
		// Like world-app, users are resolved without a hint first.
		expect(api.getDocument).toHaveBeenCalledWith(concrntProfileUri(other, 'main'), undefined, expect.anything());
		expect(result.shortcode).toBe('like');
		expect(result.users).toEqual([{ ccid: other, profile: 'main', name: `${other}/main`, avatarUrl: undefined }]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('件数だけ分かるリアクションへ乗るときは、既存の名前を引き継いで送る', async () => {
		const { api, service } = setup();
		api.getAssociations.mockResolvedValue({ items: [reaction(other, 'https://cdn.example/like.png', 'like')], next: null, prev: null });
		const result = await service.addReaction(original, { imageUrl: 'https://cdn.example/like.png', shortcode: '' }, 'main');
		expect(result.status).toBe('complete');
		const sent = api.commit.mock.calls[0]?.[0] as Document<{ shortcode: string; imageUrl: string }>;
		expect(sent.value).toMatchObject({ shortcode: 'like', imageUrl: 'https://cdn.example/like.png' });
	});

	test('名前を確認できないリアクションは送らない', async () => {
		const { service, api } = setup();
		await expect(service.addReaction(original, { imageUrl: 'https://cdn.example/like.png', shortcode: '' }, 'main')).rejects.toThrow('リアクションの画像と名前');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('通知には関連投稿の本文の抜粋を付け、画像記法は含めない', async () => {
		const { api, docs, service } = setup();
		const uri = `ccfs://${self}/concrnt/reaction-notification`;
		docs.set(uri, { kind: 'association', author: other, schema: schemas.reaction, associate: original, value: { imageUrl: 'https://cdn.example/like.png', shortcode: 'like' }, createdAt: date });
		docs.set(original, { ...record(original, schemas.markdown, { body: 'わたしの投稿\n![図](https://cdn.example/a.png)' }, other) });
		api.query.mockResolvedValue({ items: [signed(record(`${concrntTimelineUri(self, 'main', 'notify')}/ref`, schemas.reference, { href: uri }))], next: null, prev: null });
		const page = await service.getNotifications('main');
		expect(page.items[0]).toMatchObject({ type: 'reaction', preview: 'わたしの投稿', emoji: { shortcode: 'like' } });
	});

	// 一覧（ConcrntNotificationList）もトースト（ConcrntNotificationToast）も、この preview をそのまま出す。
	test('CW 付きの MFM の返信・メンションの通知は、本文の代わりに CW の字を出す', async () => {
		const { api, docs, service } = setup();
		const replyPost = `${concrntProfileUri(other, 'work')}/posts/reply`;
		docs.set(replyPost, record(replyPost, schemas.mfm, { body: '畳んである本文はここ', flag: 'ネタバレ注意' }, other));
		for (const [schema, name] of [[schemas.replyAssociation, 'reply'], [schemas.mention, 'mention']] as const) {
			const uri = `ccfs://${self}/concrnt/${name}-notification`;
			docs.set(uri, { kind: 'association', author: other, schema, associate: original, value: { targetURI: replyPost }, createdAt: date });
			api.query.mockResolvedValue({ items: [signed(record(`${concrntTimelineUri(self, 'main', 'notify')}/ref`, schemas.reference, { href: uri }))], next: null, prev: null });
			const page = await service.getNotifications('main');
			expect(page.items[0], name).toMatchObject({ type: name, preview: 'ネタバレ注意' });
			expect(JSON.stringify(page.items[0]), name).not.toContain('畳んである本文');
		}
	});

	test('"sensitive" の印の MFM の通知は、本文の代わりに「センシティブ」と出す', async () => {
		const { api, docs, service } = setup();
		const replyPost = `${concrntProfileUri(other, 'work')}/posts/reply`;
		docs.set(replyPost, record(replyPost, schemas.mfm, { body: '見せない本文', flag: 'sensitive' }, other));
		const uri = `ccfs://${self}/concrnt/reply-notification`;
		docs.set(uri, { kind: 'association', author: other, schema: schemas.replyAssociation, associate: original, value: { targetURI: replyPost }, createdAt: date });
		api.query.mockResolvedValue({ items: [signed(record(`${concrntTimelineUri(self, 'main', 'notify')}/ref`, schemas.reference, { href: uri }))], next: null, prev: null });
		const page = await service.getNotifications('main');
		expect(page.items[0]).toMatchObject({ type: 'reply', preview: 'センシティブ' });
		expect(JSON.stringify(page.items[0])).not.toContain('見せない本文');
	});

	test('他ユーザーのプロフィールは不正な識別子を拒み、バナーを公開URLだけ返す', async () => {
		const { docs, service } = setup();
		const uri = concrntProfileUri(other, 'main');
		docs.set(uri, record(uri, schemas.profile, { username: '相手', banner: 'https://cdn.example/banner.png', avatar: 'http://insecure.example/a.png' }, other));
		await expect(service.getUserProfile(other)).resolves.toMatchObject({ ccid: other, name: '相手', bannerUrl: 'https://cdn.example/banner.png', avatarUrl: undefined });
		await expect(service.getUserProfile('../x')).rejects.toThrow();
	});
});

describe('world-app と同じ宛先の選び方（inherit）', () => {
	test('鍵プロフィールや非公開のタイムラインへも、匿名確認なしで選んだ宛先だけへ送る', async () => {
		const { anonymous, api, service } = setup();
		const community = 'cckv://ccs1community/concrnt.world/communities/secret';
		const result = await service.publish({ profile: 'work', body: '鍵の投稿', postHome: true, destinations: [community], visibility: 'inherit' });
		expect(result.status).toBe('complete');
		const sent = api.commit.mock.calls[0]?.[0] as Document<unknown>;
		expect(sent.distributes).toEqual([concrntTimelineUri(self, 'work', 'home'), community]);
		expect(result.operation.visibility).toBe('inherit');
		expect(anonymous.getDocument).not.toHaveBeenCalled();
	});

	test('返信も元投稿の宛先に固定せず、選んだ宛先へ送る', async () => {
		const { api, service } = setup();
		const result = await service.publish({ profile: 'main', body: '返信', postHome: true, destinations: [], replyTo: original, visibility: 'inherit' });
		expect(result.status).toBe('complete');
		const [record, association] = api.commit.mock.calls.map(call => call[0] as Document<unknown>);
		expect(record.distributes).toEqual([concrntTimelineUri(self, 'main', 'home')]);
		expect(association.associate).toBe(original);
	});

	test('宛先が一つもなければ送らない', async () => {
		const { api, service } = setup();
		await expect(service.publish({ profile: 'main', body: '宛先なし', postHome: false, destinations: [], visibility: 'inherit' })).rejects.toThrow('投稿先を選択してください');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('一時的な通信失敗は読み取りだけ1回やり直す', async () => {
		const { anonymous, api, service } = setup();
		const transientError = Object.assign(new Error('busy'), { code: 'network', status: 503 });
		api.getDocument.mockRejectedValueOnce(transientError);
		await expect(service.getMessage(original)).resolves.toMatchObject({ uri: original });
		// A refusal is not retried with the same token; a public post is read again without credentials instead.
		const forbidden = Object.assign(new Error('forbidden'), { code: 'auth', status: 403 });
		api.getDocument.mockRejectedValueOnce(forbidden);
		const before = api.getDocument.mock.calls.length;
		await expect(service.getMessage(original)).resolves.toMatchObject({ uri: original });
		expect(api.getDocument.mock.calls.slice(before).filter(call => call[0] === original)).toHaveLength(1);
		expect(anonymous.getDocument).toHaveBeenCalledWith(original, undefined, expect.objectContaining({ auth: 'no-auth' }));
	});

	test('同じ投稿者のプロフィールは接続中しばらく使い回す', async () => {
		const { api, service } = setup();
		await service.getMessage(original);
		await service.getMessage(original);
		const profileReads = api.getDocument.mock.calls.filter(call => call[0] === concrntProfileUri(other, 'work'));
		expect(profileReads).toHaveLength(1);
	});
});

describe('投稿先の候補', () => {
	test('リストの中のフォロー中ユーザーのホームは読むが、投稿先の候補はコミュニティとAP受信箱だけにする', async () => {
		const { api, service } = setup();
		const parent = `${concrntProfileUri(self, 'main')}/lists`;
		const listUri = `${parent}/mixed`;
		const followed = concrntTimelineUri(other, 'main', 'home');
		const community = 'cckv://ccs1community/concrnt.world/communities/flowers';
		const inbox = 'cckv://ccs1community/concrnt.world/ap/inbox';
		const legacy = 'cckv://ccs1community/concrnt.world/communities/legacy';
		api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string; prefix?: string };
			return q.parent === parent ? [signed(record(listUri, schemas.list, { name: '混在' }))]
				: q.prefix === `${listUri}/` ? [
					signed(record(`${listUri}/a`, schemas.reference, { href: followed, schema: 'https://schema.concrnt.world/t/user.json' })),
					signed(record(`${listUri}/b`, schemas.reference, { href: community, schema: 'https://schema.concrnt.world/t/community.json' })),
					signed(record(`${listUri}/c`, schemas.reference, { href: inbox, schema: 'https://schema.concrnt.world/ap/inbox.json' })),
					signed(record(`${listUri}/d`, schemas.reference, { href: legacy })),
				] : [];
		});
		const [list] = await service.getLists('main');
		expect(list.timelines).toEqual([followed, community, inbox, legacy]);
		expect(list.communities).toEqual([community, inbox]);
	});
});

describe('他サーバーに断られた公開データの読み直し', () => {
	test('リアクションした人のプロフィールが認証付きで拒否されたら、認証なしで読み直して名前を出す', async () => {
		const { anonymous, api, service } = setup();
		const reactor = 'con1reactor';
		const profileUri = concrntProfileUri(reactor, 'main');
		const forbidden = Object.assign(new Error('forbidden'), { code: 'auth', status: 401 });
		api.getDocument.mockImplementation(async (uri: string) => {
			if (uri === profileUri) throw forbidden;
			throw new Error('missing');
		});
		anonymous.getDocument.mockImplementation(async (uri: string) => {
			if (uri === profileUri) return record(profileUri, schemas.profile, { username: 'リアクションした人', avatar: 'https://cdn.example/r.png' }, reactor);
			throw new Error('missing');
		});
		api.getAssociations.mockResolvedValue({ items: [signed({ kind: 'association', schema: schemas.reaction, author: reactor, associate: original, value: { imageUrl: 'https://cdn.example/like.png', shortcode: 'like' }, createdAt: date } as Document<unknown>)], next: null, prev: null });
		const result = await service.getReactionUsers(original, 'https://cdn.example/like.png');
		expect(result.users).toEqual([{ ccid: reactor, profile: 'main', name: 'リアクションした人', avatarUrl: 'https://cdn.example/r.png' }]);
		expect(anonymous.getDocument).toHaveBeenCalledWith(profileUri, undefined, expect.objectContaining({ auth: 'no-auth' }));
	});

	test('リアクションのprofileOverrideは本家と同じくプロフィールより優先する', async () => {
		const { api, service } = setup();
		api.getAssociations.mockResolvedValue({ items: [signed({ kind: 'association', schema: schemas.reaction, author: other, associate: original, value: { imageUrl: 'https://cdn.example/like.png', shortcode: 'like', profileOverride: { username: '代理の名前' } }, createdAt: date } as Document<unknown>)], next: null, prev: null });
		const result = await service.getReactionUsers(original, 'https://cdn.example/like.png');
		expect(result.users[0]?.name).toBe('代理の名前');
	});
});

describe('ピン留めしたリスト', () => {
	const pinsUri = `${concrntProfileUri(self, 'main')}/lists`;
	const listA = `${pinsUri}/a`;
	const listB = `${pinsUri}/b`;

	test('文書が無ければ空、知らない欄がある項目も読める', async () => {
		const { api, docs, service } = setup();
		docs.delete(pinsUri);
		api.getDocument.mockImplementationOnce(async () => { throw Object.assign(new Error('nf'), { code: 'network', status: 404 }); });
		await expect(service.getPinnedLists('main')).resolves.toEqual([]);
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: true, defaultPostTimelines: ['x'], foo: 1 }]));
		const pins = await service.getPinnedLists('main');
		expect(pins).toEqual([{ uri: listA, defaultPostHome: true, defaultPostTimelines: ['x'], foo: 1 }]);
		expect(api.getDocument).toHaveBeenLastCalledWith(pinsUri, home, { cache: 'no-cache' });
	});

	test('足しても既存の項目の欄は残り、末尾に付く', async () => {
		const { api, docs, service } = setup();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: false, defaultPostTimelines: [], defaultProfile: 'work', foo: 1 }]));
		const result = await service.savePinnedLists('main', current => [...current, { uri: listB, defaultPostHome: true, defaultPostTimelines: [] }]);
		expect(result.status).toBe('complete');
		expect(result.operation.type).toBe('pinned-lists');
		const written = api.commit.mock.calls[0][0] as unknown as { kind: string; key: string; schema: string; author: string; value: unknown };
		expect(written).toMatchObject({ kind: 'record', key: pinsUri, schema: schemas.pinnedLists, author: self });
		expect(written.value).toEqual([
			{ uri: listA, defaultPostHome: false, defaultPostTimelines: [], defaultProfile: 'work', foo: 1 },
			{ uri: listB, defaultPostHome: true, defaultPostTimelines: [] },
		]);
		expect(api.commit.mock.calls[0][1]).toBe(home);
	});

	test('並べ替えは順だけが変わる', async () => {
		const { api, docs, service } = setup();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: false, defaultPostTimelines: [], foo: 1 }, { uri: listB, defaultPostHome: true, defaultPostTimelines: ['t'] }]));
		await service.savePinnedLists('main', current => [...current].reverse());
		const written = api.commit.mock.calls[0][0] as unknown as { value: unknown };
		expect(written.value).toEqual([{ uri: listB, defaultPostHome: true, defaultPostTimelines: ['t'] }, { uri: listA, defaultPostHome: false, defaultPostTimelines: [], foo: 1 }]);
	});

	test('書く直前に読み直し、ほかで変わった中身に change を当てる', async () => {
		const { api, docs, service } = setup();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: false, defaultPostTimelines: [] }]));
		await service.getPinnedLists('main');
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: false, defaultPostTimelines: [] }, { uri: 'cckv://other/added', defaultPostHome: false, defaultPostTimelines: [] }]));
		const seen = vi.fn((current: ConcrntPinnedList[]) => current);
		await service.savePinnedLists('main', seen);
		expect(seen.mock.calls[0][0].map(pin => pin.uri)).toEqual([listA, 'cckv://other/added']);
	});

	test('書き込みは送った記録（pinned-lists）を通る', async () => {
		const saved: ConcrntOperation[] = [];
		const { service } = setup({ onOperation: async operation => { saved.push(operation); } });
		await service.savePinnedLists('main', current => [...current, { uri: listA, defaultPostHome: false, defaultPostTimelines: [] }]);
		expect(saved.length).toBeGreaterThan(0);
		expect(saved[0]).toMatchObject({ type: 'pinned-lists', profile: 'main', ccid: self });
		expect(saved.at(-1)?.status).toBe('complete');
	});

	test('配列でない中身は上書きせず例外にする（読むときは空）', async () => {
		const { api, docs, service } = setup();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, { items: [] }));
		await expect(service.savePinnedLists('main', current => current)).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
		await expect(service.getPinnedLists('main')).resolves.toEqual([]);
	});

	describe('未送信のピンの再開', () => {
		const pin = (uri: string) => ({ uri, defaultPostHome: false, defaultPostTimelines: [] as string[] });

		/** 書く前に落ちて prepared のまま残った操作を作る。 */
		async function stalled(base: unknown[], next: (current: ConcrntPinnedList[]) => ConcrntPinnedList[]) {
			const env = setup();
			env.docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, base));
			env.api.commit.mockRejectedValueOnce(new Error('offline'));
			await env.service.savePinnedLists('main', next);
			env.api.commit.mockClear();
			const operation = structuredClone(env.store.saved.find(item => item.steps[0].state === 'prepared')!);
			// 保存してあるのは、書く前に落ちた prepared の記録。
			await env.store.seed(operation);
			return { ...env, operation };
		}

		test('いまの文書が記録した base のままなら next を書く', async () => {
			const { api, service, operation } = await stalled([pin(listA)], current => [...current, pin(listB)]);
			const result = await service.retryOperation(operation);
			expect(result.status).toBe('complete');
			expect((api.commit.mock.calls[0][0] as unknown as { value: unknown }).value).toEqual([pin(listA), pin(listB)]);
		});

		test('いまの文書がもう next なら、書かずに完了にする', async () => {
			const { api, docs, service, operation } = await stalled([pin(listA)], current => [...current, pin(listB)]);
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin(listB)]));
			const result = await service.retryOperation(operation);
			expect(result.status).toBe('complete');
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('base の無い古い記録は、いまが next なら書かずに完了にする', async () => {
			const { api, docs, service, operation } = await stalled([pin(listA)], current => [...current, pin(listB)]);
			delete operation.steps[0].base;
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin(listB)]));
			expect((await service.retryOperation(operation)).status).toBe('complete');
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('base の無い古い記録は、いまが別なら書かずに止める（元の base と同じでも書かない）', async () => {
			const { api, service, operation } = await stalled([pin(listA)], current => [...current, pin(listB)]);
			delete operation.steps[0].base;
			const result = await service.retryOperation(operation);
			expect(result.status).toBe('cancelled');
			expect(result.error).toBeTruthy();
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('ほかで変わっていたら、書かずに止める', async () => {
			const { api, docs, service, operation } = await stalled([pin(listA)], current => [...current, pin(listB)]);
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin('cckv://other/added')]));
			const result = await service.retryOperation(operation);
			expect(result.status).toBe('cancelled');
			expect(result.error).toBeTruthy();
			expect(api.commit).not.toHaveBeenCalled();
		});
	});

	test('change のあとが読み直した配列と同じなら書かない', async () => {
		const saved: ConcrntOperation[] = [];
		const { api, docs, service } = setup({ onOperation: async operation => { saved.push(operation); } });
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [{ uri: listA, defaultPostHome: false, defaultPostTimelines: [], foo: 1 }]));
		const result = await service.savePinnedLists('main', current => current);
		expect(result.status).toBe('complete');
		expect(api.commit).not.toHaveBeenCalled();
		expect(saved).toEqual([]);
	});
});

describe('絵文字パックの管理', () => {
	const listUri = `cckv://${self}/concrnt.world/emojipacks`;
	const itemKey = (url: string) => `${listUri}/${CDID.newFromStringX(url).toString()}`;
	const notFound = () => Object.assign(new Error('nf'), { code: 'network', status: 404 });
	const PACK = 'https://packs.example/cats.json';

	/** 文書の置き場を docs だけにした、書くと docs が変わる環境。 */
	function packs(options: ConcrntServiceOptions = {}, initial: { list?: boolean; items?: string[] } = {}) {
		const publicFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ name: 'ねこ', iconURL: 'https://emoji.example/icon.png', emojis: [{ shortcode: 'cat', imageURL: 'https://emoji.example/cat.png' }] })));
		const env = setup({ publicFetch: publicFetch as typeof fetch, ...options });
		const saved = env.store.saved;
		const { api, docs } = env;
		if (initial.list) docs.set(listUri, record(listUri, schemas.list, { name: 'emoji packages' }));
		for (const url of initial.items ?? []) docs.set(itemKey(url), record(itemKey(url), schemas.reference, { href: url, schema: schemas.emojiPackage }));
		api.getDocument.mockImplementation(async (uri: string) => {
			const document = docs.get(uri);
			if (!document) throw notFound();
			return structuredClone(document);
		});
		api.queryAll.mockImplementation(async (query: unknown) => {
			const prefix = (query as { prefix?: string }).prefix ?? '\0';
			return [...docs].filter(([key]) => key.startsWith(prefix)).map(([, document]) => signed(document));
		});
		api.commit.mockImplementation(async (document: Document<unknown>) => {
			if (document.kind === 'delete') docs.delete(document.value as string);
			else if (document.key) docs.set(document.key, structuredClone(document));
			return signed(document);
		});
		return { ...env, saved, publicFetch };
	}

	const commits = (api: ReturnType<typeof setup>['api']) => api.commit.mock.calls.map(call => call[0] as unknown as Document<unknown>);

	test('Twemoji の URL は公式アプリと同じ', () => {
		expect(CONCRNT_TWEMOJI_URL).toBe('https://gist.githubusercontent.com/totegamma/6e1a047f54960f6bb7b946064664d793/raw/twemoji.json');
	});

	test('一覧が無ければ、リストの文書と Twemoji の項目の 2 つを書く', async () => {
		const { api, service, saved } = packs();
		expect(await service.ensureEmojiPackageList()).toEqual([CONCRNT_TWEMOJI_URL]);
		const written = commits(api);
		expect(written).toHaveLength(2);
		expect(written[0]).toMatchObject({ kind: 'record', key: listUri, schema: schemas.list, value: { name: 'emoji packages' }, author: self });
		expect(written[1]).toMatchObject({ kind: 'record', key: itemKey(CONCRNT_TWEMOJI_URL), schema: schemas.reference, value: { href: CONCRNT_TWEMOJI_URL, schema: schemas.emojiPackage }, author: self });
		expect(saved[0]).toMatchObject({ type: 'emoji-packs', ccid: self });
		expect(saved.at(-1)?.status).toBe('complete');
	});

	test('一覧があれば何も書かず、項目の href を返す', async () => {
		const { api, service } = packs({}, { list: true, items: [PACK] });
		expect(await service.ensureEmojiPackageList()).toEqual([PACK]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('一覧があるか分からない（404 でない失敗）ときは作らない', async () => {
		const { api, service } = packs();
		api.getDocument.mockRejectedValue(Object.assign(new Error('down'), { code: 'network', status: 503 }));
		await expect(service.ensureEmojiPackageList()).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('足す：鍵は一覧の下の CDID、value は href と schema', async () => {
		const { api, service } = packs({}, { list: true, items: [CONCRNT_TWEMOJI_URL] });
		const result = await service.addEmojiPackage(PACK);
		expect(result.status).toBe('complete');
		expect(result.operation.type).toBe('emoji-packs');
		const written = commits(api);
		expect(written).toHaveLength(1);
		expect(written[0]).toMatchObject({ kind: 'record', key: itemKey(PACK), schema: schemas.reference, value: { href: PACK, schema: schemas.emojiPackage }, author: self });
		expect(api.commit.mock.calls[0][1]).toBe(home);
	});

	test('足す：一覧がまだ無ければ、ensureEmojiPackageList で先に一覧と Twemoji を作ってから足す（設計書 6.3）', async () => {
		const { api, service } = packs();
		const ensure = vi.spyOn(service, 'ensureEmojiPackageList');
		expect((await service.addEmojiPackage(PACK)).status).toBe('complete');
		expect(ensure).toHaveBeenCalledTimes(1);
		expect(commits(api).map(document => document.key)).toEqual([listUri, itemKey(CONCRNT_TWEMOJI_URL), itemKey(PACK)]);
	});

	test('足す：一覧がまだ無いときに Twemoji を足すと、一覧を作るだけで済む（2 度書かない）', async () => {
		const { api, service } = packs();
		expect((await service.addEmojiPackage(CONCRNT_TWEMOJI_URL)).status).toBe('complete');
		expect(commits(api).map(document => document.key)).toEqual([listUri, itemKey(CONCRNT_TWEMOJI_URL)]);
	});

	test('足す：空の一覧があれば作り直さず、Twemoji も足さない（公式アプリで外したものは戻さない）', async () => {
		const { api, service } = packs({}, { list: true });
		expect((await service.addEmojiPackage(PACK)).status).toBe('complete');
		expect(commits(api).map(document => document.key)).toEqual([itemKey(PACK)]);
	});

	test('足す：すでにある URL は書かずに「もう足してあります」の結果', async () => {
		const { api, service, saved } = packs({}, { list: true, items: [PACK] });
		const result = await service.addEmojiPackage(PACK);
		expect(result.status).toBe('complete');
		expect(result.alreadyAdded).toBe(true);
		expect(api.commit).not.toHaveBeenCalled();
		expect(saved).toEqual([]);
	});

	test('足す・見る：https でない URL は取りに行かず書かない', async () => {
		const { api, service, publicFetch } = packs({}, { list: true });
		for (const url of ['http://packs.example/cats.json', 'javascript:alert(1)', 'https://localhost/x.json', 'ftp://packs.example/x.json']) {
			await expect(service.addEmojiPackage(url)).rejects.toThrow();
			await expect(service.previewEmojiPackage(url)).rejects.toThrow();
		}
		expect(publicFetch).not.toHaveBeenCalled();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('見る：認証なしで取り、名前・アイコン・絵文字を返す（書かない）', async () => {
		const { api, service, publicFetch } = packs({}, { list: true });
		expect(await service.previewEmojiPackage(PACK)).toEqual({ url: PACK, name: 'ねこ', iconUrl: 'https://emoji.example/icon.png', emojis: [{ shortcode: 'cat', imageUrl: 'https://emoji.example/cat.png' }] });
		expect(publicFetch.mock.calls[0]).toEqual([PACK, expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' })]);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('外す：Twemoji は投げる', async () => {
		const { api, service } = packs({}, { list: true, items: [CONCRNT_TWEMOJI_URL] });
		await expect(service.removeEmojiPackage(CONCRNT_TWEMOJI_URL)).rejects.toThrow('twemoji is required');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('外す：ほかは項目を消す delete の文書を書く', async () => {
		const { api, service } = packs({}, { list: true, items: [CONCRNT_TWEMOJI_URL, PACK] });
		const result = await service.removeEmojiPackage(PACK);
		expect(result.status).toBe('complete');
		expect(result.operation.type).toBe('emoji-packs');
		const written = commits(api);
		expect(written).toHaveLength(1);
		expect(written[0]).toMatchObject({ kind: 'delete', schema: schemas.delete, author: self, value: itemKey(PACK) });
	});

	test('外す：もう無ければ書かない', async () => {
		const { api, service } = packs({}, { list: true, items: [CONCRNT_TWEMOJI_URL] });
		expect((await service.removeEmojiPackage(PACK)).status).toBe('complete');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('板の一覧：公式アプリで Twemoji を外してあれば出さず、一覧が無いときだけ Twemoji を出す', async () => {
		const removed = packs({}, { list: true, items: [PACK] });
		expect(await removed.service.getEmojiPackageUrls()).toEqual([PACK]);
		const empty = packs({}, { list: true });
		expect(await empty.service.getEmojiPackageUrls()).toEqual([]);
		const none = packs();
		expect(await none.service.getEmojiPackageUrls()).toEqual([CONCRNT_TWEMOJI_URL]);
		for (const env of [removed, empty, none]) expect(env.api.commit).not.toHaveBeenCalled();
	});

	test('絵文字の選び：一覧はあるが空なら、Twemoji を足さずに空を返す', async () => {
		const { service, publicFetch } = packs({}, { list: true });
		expect(await service.getEmojiPackages()).toEqual([]);
		expect(publicFetch).not.toHaveBeenCalled();
	});

	describe('未送信の足し外しの再開', () => {
		/** 書く前に落ちて prepared のまま残った操作を作る。 */
		async function stalled(work: (service: ConcrntService) => Promise<unknown>, initial: { list?: boolean; items?: string[] }) {
			const env = packs({}, initial);
			env.api.commit.mockRejectedValueOnce(new Error('offline'));
			// 一覧を作れなかった ensureEmojiPackageList は投げる。
			await work(env.service).catch(() => {});
			env.api.commit.mockClear();
			const operation = structuredClone(env.saved.find(item => item.steps.every(step => step.state === 'prepared'))!);
			await env.store.seed(operation);
			return { ...env, operation };
		}

		test('足す：項目がまだ無ければ書く', async () => {
			const { api, service, operation } = await stalled(service => service.addEmojiPackage(PACK), { list: true });
			expect((await service.retryOperation(operation)).status).toBe('complete');
			expect(commits(api).map(document => document.key)).toEqual([itemKey(PACK)]);
		});

		test('足す：項目がもうあれば書かずに完了にする', async () => {
			const { api, docs, service, operation } = await stalled(service => service.addEmojiPackage(PACK), { list: true });
			docs.set(itemKey(PACK), record(itemKey(PACK), schemas.reference, { href: PACK, schema: schemas.emojiPackage }));
			expect((await service.retryOperation(operation)).status).toBe('complete');
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('外す：項目がもう無ければ書かずに完了にする', async () => {
			const { api, docs, service, operation } = await stalled(service => service.removeEmojiPackage(PACK), { list: true, items: [PACK] });
			docs.delete(itemKey(PACK));
			expect((await service.retryOperation(operation)).status).toBe('complete');
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('外す：結果が分からない delete は、項目が一覧から消えていれば確かめられたことにする', async () => {
			const env = packs({}, { list: true, items: [PACK] });
			env.api.commit.mockImplementationOnce(async () => { throw new Error('lost'); });
			const first = await env.service.removeEmojiPackage(PACK);
			expect(first.status).toBe('unknown');
			// まだ一覧にあれば、消し直せるよう prepared に戻して failed にする（裁定 33）。
			const present = await env.service.resolveOperation(structuredClone(first.operation));
			expect(present.status).toBe('failed');
			expect(present.operation.steps.map(step => step.state)).toEqual(['prepared']);
			env.docs.delete(itemKey(PACK));
			expect((await env.service.resolveOperation(structuredClone(first.operation))).status).toBe('complete');
		});

		test('一覧を作る：ほかで一覧が作られていたら、Twemoji を書き足さずに止める', async () => {
			const { api, docs, service, operation } = await stalled(service => service.ensureEmojiPackageList(), {});
			docs.set(listUri, record(listUri, schemas.list, { name: 'emoji packages' }));
			const result = await service.retryOperation(operation);
			expect(result.status).toBe('cancelled');
			expect(result.error).toBeTruthy();
			expect(api.commit).not.toHaveBeenCalled();
		});
	});
});

describe('プロフィールのページの読み取り', () => {
	const otherDomain = 'source.example';
	const followSchema = schemas.follow;

	function profileEnv() {
		const env = setup();
		const profile = concrntProfileUri(other, 'main');
		env.docs.set(profile, record(profile, schemas.profile, { username: 'ふゆ', avatar: 'https://cdn.example/face.png', banner: 'https://cdn.example/banner.png', description: '海と空' }, other));
		env.docs.set(`${profile}/links`, record(`${profile}/links`, 'https://schema.concrnt.world/p/links.json', {
			links: [{ url: 'https://photo.example/fuyu' }, { url: 'http://plain.example/' }, { url: 'javascript:alert(1)' }, { url: 'https://bsky.app/profile/fuyu.example', title: 'Bluesky' }, { nope: true }],
		}, other));
		const getEntity = vi.fn(async (_ccid: string) => ({ kind: 'entity', author: other, schema: 'https://schema.concrnt.net/entity.json', value: { domain: otherDomain, alias: 'fuyu.example' }, createdAt: new Date('2025-04-02T03:00:00.000Z') }));
		const requestConcrntApi = vi.fn(async (_host: string, endpoint: string, args?: Record<string, string>): Promise<unknown> => {
			if (endpoint === 'net.concrnt.core.acknowledge-counts') return args?.from ? { [followSchema]: 120, other: 3 } : { [followSchema]: 98 };
			if (endpoint === 'net.concrnt.core.acknowledges') return { items: [] as SignedDocument[], next: null, prev: null };
			throw new Error('unexpected endpoint');
		});
		Object.assign(env.api, { getEntity, requestConcrntApi });
		env.api.queryAll.mockImplementation(async query => {
			const q = query as { parent?: string };
			return q.parent === `cckv://${other}/concrnt.world/profiles` ? [
				signed(record(concrntProfileUri(other, 'photo'), schemas.profile, { username: 'ふゆ｜写真' }, other)),
				signed(record(concrntProfileUri(other, 'main'), schemas.profile, { username: 'ふゆ' }, other)),
				signed(record(concrntProfileUri(self, 'main'), schemas.profile, { username: '別の人' })),
			] : [];
		});
		return { ...env, getEntity, requestConcrntApi };
	}

	function ack(author: string): SignedDocument {
		return signed({ kind: 'ack', schema: followSchema, author, associate: `cckv://${self}`, value: {}, createdAt: date }, `ccfs://${author}/ack`);
	}

	test('プロフィールの詳細：リンクは https だけ、数はフォローの ack、はじめた日・別名・サーバー・プロフィールの一覧', async () => {
		const { api, service, requestConcrntApi } = profileEnv();
		const detail = await service.getProfileDetail(other);
		expect(detail).toMatchObject({
			ccid: other, id: 'main', name: 'ふゆ', avatarUrl: 'https://cdn.example/face.png', bannerUrl: 'https://cdn.example/banner.png', description: '海と空',
			alias: 'fuyu.example', domain: otherDomain, startedAt: '2025-04-02T03:00:00.000Z',
			followingCount: 120, followersCount: 98,
			profiles: [{ id: 'main', name: 'ふゆ' }, { id: 'photo', name: 'ふゆ｜写真' }],
			webUrl: `https://concrnt.world/${other}`,
		});
		// 「フォローされています」は遅いことがあるので、詳細には入れず getFollowsYou で別に読む。
		expect('followsYou' in detail).toBe(false);
		expect(requestConcrntApi.mock.calls.some(call => call[1] === 'net.concrnt.core.acknowledges')).toBe(false);
		expect(detail.links).toEqual([{ title: 'photo.example/fuyu', url: 'https://photo.example/fuyu' }, { title: 'Bluesky', url: 'https://bsky.app/profile/fuyu.example' }]);
		// 数は相手のサーバーに、from と to を別々に聞く（world-app の User.stats と同じ）。
		expect(requestConcrntApi).toHaveBeenCalledWith(otherDomain, 'net.concrnt.core.acknowledge-counts', { from: other });
		expect(requestConcrntApi).toHaveBeenCalledWith(otherDomain, 'net.concrnt.core.acknowledge-counts', { to: other });
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('数が読めないときは null（0 と出さない）。読めて欄が無いときは 0', async () => {
		const { service, requestConcrntApi } = profileEnv();
		requestConcrntApi.mockImplementation(async (_host, endpoint, args) => {
			if (endpoint === 'net.concrnt.core.acknowledge-counts') {
				if (args?.from) throw new Error('offline');
				return { other: 1 };
			}
			return { items: [], next: null, prev: null };
		});
		const detail = await service.getProfileDetail(other);
		expect(detail.followingCount).toBeNull();
		expect(detail.followersCount).toBe(0);
	});

	test.each([
		['数でない', { [schemas.follow]: 'many' }],
		['負の数', { [schemas.follow]: -1 }],
		['配列', [1, 2]],
	])('数の答えが%sときは null', async (_label, answer) => {
		const { service, requestConcrntApi } = profileEnv();
		requestConcrntApi.mockImplementation(async (_host, endpoint) => endpoint === 'net.concrnt.core.acknowledge-counts' ? answer : { items: [], next: null, prev: null });
		const detail = await service.getProfileDetail(other);
		expect(detail.followingCount).toBeNull();
		expect(detail.followersCount).toBeNull();
	});

	test('相手のサーバーが分からないときは数を聞かず null', async () => {
		const { service, getEntity, requestConcrntApi } = profileEnv();
		getEntity.mockRejectedValue(new Error('offline'));
		const detail = await service.getProfileDetail(other);
		expect(detail.followingCount).toBeNull();
		expect(detail.followersCount).toBeNull();
		expect(detail.startedAt).toBeUndefined();
		expect(requestConcrntApi.mock.calls.some(call => call[1] === 'net.concrnt.core.acknowledge-counts')).toBe(false);
	});

	test('フォローされています：自分のサーバーの自分あての ack に、相手が書いたものがあるとき（ページをたどる）', async () => {
		const { service, requestConcrntApi } = profileEnv();
		requestConcrntApi.mockImplementation(async (_host, endpoint, args) => {
			if (endpoint === 'net.concrnt.core.acknowledges') return args?.until ? { items: [ack(other)], next: null, prev: null } : { items: [ack('con1someone')], next: 'page-2', prev: null };
			return {};
		});
		expect(await service.getFollowsYou(other)).toBe(true);
		expect(requestConcrntApi).toHaveBeenCalledWith(home, 'net.concrnt.core.acknowledges', { to: self, schema: schemas.follow, limit: '100' });
		expect(requestConcrntApi).toHaveBeenCalledWith(home, 'net.concrnt.core.acknowledges', { to: self, schema: schemas.follow, limit: '100', until: 'page-2' });
	});

	test('フォローされています：読めないとき・自分自身のときは出さない', async () => {
		const { service, requestConcrntApi } = profileEnv();
		requestConcrntApi.mockImplementation(async (_host, endpoint) => {
			if (endpoint === 'net.concrnt.core.acknowledges') throw new Error('offline');
			return {};
		});
		expect(await service.getFollowsYou(other)).toBe(false);
		requestConcrntApi.mockImplementation(async (_host, endpoint) => endpoint === 'net.concrnt.core.acknowledges' ? { items: [ack(self)], next: null, prev: null } : {});
		expect(await service.getFollowsYou(self)).toBe(false);
		expect(await service.getFollowsYou('con1/../x')).toBe(false);
	});

	test('フォローされています：同じ接続では 5 分だけ覚えて読み直さない。5 分を過ぎたら読み直す', async () => {
		vi.useFakeTimers({ now: new Date('2026-12-13T00:00:00Z') });
		try {
			const { service, requestConcrntApi } = profileEnv();
			requestConcrntApi.mockImplementation(async (_host, endpoint) => endpoint === 'net.concrnt.core.acknowledges' ? { items: [ack(other)], next: null, prev: null } : {});
			const reads = () => requestConcrntApi.mock.calls.filter(call => call[1] === 'net.concrnt.core.acknowledges').length;
			expect(await service.getFollowsYou(other)).toBe(true);
			expect(await service.getFollowsYou(other)).toBe(true);
			expect(reads()).toBe(1);
			vi.setSystemTime(new Date('2026-12-13T00:05:01Z'));
			expect(await service.getFollowsYou(other)).toBe(true);
			expect(reads()).toBe(2);
		} finally {
			vi.useRealTimers();
		}
	});

	test('フォローされています：全体で 15 秒を超えたら札を出さず、覚えもしない', async () => {
		vi.useFakeTimers({ now: new Date('2026-12-13T00:00:00Z') });
		try {
			const { service, requestConcrntApi } = profileEnv();
			requestConcrntApi.mockImplementation((_host, endpoint) => endpoint === 'net.concrnt.core.acknowledges' ? new Promise(() => {}) : Promise.resolve({}));
			const result = service.getFollowsYou(other);
			await vi.advanceTimersByTimeAsync(15_000);
			expect(await result).toBe(false);
			const again = service.getFollowsYou(other);
			await vi.advanceTimersByTimeAsync(15_000);
			await again;
			expect(requestConcrntApi.mock.calls.filter(call => call[1] === 'net.concrnt.core.acknowledges').length).toBe(2);
		} finally {
			vi.useRealTimers();
		}
	});

	test('フォローされています：2,000 件（100 件×20 ページ）で尽きたら札を出さない', async () => {
		const { service, requestConcrntApi } = profileEnv();
		let page = 0;
		requestConcrntApi.mockImplementation(async (_host, endpoint) => endpoint === 'net.concrnt.core.acknowledges' ? { items: [ack('con1someone')], next: `page-${++page}`, prev: null } : {});
		expect(await service.getFollowsYou(other)).toBe(false);
		expect(page).toBe(20);
	});

	test.each([
		['パス付き', 'evil.example/x'],
		['ユーザー付き', 'me@evil.example'],
		['ポート付き', 'evil.example:8443'],
		['空白付き', ' evil.example'],
		['IP', '10.0.0.1'],
		['ドット無し', 'localhost'],
	])('entity のサーバーが%sのときは、そこへ聞かずに数を null にする', async (_label, domain) => {
		const { api, service, getEntity, requestConcrntApi } = profileEnv();
		getEntity.mockResolvedValue({ kind: 'entity', author: other, schema: 'https://schema.concrnt.net/entity.json', value: { domain, alias: 'fuyu.example' }, createdAt: new Date('2025-04-02T03:00:00.000Z') });
		const detail = await service.getProfileDetail(other);
		expect(detail.followingCount).toBeNull();
		expect(detail.followersCount).toBeNull();
		expect(detail.domain).toBeUndefined();
		expect(requestConcrntApi.mock.calls.some(call => call[1] === 'net.concrnt.core.acknowledge-counts')).toBe(false);
		expect(api.queryAll.mock.calls.every(call => (call as unknown[])[1] === undefined)).toBe(true);
	});

	test('プロフィールの一覧が読めないときは、いま見ているものだけ', async () => {
		const { api, service } = profileEnv();
		api.queryAll.mockRejectedValue(new Error('offline'));
		expect((await service.getProfileDetail(other)).profiles).toEqual([{ id: 'main', name: 'ふゆ' }]);
	});

	test('CCID とプロフィールの名前は確かめてから読む', async () => {
		const { api, service } = profileEnv();
		await expect(service.getProfileDetail('con1/../x')).rejects.toThrow();
		await expect(service.getProfileDetail(other, '../lists')).rejects.toThrow();
		expect(api.getDocument).not.toHaveBeenCalled();
	});

	test('コンカレの公式アプリのプロフィールの URL', () => {
		expect(concrntProfileWebUrl(other, 'main')).toBe(`https://concrnt.world/${other}`);
		expect(concrntProfileWebUrl(other, 'photo')).toBe(`https://concrnt.world/${other}/profile/photo`);
	});

	describe('その人の TL', () => {
		const homePrefix = `${concrntTimelineUri(other, 'main', 'home')}/`;
		const post = (id: string, value: Record<string, unknown> = { body: id }, schema: string = schemas.markdown) => {
			const key = `${concrntProfileUri(other, 'main')}/posts/${id}`;
			return record(key, schema, value, other);
		};

		test('投稿：home-timeline の下を新しい順に読み、参照は指す先を読んで次のカーソルを返す', async () => {
			const { api, docs, service } = profileEnv();
			const one = post('one');
			const two = post('two');
			docs.set(one.key!, one);
			docs.set(two.key!, two);
			api.query.mockResolvedValue({ items: [signed(record(`${homePrefix}ref-two`, schemas.reference, { href: two.key }, other), 'ccfs://r2'), signed(one, 'ccfs://one')], next: 'cursor-1', prev: null });
			const page = await service.getUserTimeline(other, 'main', 'posts');
			expect(page.items.map(item => item.uri)).toEqual([two.key, one.key]);
			expect(page.next).toBe('cursor-1');
			expect(api.query.mock.calls[0]?.[0]).toEqual({ prefix: homePrefix, limit: 20 });
			await service.getUserTimeline(other, 'main', 'posts', 'cursor-1');
			expect(api.query.mock.calls[1]?.[0]).toEqual({ prefix: homePrefix, limit: 20, until: 'cursor-1' });
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('同じカーソルが返ったら終わりにする', async () => {
			const { api, service } = profileEnv();
			api.query.mockResolvedValue({ items: [], next: 'same', prev: null });
			expect((await service.getUserTimeline(other, 'main', 'posts', 'same')).next).toBeNull();
		});

		test('メディア：画像の型で絞り、画像の無いものは出さない', async () => {
			const { api, docs, service } = profileEnv();
			const withImage = post('img', { body: '', medias: [{ mediaURL: 'https://cdn.example/a.png', mediaType: 'image/png' }] }, schemas.media);
			const empty = post('empty', { body: '' }, schemas.media);
			docs.set(withImage.key!, withImage);
			docs.set(empty.key!, empty);
			api.query.mockResolvedValue({ items: [signed(withImage, 'ccfs://img'), signed(empty, 'ccfs://empty')], next: null, prev: null });
			const page = await service.getUserTimeline(other, 'main', 'media');
			expect(page.items.map(item => item.uri)).toEqual([withImage.key]);
			expect(api.query.mock.calls[0]?.[0]).toEqual({ prefix: homePrefix, limit: 20, schema: schemas.media });
		});

		test('アクティビティ：activity-timeline を読み、返信・リルートの関連は投稿を出し、ほかの関連は飛ばす', async () => {
			const { api, docs, service } = profileEnv();
			const reply = post('reply');
			docs.set(reply.key!, reply);
			const replyAssociation = signed({ kind: 'association', schema: schemas.replyAssociation, author: other, associate: original, value: { targetURI: reply.key }, createdAt: date }, 'ccfs://assoc-reply');
			const reaction = signed({ kind: 'association', schema: schemas.reaction, author: other, associate: original, value: { shortcode: 'x', imageUrl: 'https://cdn.example/x.png' }, createdAt: date }, 'ccfs://assoc-reaction');
			api.query.mockResolvedValue({ items: [replyAssociation, reaction], next: null, prev: null });
			const page = await service.getUserTimeline(other, 'main', 'activity');
			expect(page.items.map(item => item.uri)).toEqual([reply.key]);
			expect(page.unavailable).toBe(0);
			expect(api.query.mock.calls[0]?.[0]).toEqual({ prefix: `${concrntTimelineUri(other, 'main', 'activity')}/`, limit: 20 });
		});

		test('読めない投稿は数えて、ほかは出す', async () => {
			const { api, docs, service } = profileEnv();
			const one = post('one');
			docs.set(one.key!, one);
			api.query.mockResolvedValue({ items: [signed(record(`${homePrefix}gone`, schemas.reference, { href: `${concrntProfileUri(other, 'main')}/posts/gone` }, other), 'ccfs://gone'), signed(one, 'ccfs://one')], next: null, prev: null });
			const page = await service.getUserTimeline(other, 'main', 'posts');
			expect(page.items.map(item => item.uri)).toEqual([one.key]);
			expect(page.unavailable).toBe(1);
		});
	});
});

describe('投稿の詳細の読み取り（設計書 6.5）', () => {
	function association(schema: string, target: string, author = other, associate = original, extra: Record<string, unknown> = {}): SignedDocument {
		return signed({ kind: 'association', schema, author, associate, value: { targetURI: target, ...extra }, createdAt: date } as Document<unknown>, `ccfs://${author}/${encodeURIComponent(target)}`);
	}

	test('返信の関連は targetURI の投稿を読み、関係の無い関連は飛ばす。続きの cursor を渡す', async () => {
		const { api, docs, service } = setup();
		const replyOne = `${concrntProfileUri(other, 'main')}/posts/r1`;
		const replyTwo = `${concrntProfileUri(other, 'main')}/posts/r2`;
		docs.set(replyOne, record(replyOne, schemas.reply, { body: '返信1', targetURI: original }, other));
		api.getAssociations.mockResolvedValue({ items: [
			association(schemas.replyAssociation, replyOne),
			association(schemas.replyAssociation, replyTwo),
			association(schemas.rerouteAssociation, replyOne),
			association(schemas.replyAssociation, replyOne, other, `${original}-other`),
		], next: 'c2', prev: null });
		const page = await service.getAssociations(original, 'reply', 'c1');
		expect(api.getAssociations).toHaveBeenCalledWith(original, { schema: schemas.replyAssociation, limit: 20, until: 'c1' }, 'source.example');
		expect(page.items.map(item => item.uri)).toEqual([replyOne]);
		expect(page.unavailable).toBe(1);
		expect(page.next).toBe('c2');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('リルートの関連はリルートの schema で読む', async () => {
		const { api, service } = setup();
		await service.getAssociations(original, 'reroute');
		expect(api.getAssociations).toHaveBeenCalledWith(original, { schema: schemas.rerouteAssociation, limit: 20 }, 'source.example');
	});

	test('リアクションは、だれがどの絵文字で反応したかを返し、https でない絵は捨てる', async () => {
		const { api, service } = setup();
		const reaction = (imageUrl: string, author = other) => signed({ kind: 'association', schema: schemas.reaction, author, associate: original, value: { imageUrl, shortcode: 'star', profileOverride: { username: '上書き' } }, createdAt: date } as Document<unknown>, `ccfs://${author}/${imageUrl.length}`);
		api.getAssociations.mockResolvedValue({ items: [reaction('https://emoji.example/star.png'), reaction('http://emoji.example/x.png'), reaction('https://emoji.example/self.png', self)], next: null, prev: null });
		const page = await service.getAssociations(original, 'reaction');
		expect(api.getAssociations).toHaveBeenCalledWith(original, { schema: schemas.reaction, limit: 20 }, 'source.example');
		expect(page.items).toEqual([
			{ uri: `ccfs://${other}/30`, ccid: other, profile: 'main', name: '上書き', avatarUrl: undefined, imageUrl: 'https://emoji.example/star.png', shortcode: 'star', createdAt: date.toISOString() },
			{ uri: `ccfs://${self}/30`, ccid: self, profile: 'main', name: '上書き', avatarUrl: undefined, imageUrl: 'https://emoji.example/self.png', shortcode: 'star', createdAt: date.toISOString() },
		]);
		expect(page.next).toBeNull();
	});

	test('形の正しくない URI は読みに行かない', async () => {
		const { api, service } = setup();
		await expect(service.getAssociations('https://evil.example/x', 'reply')).rejects.toThrow();
		await expect(service.getSignedDocument('https://evil.example/x')).rejects.toThrow();
		expect(api.getAssociations).not.toHaveBeenCalled();
		expect(api.getResource).not.toHaveBeenCalled();
	});

	describe('署名の確かめ（@concrnt/client の ValidateSignature）', () => {
		const master = GenerateIdentity();
		const sub = GenerateIdentity();
		const ckid = ComputeCKID(sub.publicKey);
		const uri = `cckv://${master.CCID}/concrnt.world/profiles/main/posts/signed`;
		const keyUri = `cckv://${master.CCID}/keys/${ckid}`;
		const body = JSON.stringify({ kind: 'record', key: uri, schema: schemas.markdown, value: { body: '<b>本文</b>' }, author: master.CCID, createdAt: date });
		const keyBody = JSON.stringify({ kind: 'record', key: keyUri, schema: 'https://schema.concrnt.net/subkey.json', value: { ckid }, author: master.CCID, createdAt: date });

		function withResources(resources: Record<string, SignedDocument | Error>) {
			const context = setup();
			context.api.getResource.mockImplementation(async (target: string) => {
				const found = resources[target];
				if (!found || found instanceof Error) throw found ?? new Error('missing');
				return found;
			});
			return context;
		}

		test('主鍵で署名した文書は正しく、元の JSON を整えて返す', async () => {
			const sd: SignedDocument = { cckv: uri, ccfs: `ccfs://${master.CCID}/x`, document: body, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, body) } };
			const { api, service } = withResources({ [uri]: sd });
			const result = await service.getSignedDocument(uri);
			expect(result).toMatchObject({ valid: true, status: 'valid', signer: 'master', author: master.CCID, schema: schemas.markdown });
			expect(result.keyId).toBeUndefined();
			expect(JSON.parse(result.json)).toEqual({ cckv: uri, ccfs: sd.ccfs, document: JSON.parse(body), proof: sd.proof });
			expect(result.json).toContain('\n  "document": {');
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('中身を書き換えた文書・ほかの鍵の署名・形の違う署名は正しくない', async () => {
			const tampered = body.replace('本文', '別文');
			for (const sd of [
				{ cckv: uri, ccfs: '', document: tampered, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, body) } },
				{ cckv: uri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(sub.privateKey, body) } },
				{ cckv: uri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-direct', signature: 'zz' } },
			]) {
				const { service } = withResources({ [uri]: sd });
				await expect(service.getSignedDocument(uri)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'master' });
			}
		});

		test('サブキーの署名は、鍵の文書が主鍵で署名され同じ ckid を持つときだけ正しい', async () => {
			const sd: SignedDocument = { cckv: uri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-subkey', signature: Sign(sub.privateKey, body), key: keyUri } };
			const keyDocument: SignedDocument = { cckv: keyUri, ccfs: '', document: keyBody, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, keyBody) } };
			const { api, service } = withResources({ [uri]: sd, [keyUri]: keyDocument });
			await expect(service.getSignedDocument(uri)).resolves.toMatchObject({ valid: true, status: 'valid', signer: 'subkey', keyId: ckid });
			expect(api.getResource).toHaveBeenCalledWith(keyUri, expect.anything(), expect.objectContaining({ cache: 'no-cache' }));
		});

		test('鍵の文書が本人の主鍵で署名されていない・ckid が違うなら正しくない', async () => {
			const sd: SignedDocument = { cckv: uri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-subkey', signature: Sign(sub.privateKey, body), key: keyUri } };
			const otherKeyBody = keyBody.replace(ckid, 'cck1other');
			for (const keyDocument of [
				{ cckv: keyUri, ccfs: '', document: keyBody, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(sub.privateKey, keyBody) } },
				{ cckv: keyUri, ccfs: '', document: otherKeyBody, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, otherKeyBody) } },
			]) {
				const { service } = withResources({ [uri]: sd, [keyUri]: keyDocument });
				await expect(service.getSignedDocument(uri)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'subkey' });
			}
		});

		test('鍵の文書が読めないときは確かめられない。ほかの人の鍵を指すサブキーは正しくない', async () => {
			const sd: SignedDocument = { cckv: uri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-subkey', signature: Sign(sub.privateKey, body), key: keyUri } };
			const { service } = withResources({ [uri]: sd, [keyUri]: new Error('offline') });
			await expect(service.getSignedDocument(uri)).resolves.toMatchObject({ valid: false, status: 'unverifiable', signer: 'subkey', keyId: ckid });
			const foreign: SignedDocument = { ...sd, proof: { ...sd.proof, key: `cckv://${sub.CCID}/keys/${ckid}` } };
			const second = withResources({ [uri]: foreign });
			await expect(second.service.getSignedDocument(uri)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'subkey' });
		});

		test('知らない形の署名は unknown で、正しいとはみなさない', async () => {
			const { service } = withResources({ [uri]: { cckv: uri, ccfs: '', document: body, proof: { type: 'none', signature: '' } } });
			await expect(service.getSignedDocument(uri)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'unknown' });
		});

		test('ccfs の URI で、持ち主（ホスト）と書き手が違えば、署名が正しくても URI と文書が合わない', async () => {
			const foreignCcfs = `ccfs://${sub.CCID}/concrnt/0123456789abcdefghjkmnpqrs`;
			const ownCcfs = `ccfs://${master.CCID}/concrnt/0123456789abcdefghjkmnpqrs`;
			const sd = (target: string): SignedDocument => ({ cckv: '', ccfs: target, document: body, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, body) } });
			const { service } = withResources({ [foreignCcfs]: sd(foreignCcfs), [ownCcfs]: sd(ownCcfs) });
			await expect(service.getSignedDocument(foreignCcfs)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'master', uriMismatch: true });
			const own = await service.getSignedDocument(ownCcfs);
			expect(own).toMatchObject({ valid: true, status: 'valid' });
			expect(own.uriMismatch).toBeUndefined();
		});

		test('cckv の URI で、文書の key が URI と違えば（同じ書き手の別の文書）、署名が正しくても合わない', async () => {
			const otherKey = `cckv://${master.CCID}/concrnt.world/profiles/main/posts/another`;
			const { service } = withResources({ [otherKey]: { cckv: otherKey, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, body) } } });
			await expect(service.getSignedDocument(otherKey)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'master', uriMismatch: true });
			const sd: SignedDocument = { cckv: otherKey, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-subkey', signature: Sign(sub.privateKey, body), key: keyUri } };
			const keyDocument: SignedDocument = { cckv: keyUri, ccfs: '', document: keyBody, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, keyBody) } };
			const second = withResources({ [otherKey]: sd, [keyUri]: keyDocument });
			await expect(second.service.getSignedDocument(otherKey)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'subkey', uriMismatch: true });
		});

		test('URI の持ち主と書き手が違う文書は、署名が正しくても正しくない', async () => {
			const foreignUri = `cckv://${sub.CCID}/concrnt.world/profiles/main/posts/signed`;
			const { service } = withResources({ [foreignUri]: { cckv: foreignUri, ccfs: '', document: body, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(master.privateKey, body) } } });
			await expect(service.getSignedDocument(foreignUri)).resolves.toMatchObject({ valid: false, status: 'invalid', signer: 'master', uriMismatch: true });
		});
	});
});

describe('リストの中身と探すためのサーバーの読み取り', () => {
	const list = `${concrntProfileUri(self, 'main')}/lists/l1`;
	const community = 'cckv://con1com/concrnt.world/communities/c1';
	const expectedKey = `${list}/${CDID.newFromStringX(community).toString()}`;

	function setupList(options: ConcrntServiceOptions = {}) {
		const made = setup(options);
		return { ...made, saved: made.store.saved };
	}

	test('addListItem は reference.json の項目を書く。listUri の末尾の / は有っても無くても同じ', async () => {
		for (const uri of [list, `${list}/`]) {
			const { api, service, saved } = setupList();
			const result = await service.addListItem(uri, community, schemas.communityTimeline);
			expect(result.status).toBe('complete');
			const [document] = api.commit.mock.calls.map(call => call[0]);
			expect(document).toMatchObject({ kind: 'record', key: expectedKey, schema: schemas.reference, value: { href: community, schema: schemas.communityTimeline }, author: self });
			expect(saved.at(-1)).toMatchObject({ type: 'list-item', profile: 'main', status: 'complete' });
		}
	});

	test('addListItem は、もう入っていれば書かない', async () => {
		const { api, service } = setupList();
		api.queryAll.mockResolvedValue([signed(record(expectedKey, schemas.reference, { href: community, schema: schemas.communityTimeline }))]);
		const result = await service.addListItem(list, community, schemas.communityTimeline);
		expect(result).toMatchObject({ status: 'complete', alreadyAdded: true });
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('removeListItem は入っている項目の鍵を delete で消し、送った記録に残る', async () => {
		const { api, service, saved } = setupList();
		api.queryAll.mockResolvedValue([signed(record(expectedKey, schemas.reference, { href: community, schema: schemas.communityTimeline }))]);
		const result = await service.removeListItem(`${list}/`, community);
		expect(result.status).toBe('complete');
		expect(api.commit.mock.calls[0][0]).toMatchObject({ kind: 'delete', schema: schemas.delete, value: expectedKey, author: self });
		expect(saved.some(operation => operation.type === 'list-item')).toBe(true);
	});

	test('removeListItem は入っていない項目では何も書かない', async () => {
		const { api, service } = setupList();
		const result = await service.removeListItem(list, community);
		expect(result.status).toBe('complete');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('同じ href が別の鍵でも入っていると、2 つの delete を、storage の claimStep の決まりのまま最後まで送る', async () => {
		// setup の既定の onOperation は ConcrntStorage.saveOperation と同じ決まり（claimStep の段は前の保存で prepared、今回 submitting）。
		const { api, service } = setupList();
		api.queryAll.mockResolvedValue([
			signed(record(expectedKey, schemas.reference, { href: community, schema: schemas.communityTimeline })),
			signed(record(`${list}/otherdevice`, schemas.reference, { href: community, schema: schemas.communityTimeline })),
		]);
		const result = await service.removeListItem(list, community);
		expect(result.status).toBe('complete');
		expect(api.commit.mock.calls.map(call => (call[0] as { value: string }).value)).toEqual([expectedKey, `${list}/otherdevice`]);
		expect(new Set(result.operation.steps.map(step => step.id)).size).toBe(2);
	});

	test('ほかの人のリスト・形の違う URI・取り込めない項目は書かずに断る', async () => {
		const { api, service } = setupList();
		const theirs = `${concrntProfileUri(other, 'main')}/lists/l1`;
		await expect(service.addListItem(theirs, community, schemas.communityTimeline)).rejects.toThrow();
		await expect(service.removeListItem(theirs, community)).rejects.toThrow();
		await expect(service.getListEntries(theirs)).rejects.toThrow();
		await expect(service.addListItem(`cckv://${self}/concrnt.world/emojipacks`, community, schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem(concrntProfileUri(self, 'main'), community, schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem('https://example.com/lists', community, schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem(`cckv://${self}/concrnt.world/profiles/main/lists/l1?x=1`, community, schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem(list, 'https://example.com/x', schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem(list, 'javascript:alert(1)', schemas.communityTimeline)).rejects.toThrow();
		await expect(service.addListItem(list, community, 'not a url')).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('getListEntries は自分の reference の項目だけを返し、壊れた項目は飛ばす', async () => {
		const { api, service } = setupList();
		api.queryAll.mockResolvedValue([
			signed(record(`${list}/a`, schemas.reference, { href: community, schema: schemas.communityTimeline })),
			signed(record(`${list}/b`, schemas.reference, { href: 'https://example.com/x' })),
			signed(record(`${list}/c`, schemas.markdown, { href: community })),
			signed(record(`${list}/d`, schemas.reference, { href: community }, other)),
			signed(record(`${list}/e`, schemas.reference, { href: 'cckv://con1u/concrnt.world/profiles/main/home-timeline' })),
		]);
		await expect(service.getListEntries(list)).resolves.toEqual([
			{ key: `${list}/a`, href: community, schema: schemas.communityTimeline },
			{ key: `${list}/e`, href: 'cckv://con1u/concrnt.world/profiles/main/home-timeline' },
		]);
		expect(api.queryAll).toHaveBeenCalledWith({ prefix: `${list}/` }, home, { cache: 'no-cache' });
	});

	test('送ったか分からない項目の再送は、もう望んだ形なら書かない', async () => {
		const { api, service, store } = setupList();
		const first = await service.addListItem(list, community, schemas.communityTimeline);
		api.commit.mockClear();
		const operation = structuredClone(first.operation);
		operation.status = 'failed';
		operation.steps.forEach(step => { step.state = 'prepared'; delete step.receipt; });
		await store.seed(operation);
		api.queryAll.mockResolvedValue([signed(record(expectedKey, schemas.reference, { href: community, schema: schemas.communityTimeline }))]);
		const retried = await service.retryOperation(operation);
		expect(retried.status).toBe('complete');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('getKnownServers は自分のサーバーを先頭に足して重ねを除き、offline はサーバーごとの getServer で決める', async () => {
		const { api, service } = setupList();
		api.requestConcrntApi.mockResolvedValue([
			{ domain: 'a.example', meta: { nickname: 'エー', logo: 'https://cdn.example/a.png' } },
			{ domain: 'b.example', meta: { logo: 'javascript:x' } },
			{ domain: 'a.example' },
			{ domain: home },
			{ domain: 'evil.example/path' },
			{ domain: 'localhost' },
			{ nope: 1 },
		]);
		api.getServer.mockImplementation(async (domain: string) => { if (domain === 'b.example') throw new Error('down'); return { domain } as Server; });
		await expect(service.getKnownServers()).resolves.toEqual([
			{ domain: home, offline: false },
			{ domain: 'a.example', nickname: 'エー', logo: 'https://cdn.example/a.png', offline: false },
			{ domain: 'b.example', offline: true },
		]);
		expect(api.requestConcrntApi).toHaveBeenCalledWith(home, 'net.concrnt.core.known-servers', undefined);
	});

	test('getKnownServers は読めなければ自分のサーバーだけ。調べるのは 50 件まで、同時に 4 件まで', async () => {
		const failing = setupList();
		failing.api.requestConcrntApi.mockRejectedValue(new Error('down'));
		failing.api.getServer.mockImplementation(async (domain: string) => ({ domain }) as Server);
		await expect(failing.service.getKnownServers()).resolves.toEqual([{ domain: home, offline: false }]);

		const { api, service } = setupList();
		api.requestConcrntApi.mockResolvedValue(Array.from({ length: 80 }, (_, index) => ({ domain: `s${index}.example` })));
		let running = 0;
		let peak = 0;
		api.getServer.mockImplementation(async (domain: string) => {
			running++; peak = Math.max(peak, running);
			await new Promise(resolve => globalThis.setTimeout(resolve, 5));
			running--;
			return { domain } as Server;
		});
		const servers = await service.getKnownServers();
		expect(servers).toHaveLength(50);
		expect(servers[0].domain).toBe(home);
		expect(peak).toBeLessThanOrEqual(4);
		expect(api.getServer).toHaveBeenCalledTimes(50);
	});

	test('getServerCommunities は不正なドメインを断り、コミュニティの timeline だけを返す', async () => {
		const { api, service } = setupList();
		await expect(service.getServerCommunities('evil.example/path')).rejects.toThrow();
		await expect(service.getServerCommunities('127.0.0.1')).rejects.toThrow();
		expect(api.queryAll).not.toHaveBeenCalled();
		const prefix = 'cckv://a.example/concrnt.world/communities/';
		const query = 'cckv://a.example/concrnt.world/communities';
		api.queryAll.mockResolvedValue([
			signed(record(`${prefix}x`, schemas.communityTimeline, { name: '写真部', shortname: 'photo', description: '説明', icon: 'https://cdn.example/i.png', banner: 'javascript:x' }, 'con1a')),
			signed(record(`${prefix}y`, schemas.communityTimeline, { shortname: 'no-name' }, 'con1a')),
			signed(record('cckv://a.example/concrnt.world/communitiesX/z', schemas.communityTimeline, { name: '似た名前' }, 'con1a')),
			signed(record('cckv://elsewhere/z', schemas.communityTimeline, { name: 'ほか' }, 'con1a')),
		]);
		await expect(service.getServerCommunities('A.example')).resolves.toEqual([
			{ uri: `${prefix}x`, name: '写真部', shortname: 'photo', description: '説明', icon: 'https://cdn.example/i.png' },
		]);
		expect(api.queryAll).toHaveBeenCalledWith({ prefix: query, schema: schemas.communityTimeline }, 'a.example', { cache: 'no-cache' });
	});
});

describe('リストを作る・直す・消す（設計書 6.11）', () => {
	const pinsUri = `${concrntProfileUri(self, 'main')}/lists`;
	const listA = `${pinsUri}/1700000000001`;
	const listB = `${pinsUri}/1700000000002`;
	const pin = (uri: string, extra: Record<string, unknown> = {}) => ({ uri, defaultPostHome: false, defaultPostTimelines: [] as string[], ...extra });
	const notFound = () => Object.assign(new Error('nf'), { code: 'network', status: 404 });
	type Written = { kind: string; key?: string; schema: string; author: string; value: unknown; policy?: unknown };

	function setupLists(options: ConcrntServiceOptions = {}) {
		const made = setup(options);
		const saved = made.store.saved;
		// 無い文書は 404 で答える（setup の既定は形の無い失敗）。
		made.api.getDocument.mockImplementation(async (uri: string) => {
			const document = made.docs.get(uri);
			if (!document) throw notFound();
			return structuredClone(document);
		});
		const written = () => made.api.commit.mock.calls.map(call => call[0] as unknown as Written);
		return { ...made, saved, written };
	}

	test('createList は list.json の文書を時刻の鍵で書き、pin なら読み直したピンの末尾に足す（既定の配る先はホーム）', async () => {
		const { docs, service, saved, written } = setupLists();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA, { foo: 1 })]));
		const now = vi.spyOn(Date, 'now').mockReturnValue(1765600000000);
		try {
			const created = await service.createList('main', { name: '写真部', iconURL: 'https://cdn.example/camera.png', description: '写真まわり' }, true);
			expect(created.uri).toBe(`${pinsUri}/1765600000000`);
			expect(created.result.status).toBe('complete');
			expect(created.pinError).toBeUndefined();
			const [document, pins] = written();
			expect(document).toMatchObject({ kind: 'record', key: created.uri, schema: schemas.list, author: self, value: { name: '写真部', iconURL: 'https://cdn.example/camera.png', description: '写真まわり' } });
			expect(pins).toMatchObject({ kind: 'record', key: pinsUri, schema: schemas.pinnedLists });
			expect(pins.value).toEqual([pin(listA, { foo: 1 }), { uri: created.uri, defaultPostHome: true, defaultPostTimelines: [] }]);
			expect(saved.filter(operation => operation.status === 'complete').map(operation => operation.type)).toEqual(['list', 'pinned-lists']);
		} finally {
			now.mockRestore();
		}
	});

	test('pin: false ならピンは書かない。名前だけなら value は { name } だけ', async () => {
		const { service, written } = setupLists();
		const created = await service.createList('main', { name: '  友だち  ' }, false);
		expect(created.result.status).toBe('complete');
		expect(written()).toHaveLength(1);
		expect(written()[0].value).toEqual({ name: '友だち' });
	});

	test('ピン留めに失敗しても作ったリストは消さず、pinError で別に知らせる', async () => {
		const { docs, service, written } = setupLists();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, { items: [] }));
		const created = await service.createList('main', { name: '写真部' }, true);
		expect(created.result.status).toBe('complete');
		expect(created.pinError).toBeTruthy();
		expect(written()).toHaveLength(1);
		expect(written()[0].schema).toBe(schemas.list);
	});

	test('名前が空・https でないアイコンは書かずに断る', async () => {
		const { api, docs, service } = setupLists();
		await expect(service.createList('main', { name: '   ' }, true)).rejects.toThrow();
		await expect(service.createList('main', { name: 'a', iconURL: 'http://cdn.example/i.png' }, true)).rejects.toThrow();
		await expect(service.createList('main', { name: 'a', iconURL: 'javascript:alert(1)' }, true)).rejects.toThrow();
		await expect(service.createList('../x', { name: 'a' }, true)).rejects.toThrow();
		docs.set(listA, record(listA, schemas.list, { name: '旧' }));
		await expect(service.updateList(listA, { name: '' })).rejects.toThrow();
		await expect(service.updateList(listA, { iconURL: 'http://cdn.example/i.png' })).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('updateList は書く直前に読み直し、知らない欄 foo を残し、null の欄は外す', async () => {
		const { api, docs, service, saved, written } = setupLists();
		docs.set(listA, record(listA, schemas.list, { name: '旧', iconURL: 'https://cdn.example/i.png', description: '説明', foo: 1 }));
		const result = await service.updateList(listA, { name: '新しい名前', iconURL: null });
		expect(result.status).toBe('complete');
		expect(api.getDocument).toHaveBeenCalledWith(listA, home, { cache: 'no-cache' });
		expect(written()[0]).toMatchObject({ kind: 'record', key: listA, schema: schemas.list, author: self });
		expect(written()[0].value).toEqual({ name: '新しい名前', description: '説明', foo: 1 });
		expect(saved.at(-1)).toMatchObject({ type: 'list', profile: 'main', status: 'complete' });
	});

	test('updateList は文書の policy を落とさない。変わらないなら書かない', async () => {
		const { docs, service, written } = setupLists();
		const policy = { entries: [{ url: 'https://policy.concrnt.world/t/inline-read-write.json', params: { isReadPublic: false } }] };
		docs.set(listA, { ...record(listA, schemas.list, { name: '旧' }), policy } as Document<unknown>);
		await service.updateList(listA, { description: '足した' });
		expect(written()[0].policy).toEqual(policy);
		docs.set(listA, record(listA, schemas.list, { name: '同じ' }));
		const same = await service.updateList(listA, { name: '同じ' });
		expect(same.status).toBe('complete');
		expect(written()).toHaveLength(1);
	});

	test('updateList は文書が無ければ書かずに ConcrntListGoneError を投げる', async () => {
		const { api, service } = setupLists();
		await expect(service.updateList(listA, { name: '新' })).rejects.toBeInstanceOf(ConcrntListGoneError);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('updateList はほかの人のリスト・絵文字パックの一覧を断る', async () => {
		const { api, service } = setupLists();
		await expect(service.updateList(`${concrntProfileUri(other, 'main')}/lists/1`, { name: 'x' })).rejects.toThrow();
		await expect(service.updateList(`cckv://${self}/concrnt.world/emojipacks`, { name: 'x' })).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	/**
	 * api.query を、prefix の前方一致（サーバーの * も字の前方一致とみる）で、limit 件ずつ next をたどれる形で答えさせる。
	 * failPages の頁は読めない。rows はどの prefix にも足して返す行（範囲の外・読めない行）。endless なら next が尽きない。
	 */
	function serveRange(api: ReturnType<typeof setupLists>['api'], keys: string[], options: { failPages?: number[]; rows?: SignedDocument[]; endless?: boolean } = {}) {
		api.query.mockImplementation(async (query: unknown) => {
			const { prefix = '', limit = 100, until } = query as { prefix?: string; limit?: number; until?: string };
			const start = until ? Number(until) : 0;
			if (options.failPages?.includes(start / limit)) throw new Error('page failed');
			const all = [...keys.filter(key => key.startsWith(prefix)).map(key => signed(record(key, schemas.list, { name: key }))), ...(options.rows ?? [])];
			const items = all.slice(start, start + limit);
			const more = options.endless || start + limit < all.length;
			return { items, next: more ? String(start + limit) : null, prev: null };
		});
	}

	test('deleteList は uri + "*" を送らず本体を消し、読み直したピンから外す（ほかのピンと知らない欄は残す）', async () => {
		const { api, docs, service, saved, written } = setupLists();
		serveRange(api, [listA]);
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin(listB)]));
		await service.getPinnedLists('main');
		// 読んだあとに、ほかの端末で並びと欄が変わった。
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listB, { bar: 2 }), pin(listA), pin('cckv://con1self/added')]));
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('complete');
		const [removal, pins] = written();
		expect(removal).toMatchObject({ kind: 'delete', schema: schemas.delete, author: self, value: listA });
		expect(removal.key).toBeUndefined();
		expect(pins.value).toEqual([pin(listB, { bar: 2 }), pin('cckv://con1self/added')]);
		expect(saved.filter(operation => operation.status === 'complete').map(operation => operation.type)).toEqual(['list', 'pinned-lists']);
	});

	test('deleteList はピンに入っていなければピンを書かない', async () => {
		const { api, docs, service, written } = setupLists();
		serveRange(api, [listA]);
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listB)]));
		await service.deleteList('main', listA);
		expect(written()).toHaveLength(1);
		expect(written()[0].kind).toBe('delete');
	});

	test('deleteList は、範囲の消しがそのリストより広がりうる URI を書かずに断る', async () => {
		const { api, service } = setupLists();
		for (const uri of [
			pinsUri, `${pinsUri}/`, `${listA}/`, `${listA}*`, `${listA}/*`, `${listA}/child`, `${pinsUri}/*`, `${pinsUri}/..`, `${pinsUri}/%2F`,
			`${concrntProfileUri(other, 'main')}/lists/1700000000001`, `cckv://${self}/concrnt.world/emojipacks`, `cckv://${self}/concrnt.world/emojipacks/x`,
			concrntProfileUri(self, 'main'), `${listA}?x=1`, `${listA}#x`, `ccfs://${self}/concrnt.world/profiles/main/lists/1`, `https://example.com/lists/1`,
		]) {
			await expect(service.deleteList('main', uri), uri).rejects.toThrow();
		}
		// プロフィールが違う（work のピンを main のリストで書き換えない）。
		await expect(service.deleteList('work', listA)).rejects.toThrow();
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('id の頭が同じ兄弟のリストがあると、uri + "*" を送らず、子と本体だけを 1 つずつ消して兄弟に触れない', async () => {
		const { api, docs, service, written } = setupLists();
		const my = `${pinsUri}/my`;
		const sibling = `${pinsUri}/my-2`;
		const zero = `${my}0`;
		serveRange(api, [my, `${my}/c1`, `${my}/c2`, sibling, `${sibling}/c1`, zero]);
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(my), pin(sibling)]));
		const result = await service.deleteList('main', my);
		expect(result.status).toBe('complete');
		const removals = written().filter(document => document.kind === 'delete').map(document => document.value);
		expect(removals).toEqual([`${my}/c1`, `${my}/c2`, my]);
		expect(removals.some(value => String(value).includes('*') || String(value).startsWith(sibling) || value === zero)).toBe(false);
		expect(new Set(result.operation.steps.map(step => step.id)).size).toBe(3);
		expect(api.query).toHaveBeenCalledWith({ prefix: my, limit: 100 }, home, { cache: 'no-cache' });
		expect(api.queryAll).not.toHaveBeenCalled();
		// ピンは消したリストだけを外す。
		expect(written().at(-1)?.value).toEqual([pin(sibling)]);
	});

	test('兄弟が無くても uri + "*" は送らず、子と本体を 1 つずつ消す（protocol.ts が * の消しを断る。裁定 31）', async () => {
		const { api, service, written } = setupLists();
		serveRange(api, [listA, `${listA}/c1`, listB]);
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('complete');
		expect(written().filter(document => document.kind === 'delete').map(document => document.value)).toEqual([`${listA}/c1`, listA]);
		expect(result.operation.steps.map(step => step.id)).toEqual([`delete:${listA}/c1`, `delete:${listA}`]);
	});

	test('範囲を読めなければ、何も送らずに failed を返す', async () => {
		const { api, service, saved } = setupLists();
		api.query.mockRejectedValue(new Error('offline'));
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('failed');
		expect(api.commit).not.toHaveBeenCalled();
		expect(saved).toHaveLength(0);
	});

	test('2 頁目が読めず、兄弟がそこにいるときは、uri + "*" も 1 つずつの消しも送らない', async () => {
		const { api, service } = setupLists();
		const children = Array.from({ length: 120 }, (_, index) => `${listA}/c${index}`);
		serveRange(api, [listA, ...children, `${listA}0`], { failPages: [1] });
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('failed');
		expect(api.query.mock.calls.length).toBeGreaterThanOrEqual(2);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('全部の頁を next でたどって読み切ってから選ぶ（兄弟が 2 頁目にいても uri + "*" を送らない）', async () => {
		const { api, service, written } = setupLists();
		const children = Array.from({ length: 120 }, (_, index) => `${listA}/c${index}`);
		serveRange(api, [listA, ...children, `${listA}0`]);
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('complete');
		const removals = written().filter(document => document.kind === 'delete').map(document => document.value);
		expect(removals).toEqual([...children, listA]);
		expect(api.query.mock.calls.map(call => (call[0] as { until?: string }).until)).toEqual([undefined, '100']);
	});

	test('兄弟が無くても、範囲が 2 頁にわたるときは uri + "*" を送らず、子と本体を 1 つずつ消す（裁定 27）', async () => {
		const { api, service, written } = setupLists();
		const children = Array.from({ length: 120 }, (_, index) => `${listA}/c${index}`);
		serveRange(api, [listA, ...children]);
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('complete');
		const removals = written().filter(document => document.kind === 'delete').map(document => document.value);
		expect(removals).toEqual([...children, listA]);
		expect(api.query).toHaveBeenCalledTimes(2);
	});

	test('次の頁の位置が前と同じで止まったときは、読み切れたとみない（消えたとも、残っているともみない）', async () => {
		const { api, docs, service } = setupLists();
		serveRange(api, [listA, `${listA}/c1`]);
		docs.set(listA, record(listA, schemas.list, { name: '旧' }));
		api.commit.mockRejectedValueOnce(new Error('dropped'));
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('unknown');
		expect(result.operation.steps[0].id).toBe(`delete:${listA}/c1`);
		// 子の範囲は 1 頁目のあと、同じ位置を返し続ける（読み切れていない）。
		api.query.mockImplementation(async () => ({ items: [] as SignedDocument[], next: 'stuck', prev: null }));
		const checked = await service.resolveOperation(structuredClone(result.operation));
		expect(checked.status).toBe('unknown');
		expect(checked.operation.steps[0].state).toBe('unknown');
	});

	test('範囲の外の鍵の行が返ったときは、uri + "*" を送らず子と本体だけを消す', async () => {
		const { api, service, written } = setupLists();
		serveRange(api, [listA, `${listA}/c1`], { rows: [signed(record(listB, schemas.list, { name: 'B' }))] });
		await service.deleteList('main', listA);
		expect(written().filter(document => document.kind === 'delete').map(document => document.value)).toEqual([`${listA}/c1`, listA]);
	});

	test('読めない行があるときは、uri + "*" を送らず読めた子と本体だけを消す', async () => {
		const { api, service, written } = setupLists();
		serveRange(api, [listA, `${listA}/c1`], { rows: [{ cckv: '', ccfs: `ccfs://${other}/broken`, document: '{not json', proof: { type: 'fixture', signature: 'fixture' } } as SignedDocument] });
		await service.deleteList('main', listA);
		expect(written().filter(document => document.kind === 'delete').map(document => document.value)).toEqual([`${listA}/c1`, listA]);
	});

	test('頁の上限（50 頁）に達したら、何も送らずに failed を返す', async () => {
		const { api, service } = setupLists();
		serveRange(api, [listA], { endless: true });
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('failed');
		expect(api.query).toHaveBeenCalledTimes(50);
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('範囲に本体が見つからなければ、何も送らずに failed を返す', async () => {
		const { api, service } = setupLists();
		serveRange(api, [`${listA}/c1`]);
		const result = await service.deleteList('main', listA);
		expect(result.status).toBe('failed');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('updatePinnedListSettings はその項目だけを変え、ほかの項目とその項目の知らない欄を残す', async () => {
		const { docs, service, saved, written } = setupLists();
		docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA, { foo: 1, defaultProfile: 'work' }), pin(listB, { bar: 2 })]));
		const result = await service.updatePinnedListSettings('main', listA, { defaultPostHome: true, defaultPostTimelines: ['cckv://con1com/t'], excludeSelf: true, isIconTab: true });
		expect(result.status).toBe('complete');
		expect(written()[0].value).toEqual([
			{ uri: listA, defaultPostHome: true, defaultPostTimelines: ['cckv://con1com/t'], foo: 1, defaultProfile: 'work', excludeSelf: true, isIconTab: true },
			pin(listB, { bar: 2 }),
		]);
		expect(saved.at(-1)).toMatchObject({ type: 'pinned-lists', status: 'complete' });
	});

	describe('送った記録（list）の再開と確かめ', () => {
		test('未送信の直すは、ほかで中身が変わっていたら書かずに止め、元のままなら書く', async () => {
			const { api, docs, service, store } = setupLists();
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			const first = await service.updateList(listA, { name: '新' });
			const operation = structuredClone(first.operation);
			operation.status = 'failed';
			operation.steps.forEach(step => { step.state = 'prepared'; delete step.receipt; });
			api.commit.mockClear();
			await store.seed(operation);
			docs.set(listA, record(listA, schemas.list, { name: 'ほかの端末で変えた' }));
			expect((await service.retryOperation(structuredClone(operation))).status).toBe('cancelled');
			expect(api.commit).not.toHaveBeenCalled();
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			await store.seed(operation);
			expect((await service.retryOperation(structuredClone(operation))).status).toBe('complete');
			expect(api.commit).toHaveBeenCalledTimes(1);
		});

		test('未送信の直すは、ほかで消えていたら作り直さずに止める', async () => {
			const { api, docs, service, store } = setupLists();
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			const first = await service.updateList(listA, { name: '新' });
			const operation = structuredClone(first.operation);
			operation.steps.forEach(step => { step.state = 'prepared'; delete step.receipt; });
			api.commit.mockClear();
			await store.seed(operation);
			docs.delete(listA);
			expect((await service.retryOperation(operation)).status).toBe('cancelled');
			expect(api.commit).not.toHaveBeenCalled();
		});

		/** 裁定 31 より前の形の記録（範囲 uri + "*" の段が 1 つ）。いまの deleteList はこの段を作らないので、送った記録を書き換えて作る。 */
		async function legacyRangeRecord(made: ReturnType<typeof setupLists>, state: 'prepared' | 'unknown') {
			const { api, docs, service, store } = made;
			serveRange(api, [listA]);
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const first = await service.deleteList('main', listA);
			const operation = structuredClone(first.operation);
			operation.status = state === 'prepared' ? 'failed' : 'unknown';
			operation.steps = [{ ...operation.steps[0], id: 'delete', state, document: JSON.stringify({ ...JSON.parse(operation.steps[0].document), value: `${listA}*` }) }];
			delete operation.steps[0].receipt;
			api.commit.mockClear();
			await store.seed(operation);
			return operation;
		}

		test('未送信の範囲の消し（古い記録）は、リストが残っていれば送らずに記録を取り消す（* は必ず断られる。裁定 31）', async () => {
			const made = setupLists();
			const { api, docs, service, store } = made;
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin(listB)]));
			const operation = await legacyRangeRecord(made, 'prepared');
			const before = store.saved.length;
			const cancelled = await service.retryOperation(structuredClone(operation));
			expect(cancelled.status).toBe('cancelled');
			expect(cancelled.error).toBe('リストが変更されたため、もう一度削除してください。');
			expect(cancelled.operation.steps.map(step => step.id)).toEqual(['delete']);
			expect(api.commit).not.toHaveBeenCalled();
			// 古い記録を取り消しただけで、新しい記録は作らない。
			expect(store.saved.slice(before).map(item => [item.id, item.status])).toEqual([[operation.id, 'cancelled']]);
		});

		test('未送信の範囲の消し（古い記録）は、リストも子ももう無ければ送らずに済みにし、ピンを外す', async () => {
			const made = setupLists();
			const { api, docs, service, written } = made;
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(listA), pin(listB)]));
			const operation = await legacyRangeRecord(made, 'prepared');
			docs.delete(listA);
			serveRange(api, []);
			const retried = await service.retryOperation(structuredClone(operation));
			expect(retried.status).toBe('complete');
			expect(written().map(document => document.value)).toEqual([[pin(listB)]]);
		});

		test('未送信の 1 つずつの消しは、もう無い鍵を送らずに残りだけを消し、ピンも外す', async () => {
			const { api, docs, service, store, written } = setupLists();
			const my = `${pinsUri}/my`;
			serveRange(api, [my, `${my}/c1`, `${my}/c2`, `${my}-2`]);
			docs.set(my, record(my, schemas.list, { name: 'my' }));
			docs.set(pinsUri, record(pinsUri, schemas.pinnedLists, [pin(my)]));
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const first = await service.deleteList('main', my);
			const operation = structuredClone(first.operation);
			operation.status = 'failed';
			operation.steps.forEach(step => { step.state = 'prepared'; delete step.receipt; });
			api.commit.mockClear();
			await store.seed(operation);
			// c1 はほかで消えた。
			serveRange(api, [my, `${my}/c2`, `${my}-2`]);
			const retried = await service.retryOperation(structuredClone(operation));
			expect(retried.status).toBe('complete');
			expect(written().map(document => document.value)).toEqual([`${my}/c2`, my, []]);
		});

		test('送り直しでも、消すリストを確かめ直す（書き換えた記録の範囲は送らない）', async () => {
			const { api, docs, service } = setupLists();
			serveRange(api, [listA]);
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const first = await service.deleteList('main', listA);
			const operation = structuredClone(first.operation);
			operation.steps.forEach(step => {
				step.state = 'prepared';
				step.document = JSON.stringify({ ...JSON.parse(step.document), value: `${pinsUri}*` });
			});
			api.commit.mockClear();
			await expect(service.retryOperation(operation)).rejects.toThrow();
			expect(api.commit).not.toHaveBeenCalled();
		});

		test('送り直しで、1 つずつの段の値がそのリストの外（兄弟）に書き換わっていたら送らない', async () => {
			const { api, docs, service } = setupLists();
			const my = `${pinsUri}/my`;
			serveRange(api, [my, `${my}/c1`, `${my}-2`]);
			docs.set(my, record(my, schemas.list, { name: 'my' }));
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const first = await service.deleteList('main', my);
			for (const sibling of [`${my}-2`, `${my}-2/c1`]) {
				const operation = structuredClone(first.operation);
				operation.status = 'failed';
				operation.steps.forEach(step => { step.state = 'prepared'; delete step.receipt; });
				operation.steps[0].document = JSON.stringify({ ...JSON.parse(operation.steps[0].document), value: sibling });
				operation.steps[0].id = `delete:${sibling}`;
				api.commit.mockClear();
				await expect(service.retryOperation(operation), sibling).rejects.toThrow();
				expect(api.commit).not.toHaveBeenCalled();
			}
		});

		test('送ったか分からない 1 つずつの消しは、その鍵が無くなっていれば済みにする', async () => {
			const { api, service } = setupLists();
			const my = `${pinsUri}/my`;
			serveRange(api, [my, `${my}/c1`, `${my}-2`]);
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const result = await service.deleteList('main', my);
			expect(result.status).toBe('unknown');
			expect(result.operation.steps[0].id).toBe(`delete:${my}/c1`);
			// まだ残っていれば、消し直せるよう prepared に戻して failed にする（裁定 33）。
			const present = await service.resolveOperation(structuredClone(result.operation));
			expect(present.status).toBe('failed');
			expect(present.operation.steps.map(step => step.state)).toEqual(['prepared', 'prepared']);
			serveRange(api, [my, `${my}-2`]);
			expect((await service.resolveOperation(structuredClone(result.operation))).operation.steps[0].state).toBe('confirmed');
		});

		test('送ったか分からない本体の消しは、文書が無くなっていれば済み、残っていれば prepared に戻して failed にし、送り直せる（裁定 33）', async () => {
			const { api, docs, service, store, written } = setupLists();
			serveRange(api, [listA]);
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			api.commit.mockRejectedValueOnce(new Error('dropped'));
			const result = await service.deleteList('main', listA);
			expect(result.status).toBe('unknown');
			const gone = structuredClone(result.operation);
			docs.delete(listA);
			expect((await service.resolveOperation(structuredClone(gone))).status).toBe('complete');
			docs.set(listA, record(listA, schemas.list, { name: '旧' }));
			await store.seed(result.operation);
			const present = await service.resolveOperation(structuredClone(result.operation));
			expect(present.status).toBe('failed');
			expect(present.operation.steps[0].state).toBe('prepared');
			// 保存した記録も prepared・failed になり、「未送信の処理を続ける」で送り直せる。
			expect(store.saved.at(-1)).toMatchObject({ status: 'failed', steps: [{ state: 'prepared' }] });
			api.commit.mockClear();
			const retried = await service.retryOperation(structuredClone(present.operation));
			expect(retried.status).toBe('complete');
			expect(written().filter(document => document.kind === 'delete').map(document => document.value)).toEqual([listA]);
		});

		test('送ったか分からない範囲の消し（古い記録）は、リストと子が無くなっていれば済み、残っていれば prepared に戻す', async () => {
			const made = setupLists();
			const { api, docs, service } = made;
			const operation = await legacyRangeRecord(made, 'unknown');
			const present = await service.resolveOperation(structuredClone(operation));
			expect(present.status).toBe('failed');
			expect(present.operation.steps[0].state).toBe('prepared');
			docs.delete(listA);
			serveRange(api, []);
			expect((await service.resolveOperation(structuredClone(operation))).status).toBe('complete');
		});
	});
});

// 旗鯖fork: 本物のサーバーで、消えた投稿（resolve が 404）まで「取得できませんでした」に数えていた（ホームで 41 件。V1）。
describe('消えた投稿（404）は「取得できませんでした」に数えない', () => {
	const gone = `${concrntProfileUri(other, 'main')}/posts/gone`;
	const broken = `${concrntProfileUri(other, 'main')}/posts/broken`;

	/** gone は 404（ConcrntProtocolError('network', 404)）、broken は 500。名無しの読み直しも同じ答え。 */
	function withMissing() {
		const made = setup();
		const read = async (uri: string) => {
			if (uri === gone) throw new ConcrntProtocolError('network', 404);
			if (uri === broken) throw new ConcrntProtocolError('network', 500);
			const document = made.docs.get(uri);
			if (!document) throw new Error('missing');
			return structuredClone(document);
		};
		made.api.getDocument.mockImplementation(read);
		made.anonymous.getDocument.mockImplementation(read);
		return made;
	}

	test('TL：404 は黙って飛ばし、ほかの失敗は数える', async () => {
		const { api, service } = withMissing();
		api.getTimelineRanged.mockResolvedValue([{ href: original, timestamp: date }, { href: gone, timestamp: date }, { href: broken, timestamp: date }]);
		const page = await service.getTimeline('main');
		expect(page.items.map(item => item.uri)).toEqual([original]);
		expect(page.unavailable).toBe(1);
	});

	test('@concrnt/client の NotFoundError も 404 とみる', async () => {
		const { api, anonymous, service } = withMissing();
		const notFound = async (uri: string) => { throw new NotFoundError('missing', uri); };
		api.getDocument.mockImplementation(notFound);
		anonymous.getDocument.mockImplementation(notFound);
		api.getTimelineRanged.mockResolvedValue([{ href: gone, timestamp: date }]);
		expect((await service.getTimeline('main')).unavailable).toBe(0);
	});

	test('ユーザーの TL：404 は黙って飛ばし、ほかの失敗は数える', async () => {
		const { api, service } = withMissing();
		const prefix = `${concrntTimelineUri(other, 'main', 'home')}/`;
		api.query.mockResolvedValue({ items: [gone, broken, original].map((href, index) => signed(record(`${prefix}${index}`, schemas.reference, { href }, other), `ccfs://ref${index}`)), next: null, prev: null });
		const page = await service.getUserTimeline(other, 'main', 'posts');
		expect(page.items.map(item => item.uri)).toEqual([original]);
		expect(page.unavailable).toBe(1);
	});

	test('通知：参照の先が 404 なら黙って飛ばし、ほかの失敗は数える', async () => {
		const { api, service } = withMissing();
		const prefix = `${concrntTimelineUri(self, 'main', 'notify')}/`;
		api.query.mockResolvedValue({ items: [gone, broken].map((href, index) => signed(record(`${prefix}${index}`, schemas.reference, { href }), `ccfs://notify${index}`)), next: null, prev: null });
		const page = await service.getNotifications('main');
		expect(page.items).toEqual([]);
		expect(page.unavailable).toBe(1);
	});

	test('投稿の返信の一覧：404 は黙って飛ばし、ほかの失敗は数える', async () => {
		const { api, service } = withMissing();
		const association = (target: string) => signed({ kind: 'association', schema: schemas.replyAssociation, author: other, associate: original, value: { targetURI: target }, createdAt: date } as Document<unknown>, `ccfs://${other}/${encodeURIComponent(target)}`);
		api.getAssociations.mockResolvedValue({ items: [association(gone), association(broken)], next: null, prev: null });
		const page = await service.getAssociations(original, 'reply');
		expect(page.items).toEqual([]);
		expect(page.unavailable).toBe(1);
	});
});

// 本物の ConcrntApi を globalThis.fetch の作り物で動かす試しの共通。protocol.test.ts と同じ、公開の決まった試しの鍵。どのサーバーにもつながない。
const realMaster = '0'.repeat(63) + '1';
const realSubkey = '0'.repeat(63) + '2';
const realCcid = ComputeCCID(LoadKey(realMaster)!.publickey);
const realDomain = 'social.example';
const realEndpoints = {
	'net.concrnt.core.resolve': '/api/v2/resolve?uri={uri}', 'net.concrnt.core.query': '/api/v2/query{?prefix,since,until,limit,order}',
	'net.concrnt.core.commit': '/api/v2/commit', 'net.concrnt.core.associations': '/api/v2/associations{?uri,until,limit}',
	'net.concrnt.core.association-counts': '/api/v2/association-counts{?uri}', 'net.concrnt.world.register': '/api/v2/register',
	'net.concrnt.world.timeline.recent': '/api/v2/timeline/recent{?uris,until,limit}', 'net.concrnt.storage.presign': '/storage/presign',
};
const realDescriptor = { version: '2.0', domain: realDomain, csid: 'ccs1w508d6qejxtdg4y5r3zarvary0c5xw7kp9c78e', layer: 'test', endpoints: realEndpoints };
/** 主鍵で署名した自分の entity（ConcrntApi は送る前と送り先の解決にこれを読む）。 */
const realEntity: SignedDocument = (() => {
	const text = JSON.stringify({ ...record(`cckv://${realCcid}`, 'https://schema.concrnt.net/entity.json', { domain: realDomain, alias: '', alias_proof_type: '' }, realCcid), kind: 'entity' });
	return { cckv: `cckv://${realCcid}`, ccfs: `ccfs://${realCcid}/concrnt/entity`, document: text, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(realMaster, text) } };
})();

function realJson(value: unknown, status = 200): Response {
	return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

function realApi() {
	return createConcrntApi(parseConcrntSubkey(`concrnt-subkey ${realSubkey} ${realCcid}@${realDomain}`));
}

/**
 * 本物の ConcrntApi（protocol.ts）の commit を通して送る試し。送る前の検査（kind・鍵の持ち主・* の消しの拒みなど）も、
 * requestJSON と答えの確かめも本物のまま動かし、globalThis.fetch（サーバー）だけを作り物にする。
 * 前の試しは api.commit を何でも受ける作り物にしていて、本物のサーバーで必ず断られる uri + "*" を見落とした（V7）。
 * そのあとも答えを送った文書のまま返す作り物にしていて、消した記録で答える本物のサーバーで「結果不明」になるのを見落とした（W1）。
 */
describe('本物の ConcrntApi.commit の検査を通したリストの削除', () => {
	const ccid = realCcid;
	const domain = realDomain;
	const json = realJson;
	const lists = `${concrntProfileUri(ccid, 'main')}/lists`;
	const list = `${lists}/1700000000001`;

	afterEach(() => { vi.unstubAllGlobals(); });

	/** サーバーが持つ記録の署名つき文書（サブキーの署名の形。中身の署名はここでは確かめない）。 */
	const stored = (key: string): SignedDocument => ({
		cckv: key, ccfs: `ccfs://${ccid}/concrnt/${encodeURIComponent(key)}`,
		document: JSON.stringify(record(key, schemas.list, { name: key }, ccid)),
		proof: { type: 'concrnt-ecrecover-subkey', signature: 'f'.repeat(130), key: `cckv://${ccid}/keys/cck1fixture` },
	});

	/**
	 * 本物の ConcrntApi を、globalThis.fetch だけを作り物にして動かす（requestJSON・commit の検査・答えの確かめは本物のまま）。
	 * 作り物のサーバーは、本物のサーバー（conc.tolehata.net）で確かめた答え方をまねる（W1）：
	 * - delete の commit は 200 で、送った delete の文書ではなく、消した記録の署名つき文書を返す。
	 * - record の commit は 200 で、送った文書をそのまま返す。
	 * drop は「サーバーでは効いたが、答えが届かなかった」回（fetch が TypeError）。
	 */
	function setupReal(keys: string[]) {
		const real = realApi();
		const store = strictOperationStore();
		const docs = new Map<string, Document<unknown>>([[lists, record(lists, schemas.pinnedLists, [{ uri: list, defaultPostHome: true, defaultPostTimelines: [] }], ccid)]]);
		const present = new Set(keys);
		const sent: Document<unknown>[] = [];
		const drop = new Set<string>();
		const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
			const url = new URL(String(input));
			if (url.hostname !== domain) throw new TypeError('Failed to fetch');
			if (url.pathname === '/.well-known/concrnt') return json(realDescriptor);
			if (url.pathname === '/api/v2/resolve' && url.searchParams.get('uri') === `cckv://${ccid}`) return json(realEntity);
			if (url.pathname === '/api/v2/commit' && init?.method === 'POST') {
				const body = JSON.parse(String(init.body)) as { document: string; proof: unknown };
				const document = JSON.parse(body.document) as Document<unknown>;
				sent.push(document);
				if (document.kind === 'delete') {
					const value = String(document.value);
					if (!present.has(value)) return json({ error: 'not found' }, 404);
					present.delete(value);
					docs.delete(value);
					if (drop.delete(value)) throw new TypeError('Failed to fetch');
					return json(stored(value));
				}
				if (document.kind === 'record' && document.key) docs.set(document.key, document);
				return json({ cckv: document.key ?? '', ccfs: `ccfs://${ccid}/concrnt/receipt${sent.length}`, document: body.document, proof: body.proof });
			}
			return json({ error: 'not found' }, 404);
		});
		vi.stubGlobal('fetch', fetcher);
		const api = {
			cache: {},
			getDocument: vi.fn(async (uri: string) => {
				const document = docs.get(uri) ?? (present.has(uri) ? record(uri, schemas.list, { name: uri }, ccid) : undefined);
				if (!document) throw Object.assign(new Error('nf'), { code: 'network', status: 404 });
				return structuredClone(document);
			}),
			query: vi.fn(async (query: unknown) => {
				const { prefix = '' } = query as { prefix?: string };
				return { items: [...present].filter(key => key.startsWith(prefix)).map(key => signed(record(key, schemas.list, { name: key }, ccid))), next: null, prev: null };
			}),
			queryAll: vi.fn(async () => [] as SignedDocument[]),
			commit: vi.fn((document: Document<unknown>, target?: string) => real.commit(document, target)),
		};
		const service = new ConcrntService(api as unknown as Api, ccid, domain, { onOperation: store.onOperation });
		return { real, api, service, store, sent, present, drop, fetcher };
	}

	test('本物の検査は uri + "*" の消しを送る前に断る（いまの決まりの確かめ）', async () => {
		const { real, sent } = setupReal([list]);
		await expect(real.commit({ kind: 'delete', author: ccid, schema: schemas.delete, value: `${list}*`, createdAt: date })).rejects.toMatchObject({ code: 'invalid-input' });
		expect(sent).toHaveLength(0);
	});

	test('リストを消すと、子と本体が 1 つずつ本物の検査を通って送られ、complete になる。兄弟は送らない（V7・裁定 31）', async () => {
		const sibling = `${list}0`;
		const { service, sent, present } = setupReal([list, `${list}/c1`, `${list}/c2`, sibling, `${sibling}/c1`]);
		const result = await service.deleteList('main', list);
		expect(result.status).toBe('complete');
		expect(result.pinError).toBeUndefined();
		expect(sent.filter(document => document.kind === 'delete').map(document => document.value)).toEqual([`${list}/c1`, `${list}/c2`, list]);
		expect(sent.some(document => String(document.value).includes('*'))).toBe(false);
		expect([...present]).toEqual([sibling, `${sibling}/c1`]);
		// ピンから外した記録も本物の検査を通った。
		expect(sent.at(-1)).toMatchObject({ kind: 'record', key: lists, value: [] });
	});

	test('子の無いリストも、本体だけを送って complete になる', async () => {
		const { service, sent } = setupReal([list]);
		expect((await service.deleteList('main', list)).status).toBe('complete');
		expect(sent.filter(document => document.kind === 'delete').map(document => document.value)).toEqual([list]);
	});

	test('送る前の拒み（ConcrntApi の auth・invalid-input）は、段を prepared に戻して failed にし、結果不明にしない（V8・裁定 32）', async () => {
		for (const code of ['auth', 'invalid-input'] as const) {
			const { real, service, store, sent } = setupReal([list, `${list}/c1`]);
			// readOwnEntity は ConcrntApi.commit が送る前に読む自分の entity（読めない・合わないときは送らずに投げる）。
			vi.spyOn(real, 'readOwnEntity').mockRejectedValueOnce(new ConcrntProtocolError(code));
			const result = await service.deleteList('main', list);
			expect(result.status, code).toBe('failed');
			expect(result.operation.steps.map(step => step.state), code).toEqual(['prepared', 'prepared']);
			expect(sent, code).toHaveLength(0);
			// 保存した記録も prepared・failed（「未送信の処理を続ける」で送り直せる）。
			expect(store.saved.at(-1), code).toMatchObject({ status: 'failed', steps: [{ state: 'prepared' }, { state: 'prepared' }] });
			const retried = await service.retryOperation(structuredClone(store.saved.at(-1)!));
			expect(retried.status, code).toBe('complete');
			expect(sent.filter(document => document.kind === 'delete').map(document => document.value), code).toEqual([`${list}/c1`, list]);
		}
	});

	test('送ったあとの失敗（network など）は、今どおり結果不明にする', async () => {
		const { real, service } = setupReal([list]);
		vi.spyOn(real, 'fetchHost').mockRejectedValueOnce(new ConcrntProtocolError('network', 502));
		const result = await service.deleteList('main', list);
		expect(result.status).toBe('unknown');
		expect(result.operation.steps[0].state).toBe('unknown');
	});

	const pinsSent = (sent: Document<unknown>[]) => sent.filter(document => document.kind === 'record' && document.key === lists);

	test('サーバーが消した記録の署名つき文書で答えても、complete になりピンから外す（W1・裁定 36）', async () => {
		const { service, sent, present, store } = setupReal([list, `${list}/c1`]);
		const result = await service.deleteList('main', list);
		expect(result.status).toBe('complete');
		expect(result.error).toBeUndefined();
		expect(result.pinError).toBeUndefined();
		expect(result.operation.steps.map(step => step.state)).toEqual(['confirmed', 'confirmed']);
		expect([...present]).toEqual([]);
		expect(pinsSent(sent).map(document => document.value)).toEqual([[]]);
		expect(store.saved.filter(operation => operation.status === 'complete').map(operation => operation.type)).toEqual(['list', 'pinned-lists']);
	});

	test('答えが届かず結果不明になった本体の消しは、結果の確認でリストが消えていれば complete になり、ピンから外す（W1）', async () => {
		const { service, sent, drop } = setupReal([list]);
		drop.add(list);
		const result = await service.deleteList('main', list);
		expect(result.status).toBe('unknown');
		expect(pinsSent(sent)).toHaveLength(0);
		const checked = await service.resolveOperation(structuredClone(result.operation));
		expect(checked.status).toBe('complete');
		expect(checked.operation.steps.map(step => step.state)).toEqual(['confirmed']);
		expect((checked as { pinError?: string }).pinError).toBeUndefined();
		expect(pinsSent(sent).map(document => document.value)).toEqual([[]]);
	});

	test('子の消しで結果不明になった記録は、結果の確認のあと「未送信の処理を続ける」で本体まで消し、ピンから外す（W1・service の retryOperation の道）', async () => {
		const { service, sent, drop, present } = setupReal([list, `${list}/c1`]);
		drop.add(`${list}/c1`);
		const result = await service.deleteList('main', list);
		expect(result.status).toBe('unknown');
		const checked = await service.resolveOperation(structuredClone(result.operation));
		expect(checked.status).toBe('partial');
		expect(checked.operation.steps.map(step => step.state)).toEqual(['confirmed', 'prepared']);
		expect(pinsSent(sent)).toHaveLength(0);
		const retried = await service.retryOperation(structuredClone(checked.operation));
		expect(retried.status).toBe('complete');
		expect((retried as { pinError?: string }).pinError).toBeUndefined();
		expect([...present]).toEqual([]);
		expect(pinsSent(sent).map(document => document.value)).toEqual([[]]);
	});
});

/**
 * 本物のサーバーは、TL の行の href（タイムラインの項目の鍵。schema は reference.json）の resolve に、
 * 同じオリジンの resolve（uri が本当の投稿）への転送で答える。転送を拒んでいたので、ホームの多くの投稿が「取得できませんでした」になっていた（W2）。
 * 本物の ConcrntApi と ConcrntService を、globalThis.fetch（ブラウザの転送のふるまいも含む）だけを作り物にして動かす。
 */
describe('TL の参照の項目を同じサーバーの転送で読む（W2・裁定 37・38）', () => {
	const ccid = realCcid;
	const domain = realDomain;
	const json = realJson;
	const timeline = concrntTimelineUri(ccid, 'main', 'home');
	const item = (id: string) => `cckv://${ccid}/concrnt.world/profiles/main/home-timeline/${id}`;
	const post = (id: string) => `${concrntProfileUri(ccid, 'main')}/posts/${id}`;
	const resolveUrl = (uri: string, origin = `https://${domain}`) => `${origin}/api/v2/resolve?uri=${encodeURIComponent(uri)}`;

	afterEach(() => { vi.unstubAllGlobals(); });

	/** 項目の鍵 → 転送の先（最後の URL）と、その答えの投稿の鍵。 */
	function setupRedirects(rows: { item: string; final: string; post: string }[]) {
		const posted = (key: string): SignedDocument => {
			const text = JSON.stringify({ ...record(key, schemas.markdown, { body: `本文 ${key.split('/').at(-1)}` }, ccid), distributes: [timeline] });
			return { cckv: key, ccfs: `ccfs://${ccid}/concrnt/${encodeURIComponent(key)}`, document: text, proof: { type: 'concrnt-ecrecover-subkey', signature: 'f'.repeat(130), key: `cckv://${ccid}/keys/cck1fixture` } };
		};
		const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
			const url = new URL(String(input));
			if (url.hostname !== domain) throw new TypeError('Failed to fetch');
			if (url.pathname === '/.well-known/concrnt') return json(realDescriptor);
			if (url.pathname === '/api/v2/timeline/recent') return json(rows.map((row, index) => ({ href: row.item, timestamp: new Date(date.getTime() - index * 1000).toISOString() })));
			if (url.pathname === '/api/v2/association-counts') return json({});
			if (url.pathname === '/api/v2/associations') return json({ items: [], next: null, prev: null });
			if (url.pathname === '/api/v2/resolve') {
				const uri = url.searchParams.get('uri');
				if (uri === `cckv://${ccid}`) return json(realEntity);
				const row = rows.find(candidate => candidate.item === uri);
				if (row) {
					// ブラウザは redirect: 'error' なら転送の前で TypeError（Failed to fetch）、'follow' なら最後の答えに redirected と url を付ける。
					if (init?.redirect !== 'follow') throw new TypeError('Failed to fetch');
					const response = json(posted(row.post));
					Object.defineProperty(response, 'redirected', { value: true });
					Object.defineProperty(response, 'url', { value: row.final });
					return response;
				}
				if (rows.some(candidate => candidate.post === uri)) return json(posted(uri!));
			}
			return json({ error: 'not found' }, 404);
		});
		vi.stubGlobal('fetch', fetcher);
		const api = realApi();
		const service = new ConcrntService(api, ccid, domain);
		return { api, service, fetcher };
	}

	const counted = (fetcher: ReturnType<typeof vi.fn>, path: string) => fetcher.mock.calls
		.map(([input]) => new URL(String(input))).filter(url => url.pathname === path).map(url => url.searchParams.get('uri'));

	test('参照の項目は同じオリジンの転送で投稿が返り、TL に出る。投稿の uri は投稿の鍵で、数やリアクションもその鍵で読む', async () => {
		const { service, fetcher } = setupRedirects([{ item: item('a'), final: resolveUrl(post('a')), post: post('a') }]);
		const page = await service.getTimeline('main');
		expect(page.unavailable).toBe(0);
		expect(page.items.map(message => message.uri)).toEqual([post('a')]);
		expect(page.items[0]).toMatchObject({ key: post('a'), body: '本文 a', kind: 'markdown' });
		expect(counted(fetcher, '/api/v2/association-counts')).toEqual([post('a'), post('a')]);
		expect(counted(fetcher, '/api/v2/associations').every(uri => uri === post('a'))).toBe(true);
	});

	test('別のオリジンへの転送は拒み、読めない投稿に数える', async () => {
		const { service } = setupRedirects([
			{ item: item('a'), final: resolveUrl(post('a')), post: post('a') },
			{ item: item('b'), final: resolveUrl(post('b'), 'https://other.example'), post: post('b') },
		]);
		const page = await service.getTimeline('main');
		expect(page.items.map(message => message.uri)).toEqual([post('a')]);
		expect(page.unavailable).toBe(1);
	});

	test('2 つの項目が同じ投稿を指すときは、TL に 1 つだけ出す', async () => {
		const { service } = setupRedirects([
			{ item: item('a'), final: resolveUrl(post('a')), post: post('a') },
			{ item: item('a2'), final: resolveUrl(post('a')), post: post('a') },
			{ item: item('b'), final: resolveUrl(post('b')), post: post('b') },
		]);
		const page = await service.getTimeline('main');
		expect(page.unavailable).toBe(0);
		expect(page.items.map(message => message.uri)).toEqual([post('a'), post('b')]);
	});

	test('投稿の uri を直に読んだときは、今どおりその uri のまま', async () => {
		const { service } = setupRedirects([{ item: item('a'), final: resolveUrl(post('a')), post: post('a') }]);
		expect((await service.getMessage(post('a'))).uri).toBe(post('a'));
		expect((await service.getMessage(item('a'))).uri).toBe(post('a'));
	});
});

describe('同時投稿と写しの削除（計画 B Task 5）', () => {
	test('format: mfm は MFM の型で、本文だけを value に入れる（emojis・flag が無い）', async () => {
		const { api, service } = setup();
		const result = await service.publish({ profile: 'main', body: '$[tada a]', format: 'mfm', visibility: 'public', postHome: true });
		expect(result.status).toBe('complete');
		const document = api.commit.mock.calls[0]![0];
		expect(document.schema).toBe(schemas.mfm);
		expect(document.value).toEqual({ body: '$[tada a]' });
	});

	test('画像付きは、いまどおり media の型', async () => {
		const { api, service } = setup();
		await service.publish({ profile: 'main', body: 'x', media: [{ url: 'https://cdn.example/a.png', type: 'image/png' }], visibility: 'public', postHome: true });
		expect(api.commit.mock.calls[0]![0].schema).toBe(schemas.media);
	});

	test('既定は markdown のまま', async () => {
		const { api, service } = setup();
		await service.publish({ profile: 'main', body: 'x', visibility: 'public', postHome: true });
		expect(api.commit.mock.calls[0]![0].schema).toBe(schemas.markdown);
	});

	test('key と createdAt を渡すと、文書の key・createdAt がその値になる', async () => {
		const { api, service } = setup();
		const key = `${concrntProfileUri(self, 'main')}/posts/fixedkey`;
		await service.publish({ profile: 'main', body: 'x', visibility: 'public', postHome: true, key, createdAt: '2026-01-02T03:04:05.000Z' });
		const document = api.commit.mock.calls[0]![0];
		expect(document.key).toBe(key);
		expect(new Date(document.createdAt as unknown as string).toISOString()).toBe('2026-01-02T03:04:05.000Z');
	});

	test('newPostKey は publish と同じ形の鍵', () => {
		const { service } = setup();
		const key = service.newPostKey('work');
		expect(key.startsWith(`${concrntProfileUri(self, 'work')}/posts/`)).toBe(true);
		expect(service.newPostKey('work')).not.toBe(key);
	});

	test('deleteMessage の 1 段目は持ち主のサーバーへ送る delete で、* を含まない', async () => {
		const { api, service } = setup();
		const messageUri = `${concrntProfileUri(self, 'work')}/posts/abc`;
		const result = await service.deleteMessage({ messageUri, mediaUris: [] });
		expect(result.status).toBe('complete');
		expect(result.operation.type).toBe('delete-post');
		expect(result.operation.profile).toBe('work');
		expect(api.commit).toHaveBeenCalledTimes(1);
		expect(api.commit.mock.calls[0]![0]).toMatchObject({ kind: 'delete', schema: schemas.delete, author: self, value: messageUri });
		expect(api.commit.mock.calls[0]![1]).toBe(home);
		expect(messageUri).not.toContain('*');
	});

	test('deleteMessage は * を含む・自分のでない・投稿の鍵でない URI を、署名する前に断る', async () => {
		const { api, service } = setup();
		for (const messageUri of [
			`${concrntProfileUri(self, 'main')}/posts/*`,
			`${concrntProfileUri(other, 'main')}/posts/a`,
			concrntProfileUri(self, 'main'),
			`${concrntProfileUri(self, 'main')}/lists/a`,
			`${concrntProfileUri(self, 'main')}/posts/a/b`,
			`${concrntProfileUri(self, 'main')}/posts/`,
			`cckv://${self}/concrnt.world/emojipacks/a`,
			`ccfs://${self}/posts/a`,
		]) await expect(service.deleteMessage({ messageUri, mediaUris: [] }), messageUri).rejects.toThrow('同時投稿した投稿ではない');
		expect(api.commit).not.toHaveBeenCalled();
	});

	test('concrntOwnPostProfile は、その ccid の投稿の鍵のときだけプロフィール名を返す', () => {
		expect(concrntOwnPostProfile(self, `${concrntProfileUri(self, 'work')}/posts/abc123`)).toBe('work');
		expect(concrntOwnPostProfile(self, newConcrntPostKey(self, 'main'))).toBe('main');
		expect(concrntOwnPostProfile(other, `${concrntProfileUri(self, 'main')}/posts/abc`)).toBeNull();
		expect(concrntOwnPostProfile(self, `${concrntProfileUri(self, 'main')}/posts/ABC`)).toBeNull();
		expect(concrntOwnPostProfile(self, `cckv://${self}/concrnt.world/profiles/../posts/abc`)).toBeNull();
		expect(concrntOwnPostProfile('', 'cckv:///concrnt.world/profiles/main/posts/abc')).toBeNull();
	});

	test('結果不明の delete-post は、記録が消えていれば確かめられたことになる。まだ在れば送り直せる', async () => {
		const { api, service } = setup();
		const messageUri = `${concrntProfileUri(self, 'main')}/posts/abc`;
		api.commit.mockRejectedValueOnce(new Error('timeout'));
		const unknown = await service.deleteMessage({ messageUri, mediaUris: [] });
		expect(unknown.status).toBe('unknown');
		api.getResource.mockRejectedValueOnce(new NotFoundError('missing', messageUri));
		const settled = await service.resolveOperation(unknown.operation);
		expect(settled.status).toBe('complete');

		api.commit.mockRejectedValueOnce(new Error('timeout'));
		const again = await service.deleteMessage({ messageUri, mediaUris: [] });
		api.getResource.mockResolvedValueOnce(signed(record(messageUri, schemas.markdown, { body: 'x' })));
		const present = await service.resolveOperation(again.operation);
		expect(present.operation.steps[0]!.state).toBe('prepared');
		const retried = await service.retryOperation(present.operation);
		expect(retried.status).toBe('complete');
	});

	test('サーバーが 400 で断った（検証の誤り。7 日より古い時刻など）投稿・削除は、段を prepared に戻して failed にし、結果不明にしない（裁定 P18）', async () => {
		// コンカレのサーバーの commit は、文書を読めない・検証の誤り（createdAt が MaxBackdate の 7 日より古いなど）を 400 で答え、何も書かない。
		const refused = () => new ConcrntProtocolError('network', 400);
		const { api, service } = setup();
		api.commit.mockRejectedValueOnce(refused());
		const posted = await service.publish({ profile: 'main', body: 'x', format: 'mfm', visibility: 'inherit', postHome: true });
		expect(posted.status).toBe('failed');
		expect(posted.offline).toBeUndefined();
		expect(posted.operation.steps.every(step => step.state === 'prepared')).toBe(true);

		const messageUri = `${concrntProfileUri(self, 'main')}/posts/abc`;
		api.commit.mockRejectedValueOnce(refused());
		const deleted = await service.deleteMessage({ messageUri, mediaUris: [] });
		expect(deleted.status).toBe('failed');
		expect(deleted.operation.steps[0]!.state).toBe('prepared');
		// 400 でない 4xx（409 など）は、今どおり結果不明にする（書いたかどうか分からない）。
		api.commit.mockRejectedValueOnce(new ConcrntProtocolError('network', 409));
		expect((await service.deleteMessage({ messageUri, mediaUris: [] })).status).toBe('unknown');
	});

	test('isConcrntOffline', () => {
		expect(isConcrntOffline(new ServerOfflineError('a.example'))).toBe(true);
		expect(isConcrntOffline(new TypeError('Failed to fetch'))).toBe(false);
		expect(isConcrntOffline({ status: 503 })).toBe(true);
		expect(isConcrntOffline(new ConcrntProtocolError('network', 503))).toBe(true);
		expect(isConcrntOffline({ status: 404 })).toBe(false);
		expect(isConcrntOffline(new ConcrntProtocolError('network', 404))).toBe(false);
		expect(isConcrntOffline(new ConcrntProtocolError('network', undefined, undefined, undefined, 'unreachable'))).toBe(true);
		expect(isConcrntOffline(new ConcrntProtocolError('network', undefined, undefined, undefined, 'timeout'))).toBe(false);
		expect(isConcrntOffline(new ConcrntProtocolError('network'))).toBe(false);
		expect(isConcrntOffline(new ConcrntProtocolError('auth', 403))).toBe(false);
		expect(isConcrntOffline(new Error('timeout'))).toBe(false);
		expect(isConcrntOffline(null)).toBe(false);
	});
});

describe('送る段がつながらなかったことを結果に載せる（計画 B 裁定 P12）', () => {
	test.each([
		['届かない（unreachable）', new ConcrntProtocolError('network', undefined, undefined, undefined, 'unreachable')],
		['5xx', new ConcrntProtocolError('network', 503)],
		['ServerOfflineError', new ServerOfflineError(home)],
	])('%s は結果不明で offline: true', async (_label, failure) => {
		const { api, service } = setup();
		api.commit.mockRejectedValueOnce(failure);
		const result = await service.publish({ profile: 'main', body: 'x', format: 'mfm', visibility: 'inherit', postHome: true });
		expect(result.status).toBe('unknown');
		expect(result.offline).toBe(true);
		// 画面に出す字には原因を載せない。
		expect(result.error).not.toMatch(/unreachable|503|offline/i);
	});

	test.each([
		['時間切れ（timeout）', new ConcrntProtocolError('network', undefined, undefined, undefined, 'timeout')],
		['ほかの誤り', new Error('broken')],
	])('%s は結果不明のままで offline を付けない', async (_label, failure) => {
		const { api, service } = setup();
		api.commit.mockRejectedValueOnce(failure);
		const result = await service.publish({ profile: 'main', body: 'x', format: 'mfm', visibility: 'inherit', postHome: true });
		expect(result.status).toBe('unknown');
		expect(result.offline).toBeUndefined();
	});

	test('送る前に断られた（invalid-input）ときは failed で offline を付けない', async () => {
		const { api, service } = setup();
		api.commit.mockRejectedValueOnce(new ConcrntProtocolError('invalid-input', 400));
		const result = await service.publish({ profile: 'main', body: 'x', format: 'mfm', visibility: 'inherit', postHome: true });
		expect(result.status).toBe('failed');
		expect(result.offline).toBeUndefined();
	});

	test('送れたときは offline を付けない', async () => {
		const { service } = setup();
		const result = await service.publish({ profile: 'main', body: 'x', format: 'mfm', visibility: 'inherit', postHome: true });
		expect(result.status).toBe('complete');
		expect(result.offline).toBeUndefined();
	});
});
