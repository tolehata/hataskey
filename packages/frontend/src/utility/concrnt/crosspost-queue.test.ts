/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { reactive } from 'vue';
import type { Api, Document, SignedDocument } from '@concrnt/client';
import { ConcrntStorage } from './storage.js';
import { ConcrntProtocolError } from './protocol.js';
import type { ConcrntStorageBackend } from './storage.js';
import type { ConcrntCrosspostPlan } from './crosspost.js';
import type { ConcrntOperation, ConcrntPostInput, ConcrntPublishResult } from './types.js';
import { i18n } from '@/i18n.js';

const account = 'hataskey.example/alice';
const ccid = `con1${'a'.repeat(38)}`;
const otherCcid = `con1${'b'.repeat(38)}`;
const domain = 'social.example';

type State = {
	status: string;
	currentOwner: string | null;
	connection: { ccid: string; ckid: string; domain: string } | null;
	operations: ConcrntOperation[];
};

const fixtures = vi.hoisted(() => ({
	api: vi.fn(),
	toast: vi.fn(),
	recheck: vi.fn(),
	state: null as unknown as State,
	storage: null as unknown as ConcrntStorage,
	client: null as unknown as Client,
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (endpoint: string, data: unknown) => fixtures.api(endpoint, data) }));
vi.mock('@/os.js', () => ({ toast: (...args: unknown[]) => fixtures.toast(...args) }));
vi.mock('./runtime.js', () => ({
	get concrntState() { return fixtures.state; },
	initializeConcrnt: async () => {},
	recheckConcrnt: () => fixtures.recheck(),
	runConcrntAction: async <T>(action: (client: unknown) => Promise<T>) => {
		if (fixtures.state.status !== 'connected') throw new Error('not connected');
		return action(fixtures.client);
	},
	withConcrntQueueStore: async <T>(work: (store: ConcrntStorage, owner: string, ccid: string) => Promise<T>) => {
		const connected = fixtures.state.connection;
		if (!connected) throw new Error('no connection');
		const result = await work(fixtures.storage, account, connected.ccid);
		fixtures.state.operations = await fixtures.storage.loadOperations(account, connected.ccid);
		return result;
	},
}));

function memory(): ConcrntStorage {
	const values = new Map<string, unknown>();
	const backend: ConcrntStorageBackend = {
		get: async <T>(key: string) => structuredClone(values.get(key)) as T | undefined,
		set: async (key: string, value: unknown) => { values.set(key, structuredClone(value)); },
		delete: async key => { values.delete(key); },
		keys: async () => [...values.keys()],
		clear: async () => { values.clear(); },
	};
	return new ConcrntStorage(backend);
}

let sequence = 0;

async function published(input: ConcrntPostInput, status: ConcrntOperation['status'] = 'complete'): Promise<ConcrntPublishResult> {
	const operation: ConcrntOperation = {
		version: 1, id: `post-${++sequence}`, ccid, domain, profile: input.profile, createdAt: new Date().toISOString(), type: 'post', status, visibility: 'inherit',
		steps: [{ id: 'record', domain, document: JSON.stringify({ kind: 'record', key: input.key, author: ccid }), state: status === 'complete' ? 'confirmed' : status === 'failed' ? 'prepared' : 'unknown' }],
	};
	// 本物の ConcrntService と同じく、送った記録は端末に残る。
	await fixtures.storage.saveOperation(account, operation, { create: true });
	return { status, operation, messageUri: input.key, ...(status === 'complete' ? {} : { error: 'Request failed' }) };
}

type Client = ReturnType<typeof client>;

/**
 * 本物の ConcrntService を、コンカレの API（commit・getResource）だけを偽物にして使う（裁定 P12。publish は投げずに結果を返す）。
 * landed は、サーバーに届いた記録（commit が答えを返す前に落ちても、届いていれば読める）。
 */
async function realClient() {
	// vi.resetModules のあとの service.js と同じ protocol.js の誤りでないと、instanceof で見分けられない。
	const { ConcrntService } = await import('./service.js');
	const { ConcrntProtocolError: ProtocolError } = await import('./protocol.js');
	const landed = new Map<string, SignedDocument>();
	const api = {
		cache: {},
		getServerOnlineStatus: vi.fn(async (_host: string) => true),
		commit: vi.fn(async (document: Document<unknown>, _domain?: string) => {
			const receipt: SignedDocument = { cckv: document.key ?? '', ccfs: `ccfs://${ccid}/receipt`, document: JSON.stringify(document), proof: { type: 'fixture', signature: 'fixture' } };
			if (document.key) landed.set(document.key, receipt);
			return receipt;
		}),
		getResource: vi.fn(async (uri: string, _domain?: string, _options?: unknown) => {
			const found = landed.get(uri);
			if (!found) throw new Error('not found');
			return found;
		}),
	};
	const service = new ConcrntService(api as unknown as Api, ccid, domain, {
		anonymousApi: { cache: {} } as unknown as Api,
		onOperation: (operation, options) => fixtures.storage.saveOperation(account, operation, options),
	});
	fixtures.client = service as unknown as Client;
	return {
		api, landed,
		unreachable: () => new ProtocolError('network', undefined, undefined, undefined, 'unreachable'),
		timedOut: () => new ProtocolError('network', undefined, undefined, undefined, 'timeout'),
	};
}

function client() {
	let uploaded = 0;
	return {
		ccid, domain,
		api: { getServerOnlineStatus: vi.fn(async (_host: string) => true) },
		publish: vi.fn((input: ConcrntPostInput) => published(input)),
		deleteMessage: vi.fn(async (_input: { messageUri: string; mediaUris: string[]; domain?: string }): Promise<ConcrntPublishResult> => {
			const operation: ConcrntOperation = { version: 1, id: `delete-${++sequence}`, ccid, domain, profile: 'main', createdAt: new Date().toISOString(), type: 'delete-post', status: 'complete', steps: [{ id: 'delete', domain, document: JSON.stringify({ kind: 'delete', value: _input.messageUri, author: ccid }), state: 'confirmed' }] };
			await fixtures.storage.saveOperation(account, operation, { create: true });
			return { status: 'complete', operation };
		}),
		resolveOperation: vi.fn(async (operation: ConcrntOperation): Promise<ConcrntPublishResult> => ({ status: operation.status, operation })),
		retryOperation: vi.fn(async (operation: ConcrntOperation): Promise<ConcrntPublishResult> => ({ status: operation.status, operation })),
		prepareImageUpload: vi.fn(async (file: File) => ({ uploadUrl: 'https://upload.social.example/put', fileUrl: `https://files.social.example/${file.size}`, contentType: file.type, sha256: 'x', size: file.size })),
		uploadPreparedImage: vi.fn(async (file: File) => ({ url: `https://files.social.example/image-${++uploaded}`, type: file.type, alt: file.name })),
	};
}

const noteCreatedAt = '2026-12-14T00:00:00.000Z';

function note(patch: Record<string, unknown> = {}) {
	return {
		id: 'note1', createdAt: noteCreatedAt, updatedAt: null, text: 'こんにちは', cw: null, visibility: 'public', localOnly: false, channelId: null,
		userId: 'alice', files: [] as unknown[], ...patch,
	};
}

const mfmPlan: Extract<ConcrntCrosspostPlan, { send: true }> = { send: true, schema: 'mfm', body: 'こんにちは', images: [], warnings: [] };
const target = { profile: 'main', postHome: true, destinations: [] as string[] };
const copy = i18n.ts._hata._concrnt._queue;

let currentNote: ReturnType<typeof note> | null;
let pending: Record<string, unknown>[];
let hataskeyUp: boolean;
let locks: { held: boolean; request: ReturnType<typeof vi.fn> } | undefined;

function row(patch: Record<string, unknown> = {}) {
	return {
		id: 'copy1', noteId: 'note0', ccid, domain, profile: 'main', messageUri: `cckv://${ccid}/concrnt.world/profiles/main/posts/old`, mediaUris: [] as string[],
		state: 'delete-requested', noteDeleted: true, createdAt: noteCreatedAt, updatedAt: noteCreatedAt, ...patch,
	};
}

function stubLocks(): NonNullable<typeof locks> {
	const value = {
		held: false,
		request: vi.fn(async (_name: string, options: { ifAvailable?: boolean }, callback: (lock: unknown) => unknown) => callback(value.held && options.ifAvailable ? null : { name: _name, mode: 'exclusive' })),
	};
	Object.defineProperty(globalThis.navigator, 'locks', { value, configurable: true });
	return value;
}

function crossposts(): ConcrntOperation[] {
	return fixtures.state.operations.filter(operation => operation.type === 'crosspost');
}

function calls(endpoint: string): unknown[] {
	return fixtures.api.mock.calls.filter(([name]) => name === endpoint).map(([, data]) => data);
}

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-14T00:00:05.000Z'));
	vi.stubGlobal('crypto', webcrypto);
	sequence = 0;
	fixtures.api.mockReset();
	fixtures.toast.mockReset();
	fixtures.recheck.mockReset().mockResolvedValue(undefined);
	fixtures.storage = memory();
	fixtures.client = client();
	fixtures.state = reactive({ status: 'connected', currentOwner: account, connection: { ccid, ckid: 'cck1fixture', domain }, operations: [] }) as State;
	currentNote = note();
	pending = [];
	hataskeyUp = true;
	fixtures.api.mockImplementation(async (endpoint: string, data: Record<string, unknown>) => {
		switch (endpoint) {
			case 'notes/show':
				// misskeyApi は API の誤り（code を持つ）で断る。
				if (!currentNote) throw Object.assign(new Error('No such note.'), { code: 'NO_SUCH_NOTE', id: '24fcbfc6-2e37-42b6-8388-c29b3861a08d' });
				return structuredClone(currentNote);
			case 'ping':
				if (!hataskeyUp) throw new Error('Failed to fetch');
				return { pong: Date.now() };
			case 'hata/concrnt/copies/create':
				return { id: 'copy-new', ...data, state: 'sent', noteDeleted: false, createdAt: noteCreatedAt, updatedAt: noteCreatedAt };
			case 'hata/concrnt/copies/show':
				return null;
			case 'hata/concrnt/copies/pending': {
				// 本物と同じく、種類ごとに id の順で limit 件まで、削除待ち・ノートが消えた・保持の順に返す。
				const include = (data.include as string[] | undefined) ?? [];
				const kind = (item: Record<string, unknown>) => item.state === 'delete-requested' ? 'delete-requested' : item.state === 'kept' ? 'kept' : item.noteDeleted ? 'note-deleted' : null;
				const sorted = [...pending].sort((a, b) => String(a.id).localeCompare(String(b.id)));
				return structuredClone((['delete-requested', 'note-deleted', 'kept'] as const).filter(name => include.includes(name)).flatMap(name => sorted
					.filter(item => kind(item) === name && (data.sinceId == null || String(item.id) > String(data.sinceId)))
					.slice(0, (data.limit as number | undefined) ?? 30)));
			}
			case 'hata/concrnt/copies/delete':
				pending = pending.filter(item => item.id !== data.copyId);
				return undefined;
			default:
				throw new Error(`unexpected ${endpoint}`);
		}
	});
	locks = stubLocks();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	delete (globalThis.navigator as { locks?: unknown }).locks;
});

describe('送り直しの間隔', () => {
	test('30 秒から 1.5 倍ずつ延ばし、10 分で頭打ち', async () => {
		const queue = await import('./crosspost-queue.js');
		expect(queue.nextConcrntRetryDelay(0)).toBe(30000);
		expect(queue.nextConcrntRetryDelay(1)).toBe(45000);
		expect(queue.nextConcrntRetryDelay(20)).toBe(600000);
		expect(queue.CONCRNT_CROSSPOST_GIVE_UP_MS).toBe(24 * 60 * 60 * 1000);
	});
});

describe('2 段目の札の数', () => {
	test('確かめられていないほかの操作（リアクション・リスト）も数え、同時投稿の送ってみた投稿は重ねて数えない', async () => {
		const queue = await import('./crosspost-queue.js');
		const operation = (id: string, type: ConcrntOperation['type'], status: ConcrntOperation['status']): ConcrntOperation => ({ version: 1, id, ccid, domain, profile: 'main', createdAt: noteCreatedAt, type, status, steps: [] });
		const { api, unreachable } = await realClient();
		api.commit.mockRejectedValueOnce(unreachable());
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		// 待ち 1 つ（送ってみた unknown の投稿は同時投稿の行で数えるので重ねない）。
		expect(queue.concrntQueueBadgeCount.value).toBe(1);
		fixtures.state.operations = [...fixtures.state.operations, operation('r1', 'reaction', 'unknown'), operation('l1', 'list', 'partial'), operation('ok', 'post', 'complete')];
		expect(queue.concrntQueueBadgeCount.value).toBe(3);
		// 取り消した同時投稿に属する、確かめられていない投稿は、それ自体を数える。
		fixtures.state.operations = fixtures.state.operations.map(item => item.type === 'crosspost' ? { ...item, status: 'cancelled' as const } : item);
		expect(queue.concrntQueueBadgeCount.value).toBe(3);
	});
});

describe('同時投稿の待ち', () => {
	test('写しの対応を書いたら、メニューの「写しが無い」の控えを捨てる', async () => {
		const queue = await import('./crosspost-queue.js');
		const { findConcrntCopy } = await import('./copy-cache.js');
		await findConcrntCopy('note1');
		await findConcrntCopy('note1');
		expect(calls('hata/concrnt/copies/show')).toHaveLength(1);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await findConcrntCopy('note1');
		expect(calls('hata/concrnt/copies/show')).toHaveLength(2);
	});

	test('すぐ送れたら写しの対応を書き、送信できたと 1 回知らせる', async () => {
		const queue = await import('./crosspost-queue.js');
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('sent');
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		const input = fixtures.client.publish.mock.calls[0][0];
		expect(input).toMatchObject({ profile: 'main', body: 'こんにちは', postHome: true, destinations: [], visibility: 'inherit', format: 'mfm', createdAt: noteCreatedAt });
		expect(input.key).toMatch(new RegExp(`^cckv://${ccid}/`));
		expect(calls('hata/concrnt/copies/create')).toEqual([{ noteId: 'note1', ccid, domain, profile: 'main', messageUri: input.key, mediaUris: [] }]);
		expect(crossposts()).toHaveLength(1);
		expect(crossposts()[0]).toMatchObject({ status: 'complete', crosspost: { key: input.key, createdAt: noteCreatedAt, messageUri: input.key } });
		expect(fixtures.toast).toHaveBeenCalledOnce();
		expect(fixtures.toast.mock.calls[0][0]).toBe(copy.sent);
	});

	test('送る段がつながらなければ（本物の publish）待ちにして 1 回だけ知らせ、間隔のあとに同じ鍵と時刻で送り直す', async () => {
		const queue = await import('./crosspost-queue.js');
		const { api, unreachable } = await realClient();
		api.commit.mockRejectedValueOnce(unreachable());
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		expect(fixtures.toast).toHaveBeenCalledOnce();
		expect(fixtures.toast.mock.calls[0][0]).toBe(copy.waiting);
		const first = crossposts()[0];
		expect(first).toMatchObject({ status: 'waiting', crosspost: { attempts: 1 } });
		// 送ってみた投稿の記録（結果不明）を控える。
		expect(first.crosspost?.operationIds).toHaveLength(1);
		expect(fixtures.state.operations.find(operation => operation.id === first.crosspost?.operationId)?.status).toBe('unknown');
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 1, failed: 0, deleting: 0, noteDeleted: 0 });
		// 2 段目の札は 4 つの合計（0 なら出さない）。
		expect(queue.concrntQueueBadgeCount.value).toBe(1);
		expect(calls('hata/concrnt/copies/create')).toHaveLength(0);

		await vi.advanceTimersByTimeAsync(29_000);
		expect(api.commit).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(1_000);
		// 送り直す前に、前の送りが届いていたかを読むだけで確かめる（届いていなかった）。
		expect(api.getResource).toHaveBeenCalledWith(first.crosspost?.key, domain, { cache: 'no-cache' });
		expect(api.commit).toHaveBeenCalledTimes(2);
		const [one, two] = api.commit.mock.calls.map(([document]) => document as Document<unknown> & { createdAt: string });
		expect(two.key).toBe(one.key);
		expect(two.key).toBe(first.crosspost?.key);
		expect(new Date(two.createdAt).toISOString()).toBe(noteCreatedAt);
		expect(calls('hata/concrnt/copies/create')).toEqual([expect.objectContaining({ messageUri: first.crosspost?.key })]);
		expect(crossposts()[0].status).toBe('complete');
		expect(crossposts()[0].crosspost?.operationIds).toHaveLength(2);
		expect(queue.concrntQueueSummary.value.waiting).toBe(0);
		// 待ちのあとで送れたときも 1 回だけ知らせる。
		expect(fixtures.toast).toHaveBeenCalledTimes(2);
		expect(fixtures.toast.mock.calls[1][0]).toBe(copy.sent);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(api.commit).toHaveBeenCalledTimes(2);
	});

	test('つながらずに落ちたが実は届いていた送りは、次の回に読んで確かめ、送り直さない', async () => {
		const queue = await import('./crosspost-queue.js');
		const { api, landed, unreachable } = await realClient();
		api.commit.mockImplementationOnce(async (document: Document<unknown>) => {
			landed.set(document.key!, { cckv: document.key!, ccfs: `ccfs://${ccid}/receipt`, document: JSON.stringify(document), proof: { type: 'fixture', signature: 'fixture' } });
			throw unreachable();
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		await vi.advanceTimersByTimeAsync(30_000);
		expect(api.commit).toHaveBeenCalledOnce();
		expect(crossposts()[0]).toMatchObject({ status: 'complete', crosspost: { messageUri: crossposts()[0].crosspost?.key } });
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
		expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.waiting, copy.sent]);
	});

	test('時間切れ（本物の publish）は結果不明のままにし、自動では送り直さず、間隔をおいて読むだけ確かめる', async () => {
		const queue = await import('./crosspost-queue.js');
		const { api, landed, timedOut } = await realClient();
		let late: Document<unknown> | undefined;
		api.commit.mockImplementationOnce(async (document: Document<unknown>) => {
			late = document;
			throw timedOut();
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('failed');
		expect(crossposts()[0].status).toBe('unknown');
		expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.failed]);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(api.commit).toHaveBeenCalledOnce();
		// 読むだけの確認は、送り直しと同じ間隔で延ばす（1 時間で 11 回ほど）。
		const reads = api.getResource.mock.calls.length;
		expect(reads).toBeGreaterThanOrEqual(5);
		expect(reads).toBeLessThanOrEqual(12);

		// 遅れて届いていた。次の確認で送れていたと分かり、対応を書く（送り直さない）。
		landed.set(late!.key!, { cckv: late!.key!, ccfs: `ccfs://${ccid}/receipt`, document: JSON.stringify(late), proof: { type: 'fixture', signature: 'fixture' } });
		await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
		expect(api.commit).toHaveBeenCalledOnce();
		expect(crossposts()[0]).toMatchObject({ status: 'complete', crosspost: { messageUri: late!.key } });
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
	});

	test('サーバーに届かないと分かっているときは、送る前に待ちにする', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		expect(fixtures.client.api.getServerOnlineStatus).toHaveBeenCalledWith(domain);
		expect(fixtures.client.publish).not.toHaveBeenCalled();
	});

	test('コンカレントとの接続が落ちている間も待ちを記録し、つながり直しを確かめる', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.state.status = 'offline';
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		expect(crossposts()[0]).toMatchObject({ status: 'waiting', ccid, domain });
		await vi.advanceTimersByTimeAsync(30_000);
		expect(fixtures.recheck).toHaveBeenCalled();
		fixtures.state.status = 'connected';
		await queue.kickConcrntQueue();
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(crossposts()[0].status).toBe('complete');
	});

	test.each([
		['消えた', null, 'noteGone'],
		['CW が付いた', note({ cw: 'ネタバレ' }), 'noteChanged'],
		['公開範囲が変わった', note({ visibility: 'home' }), 'noteChanged'],
		['編集された', note({ updatedAt: '2026-12-14T00:10:00.000Z' }), 'noteChanged'],
		['削除の予約が付いた', note({ deleteAt: '2026-12-15T00:00:00.000Z' }), 'noteChanged'],
	])('送る前に読み直し、ノートが%sら取り消す', async (_label, changed, reason) => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValueOnce(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		currentNote = changed;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(crossposts()[0]).toMatchObject({ status: 'cancelled', crosspost: { cancelReason: reason } });
		expect(fixtures.client.publish).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.publish).not.toHaveBeenCalled();
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 0, failed: 0, deleting: 0, noteDeleted: 0 });
		expect(queue.concrntQueueBadgeCount.value).toBe(0);
	});

	test('画像は送るたびにドライブから読み直して上げ、センシティブは warn にする', async () => {
		const queue = await import('./crosspost-queue.js');
		const file = { id: 'f1', type: 'image/png', isSensitive: true, url: 'https://hataskey.example/files/f1', comment: '夕焼け', name: 'f1.png' };
		currentNote = note({ files: [file] });
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Blob(['png'], { type: 'image/png' }), { status: 200 }));
		vi.stubGlobal('fetch', fetch);
		const plan: Extract<ConcrntCrosspostPlan, { send: true }> = { send: true, schema: 'media', body: '空', images: [file], warnings: [] };
		fixtures.client.publish.mockImplementationOnce(async input => ({ ...await published(input, 'unknown'), offline: true as const }));
		await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('waiting');
		await vi.advanceTimersByTimeAsync(30_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(fetch.mock.calls[0][0]).toBe(file.url);
		// 答えが来ないまま待ち続けないよう、上限つきで読む。
		expect(fetch.mock.calls[0][1]?.signal).toBeDefined();
		expect(fixtures.client.uploadPreparedImage).toHaveBeenCalledTimes(2);
		const input = fixtures.client.publish.mock.calls[1][0];
		expect(input.format).toBeUndefined();
		expect(input.media).toEqual([{ url: 'https://files.social.example/image-2', type: 'image/png', alt: '夕焼け', flag: 'warn' }]);
		expect(calls('hata/concrnt/copies/create')).toEqual([expect.objectContaining({ mediaUris: ['https://files.social.example/image-2'] })]);
	});

	test('画像の読み直しで 404 なら取り消す', async () => {
		const queue = await import('./crosspost-queue.js');
		const file = { id: 'f1', type: 'image/png', isSensitive: false, url: 'https://hataskey.example/files/f1', comment: null, name: 'f1.png' };
		currentNote = note({ files: [file] });
		vi.stubGlobal('fetch', vi.fn(async () => new Response('gone', { status: 404 })));
		const plan: Extract<ConcrntCrosspostPlan, { send: true }> = { send: true, schema: 'media', body: '', images: [file], warnings: [] };
		await queue.startConcrntCrosspost(currentNote as never, plan, target);
		expect(crossposts()[0]).toMatchObject({ status: 'cancelled', crosspost: { cancelReason: 'fileGone' } });
		expect(fixtures.client.publish).not.toHaveBeenCalled();
	});

	describe('画像を読めないとき', () => {
		const file = { id: 'f1', type: 'image/png', isSensitive: false, url: 'https://files.hataskey.example/f1.png', comment: null, name: 'f1.png' };
		const plan: Extract<ConcrntCrosspostPlan, { send: true }> = { send: true, schema: 'media', body: '', images: [file], warnings: [] };

		test.each([
			['Hataskey にはつながるのに読めない（CORS など）', () => { throw new TypeError('Failed to fetch'); }],
			['403', () => new Response('forbidden', { status: 403 })],
			['SVG', () => new Response(new Blob(['<svg/>'], { type: 'image/svg+xml' }), { status: 200 })],
			['空', () => new Response(new Blob([], { type: 'image/png' }), { status: 200 })],
		])('%s は待たずに失敗にし、理由を出す（接続後に送信しますと言わない）', async (_label, answer) => {
			const queue = await import('./crosspost-queue.js');
			currentNote = note({ files: [file] });
			vi.stubGlobal('fetch', vi.fn(async () => answer()));
			await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('failed');
			expect(crossposts()[0]).toMatchObject({ status: 'failed', error: copy.imageUnreadable });
			expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.failed]);
			expect(queue.concrntQueueSummary.value).toMatchObject({ waiting: 0, failed: 1 });
			expect(fixtures.client.publish).not.toHaveBeenCalled();
			expect(copy.imageUnreadable).toBe('添付した画像を読み込めなかったため、コンカレントに同時投稿できませんでした。');
		});

		test.each([
			['Hataskey にもつながらない', () => { hataskeyUp = false; throw new TypeError('Failed to fetch'); }],
			['時間切れ', () => { throw new DOMException('timed out', 'TimeoutError'); }],
			['503', () => new Response('busy', { status: 503 })],
			['429', () => new Response('slow down', { status: 429 })],
		])('%s は待ちにする', async (_label, answer) => {
			const queue = await import('./crosspost-queue.js');
			currentNote = note({ files: [file] });
			vi.stubGlobal('fetch', vi.fn(async () => answer()));
			await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('waiting');
			expect(crossposts()[0].status).toBe('waiting');
			expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.waiting]);
		});

		test('端末がオフラインなら、Hataskey を確かめずに待ちにする', async () => {
			const queue = await import('./crosspost-queue.js');
			currentNote = note({ files: [file] });
			vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
			const offline = vi.spyOn(globalThis.navigator, 'onLine', 'get').mockReturnValue(false);
			try {
				await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('waiting');
				expect(calls('ping')).toHaveLength(0);
			} finally {
				offline.mockRestore();
			}
		});

		test('置き場が画像の型を付けずに返しても、ドライブのファイルの型で上げる', async () => {
			const queue = await import('./crosspost-queue.js');
			currentNote = note({ files: [file] });
			vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['png'], { type: 'application/octet-stream' }), { status: 200 })));
			await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('sent');
			expect(fixtures.client.prepareImageUpload.mock.calls[0][0].type).toBe('image/png');
		});
	});

	test('最初の失敗から 24 時間で諦め、手で再送信すれば送れる', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await vi.advanceTimersByTimeAsync(23 * 60 * 60 * 1000);
		expect(crossposts()[0].status).toBe('waiting');
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(crossposts()[0]).toMatchObject({ status: 'failed', crosspost: { cancelReason: 'expired' } });
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 0, failed: 1, deleting: 0, noteDeleted: 0 });
		const probes = fixtures.client.api.getServerOnlineStatus.mock.calls.length;
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.api.getServerOnlineStatus.mock.calls.length).toBe(probes);
		expect(fixtures.client.publish).not.toHaveBeenCalled();

		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(true);
		await expect(queue.retryConcrntCrosspost(crossposts()[0].id)).resolves.toBe('sent');
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(fixtures.client.publish.mock.calls[0][0].createdAt).toBe(noteCreatedAt);
		expect(crossposts()[0]).toMatchObject({ status: 'complete' });
		expect(crossposts()[0].crosspost?.cancelReason).toBeUndefined();
	});

	test('結果が分からないときは自動で送り直さず、結果の確認で送れていれば対応を書く', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'unknown'));
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('failed');
		expect(crossposts()[0]).toMatchObject({ status: 'unknown', crosspost: { operationId: 'post-1' } });
		expect(queue.concrntQueueSummary.value.failed).toBe(1);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/create')).toHaveLength(0);
		const reads = fixtures.client.resolveOperation.mock.calls.length;

		fixtures.client.resolveOperation.mockImplementationOnce(async (operation: ConcrntOperation) => {
			const resolved = { ...operation, status: 'complete' as const, steps: operation.steps.map(step => ({ ...step, state: 'confirmed' as const })) };
			await fixtures.storage.saveOperation(account, resolved);
			return { status: 'complete', operation: resolved, messageUri: JSON.parse(operation.steps[0].document).key };
		});
		await queue.kickConcrntQueue();
		expect(fixtures.client.resolveOperation).toHaveBeenCalledTimes(reads + 1);
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
		expect(crossposts()[0].status).toBe('complete');
		// 確かめて送れていたと分かったときに 1 回知らせる。
		expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.failed, copy.sent]);
	});

	test('結果が分からない待ちの自動の確認は、最初の失敗から 24 時間でやめる（手では確かめられる）', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'unknown'));
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await vi.advanceTimersByTimeAsync(25 * 60 * 60 * 1000);
		const reads = fixtures.client.resolveOperation.mock.calls.length;
		// 10 分の頭打ちで 24 時間なら 150 回ほど。0 ms で回り続けてはいない。
		expect(reads).toBeGreaterThan(100);
		expect(reads).toBeLessThan(200);
		await vi.advanceTimersByTimeAsync(5 * 60 * 60 * 1000);
		expect(fixtures.client.resolveOperation).toHaveBeenCalledTimes(reads);
		expect(crossposts()[0].status).toBe('unknown');
		expect(queue.concrntQueueSummary.value.failed).toBe(1);
		// 送った記録の板から選べば、いまも確かめられる。
		await queue.kickConcrntQueue();
		expect(fixtures.client.resolveOperation).toHaveBeenCalledTimes(reads);
	});

	test('送れたあとで写しの対応を書けない（通信）ときは、送り直さず対応だけを間隔をおいて書き直し、知らせるのは 1 回', async () => {
		const queue = await import('./crosspost-queue.js');
		let failures = 2;
		const base = fixtures.api.getMockImplementation()!;
		fixtures.api.mockImplementation(async (endpoint: string, data: Record<string, unknown>) => {
			if (endpoint === 'hata/concrnt/copies/create' && failures > 0) {
				failures--;
				throw new Error('Failed to fetch');
			}
			return base(endpoint, data);
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('sent');
		expect(crossposts()[0]).toMatchObject({ status: 'waiting', crosspost: { messageUri: expect.any(String) } });
		expect(queue.concrntQueueSummary.value.waiting).toBe(1);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(calls('hata/concrnt/copies/create')).toHaveLength(3);
		expect(crossposts()[0].status).toBe('complete');
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(fixtures.toast.mock.calls.map(([text]) => text)).toEqual([copy.sent]);
	});

	test('保存に書けない失敗が続いても、すぐ試し直し続けず間隔を延ばす', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		vi.spyOn(fixtures.storage, 'changeOperation').mockRejectedValue(new Error('QuotaExceededError'));
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		// 30 秒から 1.5 倍ずつ、10 分で頭打ち（1 時間で 11 回ほど）。
		const reads = calls('notes/show').length;
		expect(reads).toBeGreaterThanOrEqual(5);
		expect(reads).toBeLessThanOrEqual(13);
		expect(fixtures.client.publish).not.toHaveBeenCalled();
	});

	test('保存が読めない失敗が続いても、回そのものを間隔をおいて回す', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		const load = vi.spyOn(fixtures.storage, 'loadOperations').mockRejectedValue(new Error('InvalidStateError'));
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(load.mock.calls.length).toBeGreaterThanOrEqual(5);
		expect(load.mock.calls.length).toBeLessThanOrEqual(13);
		load.mockRestore();
	});

	test('publish の答えのあとで中断しても、送った記録が送れていれば送り直さない', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(async input => {
			await published(input);
			throw new ConcrntProtocolError('aborted');
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('sent');
		expect(crossposts()[0].status).toBe('complete');
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
	});

	test('送っている間に取り消されたら開き直さず、対応を記録できなかった投稿として残し、選べば削除できる', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(async input => {
			await queue.cancelConcrntCrosspost('note1');
			return published(input);
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('sent');
		const record = crossposts()[0];
		expect(record).toMatchObject({ status: 'partial', error: copy.copyNotRecorded, crosspost: { copyNotRecorded: true, messageUri: record.crosspost?.key, mediaUris: [] } });
		expect(calls('hata/concrnt/copies/create')).toHaveLength(0);
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 0, failed: 1, deleting: 0, noteDeleted: 0 });
		// 自動では消さない。
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();
		expect(fixtures.client.publish).toHaveBeenCalledOnce();

		await expect(queue.deleteUnrecordedConcrntCopy(record.id)).resolves.toBe(true);
		expect(fixtures.client.deleteMessage).toHaveBeenCalledExactlyOnceWith({ messageUri: record.crosspost?.key, mediaUris: [], domain });
		expect(crossposts()[0]).toMatchObject({ status: 'cancelled', crosspost: { copyDeleted: true } });
		expect(crossposts()[0].crosspost?.copyNotRecorded).toBeUndefined();
		expect(queue.concrntQueueSummary.value.failed).toBe(0);
		await expect(queue.deleteUnrecordedConcrntCopy(record.id)).resolves.toBe(false);
	});

	test('送れたあとでノートが消えていたら（NO_SUCH_NOTE）対応を記録できなかった投稿にし、削除できなければそのまま残す', async () => {
		const queue = await import('./crosspost-queue.js');
		const base = fixtures.api.getMockImplementation()!;
		fixtures.api.mockImplementation(async (endpoint: string, data: Record<string, unknown>) => {
			if (endpoint === 'hata/concrnt/copies/create') throw Object.assign(new Error('No such note.'), { code: 'NO_SUCH_NOTE' });
			return base(endpoint, data);
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('sent');
		const record = crossposts()[0];
		expect(record).toMatchObject({ status: 'partial', crosspost: { copyNotRecorded: true, messageUri: record.crosspost?.key } });
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();

		fixtures.client.deleteMessage.mockImplementationOnce(async input => {
			const operation: ConcrntOperation = { version: 1, id: 'delete-unknown', ccid, domain, profile: 'main', createdAt: new Date().toISOString(), type: 'delete-post', status: 'unknown', steps: [{ id: 'delete', domain, document: JSON.stringify({ kind: 'delete', value: input.messageUri, author: ccid }), state: 'unknown' }] };
			await fixtures.storage.saveOperation(account, operation, { create: true });
			return { status: 'unknown', operation };
		});
		await expect(queue.deleteUnrecordedConcrntCopy(record.id)).resolves.toBe(false);
		expect(crossposts()[0].status).toBe('partial');
		// もう一度選ぶと、前の削除の記録を確かめてから送り直す。
		fixtures.client.resolveOperation.mockImplementationOnce(async (operation: ConcrntOperation) => ({ status: 'failed', operation: { ...operation, status: 'failed', steps: operation.steps.map(step => ({ ...step, state: 'prepared' as const })) } }));
		fixtures.client.retryOperation.mockImplementationOnce(async (operation: ConcrntOperation) => ({ status: 'complete', operation: { ...operation, status: 'complete' } }));
		await expect(queue.deleteUnrecordedConcrntCopy(record.id)).resolves.toBe(true);
		expect(fixtures.client.deleteMessage).toHaveBeenCalledOnce();
		expect(crossposts()[0]).toMatchObject({ status: 'cancelled', crosspost: { copyDeleted: true } });
	});

	test('結果が分からない待ちが、あとの確認で送れていてもノートが消えていたら、対応を記録できなかった投稿にする', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'unknown'));
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		const base = fixtures.api.getMockImplementation()!;
		fixtures.api.mockImplementation(async (endpoint: string, data: Record<string, unknown>) => {
			if (endpoint === 'hata/concrnt/copies/create') throw Object.assign(new Error('No such note.'), { code: 'NO_SUCH_NOTE' });
			return base(endpoint, data);
		});
		fixtures.client.resolveOperation.mockImplementationOnce(async (operation: ConcrntOperation) => {
			const resolved = { ...operation, status: 'complete' as const, steps: operation.steps.map(step => ({ ...step, state: 'confirmed' as const })) };
			await fixtures.storage.saveOperation(account, resolved);
			return { status: 'complete', operation: resolved, messageUri: JSON.parse(operation.steps[0].document).key };
		});
		await vi.advanceTimersByTimeAsync(30_000);
		expect(crossposts()[0]).toMatchObject({ status: 'partial', crosspost: { copyNotRecorded: true, messageUri: crossposts()[0].crosspost?.key } });
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();
	});

	test('つながらずに待ちへ戻したあとで取り消し、前の送りが届いていたと分かったら、対応を記録できなかった投稿にする', async () => {
		const queue = await import('./crosspost-queue.js');
		const { api, landed, unreachable } = await realClient();
		api.commit.mockImplementationOnce(async (document: Document<unknown>) => {
			landed.set(document.key!, { cckv: document.key!, ccfs: `ccfs://${ccid}/receipt`, document: JSON.stringify(document), proof: { type: 'fixture', signature: 'fixture' } });
			throw unreachable();
		});
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await expect(queue.cancelConcrntCrosspost('note1')).resolves.toBe(true);
		await queue.kickConcrntQueue();
		expect(api.commit).toHaveBeenCalledOnce();
		expect(crossposts()[0]).toMatchObject({ status: 'partial', crosspost: { copyNotRecorded: true, messageUri: crossposts()[0].crosspost?.key } });
		expect(calls('hata/concrnt/copies/create')).toHaveLength(0);
	});

	test('古い時刻を断られた待ちは、時刻を今にして送り直せる（何も届いていなければ鍵も作り直す）', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'failed'));
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('failed');
		const before = crossposts()[0];
		expect(before.status).toBe('failed');
		vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
		await expect(queue.retryConcrntCrosspost(before.id, { now: true })).resolves.toBe('sent');
		const input = fixtures.client.publish.mock.calls[1][0];
		expect(input.createdAt).toBe('2026-12-14T03:00:00.000Z');
		expect(input.key).not.toBe(before.crosspost?.key);
		expect(input.key).toMatch(new RegExp(`^cckv://${ccid}/`));
		expect(crossposts()[0]).toMatchObject({ status: 'complete', crosspost: { createdAt: '2026-12-14T03:00:00.000Z', key: input.key, messageUri: input.key } });
		// 待ちの記録そのものの時刻（並びの鍵）は変えない。
		expect(crossposts()[0].createdAt).toBe(before.createdAt);
	});

	test('publish が記録を保存してから中断した送りがあれば、あとで断られても、時刻を今にした送り直しは同じ鍵のまま', async () => {
		const queue = await import('./crosspost-queue.js');
		// 送る段の途中で接続を確かめ直して中断した（runtime の invalidate）。記録は送信中のまま残り、届いたかもしれない。
		fixtures.client.publish.mockImplementationOnce(async input => {
			await published(input, 'unknown');
			throw new ConcrntProtocolError('aborted');
		});
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		const before = crossposts()[0];
		expect(before.crosspost?.operationIds).toEqual(['post-1']);
		// 次の送りは古い時刻で断られた。
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'failed'));
		await vi.advanceTimersByTimeAsync(30_000);
		expect(crossposts()[0].status).toBe('failed');
		expect(fixtures.client.publish).toHaveBeenCalledTimes(2);

		await expect(queue.retryConcrntCrosspost(before.id, { now: true })).resolves.toBe('sent');
		const input = fixtures.client.publish.mock.calls[2][0];
		expect(input.key).toBe(before.crosspost?.key);
		expect(input.createdAt).toBe(new Date().toISOString());
	});

	test('控えそこねた同じ鍵の送りの記録も見て、時刻を今にした送り直しで鍵を作り直さない', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'failed'));
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		const before = crossposts()[0];
		// 前の版や別のタブが控えそこねた、同じ鍵の結果不明の記録。
		await published({ ...fixtures.client.publish.mock.calls[0][0] }, 'unknown');
		expect(before.crosspost?.operationIds).toEqual(['post-1']);
		await expect(queue.retryConcrntCrosspost(before.id, { now: true })).resolves.toBe('sent');
		expect(fixtures.client.publish.mock.calls[1][0].key).toBe(before.crosspost?.key);
	});

	test('届いたかもしれない待ちを、時刻を今にして送り直すときは、同じ鍵のまま（写しを 2 つにしない）', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(input => published(input, 'unknown'));
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		const before = crossposts()[0];
		await expect(queue.retryConcrntCrosspost(before.id, { now: true })).resolves.toBe('sent');
		const input = fixtures.client.publish.mock.calls[1][0];
		expect(input.key).toBe(before.crosspost?.key);
		expect(input.createdAt).toBe(new Date().toISOString());
	});

	test('取り消した待ちは以後送らない', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await expect(queue.cancelConcrntCrosspost('note1')).resolves.toBe(true);
		expect(crossposts()[0].status).toBe('cancelled');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(true);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		await queue.kickConcrntQueue();
		expect(fixtures.client.publish).not.toHaveBeenCalled();
		await expect(queue.cancelConcrntCrosspost('note1')).resolves.toBe(false);
		await expect(queue.cancelConcrntCrosspost('other-note')).resolves.toBe(false);
	});
});

describe('写しの削除の待ち', () => {
	test('消す待ちの写しを消し、消せたら対応を消す。つながらない間は 24 時間を過ぎても続ける', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [row()];
		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(false);
		await queue.kickConcrntQueue();
		expect(calls('hata/concrnt/copies/pending')[0]).toMatchObject({ include: expect.arrayContaining(['delete-requested']) });
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 0, failed: 0, deleting: 1, noteDeleted: 0 });
		await vi.advanceTimersByTimeAsync(25 * 60 * 60 * 1000);
		const probes = fixtures.client.api.getServerOnlineStatus.mock.calls.length;
		expect(probes).toBeGreaterThan(100);
		await vi.advanceTimersByTimeAsync(20 * 60 * 1000);
		expect(fixtures.client.api.getServerOnlineStatus.mock.calls.length).toBeGreaterThan(probes);
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();

		fixtures.client.api.getServerOnlineStatus.mockResolvedValue(true);
		await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
		expect(fixtures.client.deleteMessage).toHaveBeenCalledOnce();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledWith({ messageUri: row().messageUri, mediaUris: [], domain });
		expect(calls('hata/concrnt/copies/delete')).toEqual([{ copyId: 'copy1' }]);
		expect(queue.concrntQueueSummary.value.deleting).toBe(0);
	});

	test('結果が分からない削除は、記録を確かめてから送り直す', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [row()];
		fixtures.client.deleteMessage.mockImplementationOnce(async input => {
			const operation: ConcrntOperation = { version: 1, id: 'delete-unknown', ccid, domain, profile: 'main', createdAt: new Date().toISOString(), type: 'delete-post', status: 'unknown', steps: [{ id: 'delete', domain, document: JSON.stringify({ kind: 'delete', value: input.messageUri, author: ccid }), state: 'unknown' }] };
			await fixtures.storage.saveOperation(account, operation, { create: true });
			return { status: 'unknown', operation };
		});
		await queue.kickConcrntQueue();
		expect(calls('hata/concrnt/copies/delete')).toHaveLength(0);
		fixtures.client.resolveOperation.mockImplementationOnce(async (operation: ConcrntOperation) => {
			const reopened = { ...operation, status: 'failed' as const, steps: operation.steps.map(step => ({ ...step, state: 'prepared' as const })) };
			return { status: 'failed', operation: reopened };
		});
		fixtures.client.retryOperation.mockImplementationOnce(async (operation: ConcrntOperation) => ({ status: 'complete', operation: { ...operation, status: 'complete' } }));
		await vi.advanceTimersByTimeAsync(30_000);
		expect(fixtures.client.resolveOperation).toHaveBeenCalledOnce();
		expect(fixtures.client.resolveOperation.mock.calls[0][0].id).toBe('delete-unknown');
		expect(fixtures.client.retryOperation).toHaveBeenCalledOnce();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/delete')).toEqual([{ copyId: 'copy1' }]);
	});

	test('断られた削除は同じ記録（最初の時刻）で送り直さず、時刻を今にして 1 回だけ作り直す。それも断られたら止めて理由を出し、再送信で再開できる', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [row()];
		const refused = async (input: { messageUri: string }): Promise<ConcrntPublishResult> => {
			const operation: ConcrntOperation = {
				version: 1, id: `delete-${++sequence}`, ccid, domain, profile: 'main', createdAt: new Date().toISOString(), type: 'delete-post', status: 'failed', error: 'Request failed',
				steps: [{ id: 'delete', domain, document: JSON.stringify({ kind: 'delete', value: input.messageUri, author: ccid, createdAt: new Date().toISOString() }), state: 'prepared' }],
			};
			await fixtures.storage.saveOperation(account, operation, { create: true });
			return { status: 'failed', operation, error: 'Request failed' };
		};
		fixtures.client.deleteMessage.mockImplementationOnce(refused).mockImplementationOnce(refused);
		await queue.kickConcrntQueue();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledTimes(1);
		expect(queue.concrntCopyNote(queue.concrntQueueState.copies[0])).toBeNull();
		await vi.advanceTimersByTimeAsync(30_000);
		// 断られた記録を retryOperation で送り直さず（時刻が最初のまま）、deleteMessage で作り直す（時刻は今）。
		expect(fixtures.client.deleteMessage).toHaveBeenCalledTimes(2);
		expect(fixtures.client.retryOperation).not.toHaveBeenCalled();
		const times = (await fixtures.storage.loadOperations(account, ccid)).filter(operation => operation.type === 'delete-post').map(operation => operation.createdAt);
		expect(times.sort()).toEqual(['2026-12-14T00:00:05.000Z', '2026-12-14T00:00:35.000Z']);
		// それも断られたら、いつまでも送り直さない。理由を出す。
		await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
		expect(fixtures.client.deleteMessage).toHaveBeenCalledTimes(2);
		expect(queue.concrntCopyDeleteRefused(row().messageUri)).toBe(true);
		expect(queue.concrntCopyNote(queue.concrntQueueState.copies[0])).toBe(copy.deleteRefused);
		expect(calls('hata/concrnt/copies/delete')).toHaveLength(0);
		// 送信履歴の再送信で、もう一度試す。
		await queue.resetConcrntCopyDelete(row().messageUri);
		expect(queue.concrntCopyDeleteRefused(row().messageUri)).toBe(false);
		await queue.kickConcrntQueue();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledTimes(3);
		expect(calls('hata/concrnt/copies/delete')).toEqual([{ copyId: 'copy1' }]);
	});

	test('別のアカウントの写しは送らず、消す待ちに数えず、記録に「別のアカウントの投稿」と出す', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [row({ ccid: otherCcid }), row({ id: 'copy2', state: 'sent', noteDeleted: true })];
		await queue.kickConcrntQueue();
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 0, failed: 0, deleting: 0, noteDeleted: 1 });
		const other = queue.concrntQueueState.copies.find(item => item.id === 'copy1')!;
		expect(queue.concrntCopyNote(other)).toBe(copy.otherAccount);
		expect(copy.otherAccount).toBe('別のアカウントの投稿');
		expect(queue.concrntCopyNote(queue.concrntQueueState.copies.find(item => item.id === 'copy2')!)).toBeNull();
	});

	test.each([
		['プロフィール', `cckv://${ccid}/concrnt.world/profiles/main`],
		['リスト', `cckv://${ccid}/concrnt.world/profiles/main/lists/abc`],
		['絵文字パック', `cckv://${ccid}/concrnt.world/emojipacks/abc`],
		['投稿の下の別の記録', `cckv://${ccid}/concrnt.world/profiles/main/posts/abc/likes`],
		['すべての投稿', `cckv://${ccid}/concrnt.world/profiles/main/posts/*`],
		['ほかの人の投稿', `cckv://${otherCcid}/concrnt.world/profiles/main/posts/abc`],
	])('サーバーの行が%sの鍵を指していたら（偽の行）、署名せずに飛ばし、理由を出す', async (_label, messageUri) => {
		const queue = await import('./crosspost-queue.js');
		// ccid は今のつなぎと同じに偽っている。
		pending = [row({ messageUri })];
		const { api } = await realClient();
		await queue.kickConcrntQueue();
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(api.commit).not.toHaveBeenCalled();
		expect(fixtures.state.operations.filter(operation => operation.type === 'delete-post')).toEqual([]);
		expect(calls('hata/concrnt/copies/delete')).toHaveLength(0);
		expect(queue.concrntCopyNote(queue.concrntQueueState.copies[0])).toBe(copy.notOwnPost);
		// 飛ばした行のために起き直し続けない。
		expect(calls('hata/concrnt/copies/pending').length).toBeLessThanOrEqual(2);
	});

	test('「ノートが消えた」行がいくらたまっても、削除待ちを拾って消す', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [
			...Array.from({ length: 150 }, (_, i) => row({ id: `a${String(i).padStart(3, '0')}`, noteId: `n${i}`, state: 'sent', noteDeleted: true })),
			row({ id: 'b001', noteId: 'nb' }),
		];
		await queue.kickConcrntQueue();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/delete')).toEqual([{ copyId: 'b001' }]);
		// 札の「ノートが消えた」は読んだ分（100 件）だけ。
		expect(queue.concrntQueueSummary.value).toMatchObject({ deleting: 0, noteDeleted: 100 });
	});

	test('削除待ちが 100 件を超えても、ページを送って全部消す', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = Array.from({ length: 230 }, (_, i) => row({ id: `d${String(i).padStart(3, '0')}`, noteId: `n${i}`, messageUri: `cckv://${ccid}/concrnt.world/profiles/main/posts/p${i}` }));
		await queue.kickConcrntQueue();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledTimes(230);
		expect(calls('hata/concrnt/copies/delete')).toHaveLength(230);
		const pages = calls('hata/concrnt/copies/pending').filter(data => (data as { include: string[] }).include.join() === 'delete-requested');
		expect(pages).toEqual([
			{ include: ['delete-requested'], limit: 100 },
			{ include: ['delete-requested'], limit: 100, sinceId: 'd099' },
			{ include: ['delete-requested'], limit: 100, sinceId: 'd199' },
		]);
		expect(queue.concrntQueueSummary.value.deleting).toBe(0);
	});

	test('本物の削除の道でも、同時投稿の投稿の鍵だけを署名して消す', async () => {
		const queue = await import('./crosspost-queue.js');
		pending = [row()];
		const { api } = await realClient();
		await queue.kickConcrntQueue();
		expect(api.commit).toHaveBeenCalledOnce();
		expect(api.commit.mock.calls[0][0]).toMatchObject({ kind: 'delete', value: row().messageUri, author: ccid });
		expect(calls('hata/concrnt/copies/delete')).toEqual([{ copyId: 'copy1' }]);
	});
});

describe('タブを何枚開いていても送るのは 1 枚', () => {
	test('navigator.locks が取れなかったタブは送らない', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValueOnce(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		pending = [row()];
		locks!.held = true;
		await queue.kickConcrntQueue();
		expect(locks!.request).toHaveBeenLastCalledWith('hataskey-concrnt-queue', { ifAvailable: true }, expect.any(Function));
		expect(fixtures.client.publish).not.toHaveBeenCalled();
		expect(fixtures.client.deleteMessage).not.toHaveBeenCalled();
		locks!.held = false;
		await queue.kickConcrntQueue();
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(fixtures.client.deleteMessage).toHaveBeenCalledOnce();
	});

	test('navigator.locks が無いときは、端末の「送っている」印（60 秒）で 1 枚に絞る', async () => {
		delete (globalThis.navigator as { locks?: unknown }).locks;
		locks = undefined;
		const queue = await import('./crosspost-queue.js');
		fixtures.client.api.getServerOnlineStatus.mockResolvedValueOnce(false);
		await queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		// ほかのタブが送っている。
		await expect(fixtures.storage.claimQueueSender(account, 'other-tab', Date.now(), 60_000)).resolves.toBe(true);
		await queue.kickConcrntQueue();
		expect(fixtures.client.publish).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(60_000);
		await queue.kickConcrntQueue();
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		// 送り終えたら印を外し、ほかのタブがすぐ取れる。
		await expect(fixtures.storage.claimQueueSender(account, 'other-tab', Date.now(), 60_000)).resolves.toBe(true);
	});

	test('navigator.locks が無いとき、送るのに 60 秒より長くかかっても、印を延ばしてほかのタブに取らせない', async () => {
		delete (globalThis.navigator as { locks?: unknown }).locks;
		locks = undefined;
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockImplementationOnce(async input => {
			await new Promise(resolve => globalThis.setTimeout(resolve, 90_000));
			return published(input);
		});
		const sending = queue.startConcrntCrosspost(note() as never, mfmPlan, target);
		await vi.advanceTimersByTimeAsync(70_000);
		await expect(fixtures.storage.claimQueueSender(account, 'other-tab', Date.now(), 60_000)).resolves.toBe(false);
		await vi.advanceTimersByTimeAsync(20_000);
		await expect(sending).resolves.toBe('sent');
		await expect(fixtures.storage.claimQueueSender(account, 'other-tab', Date.now(), 60_000)).resolves.toBe(true);
	});
});
