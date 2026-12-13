/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { reactive } from 'vue';
import { ServerOfflineError } from '@concrnt/client';
import { ConcrntStorage } from './storage.js';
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
let locks: { held: boolean; request: ReturnType<typeof vi.fn> } | undefined;

function row(patch: Record<string, unknown> = {}) {
	return {
		id: 'copy1', noteId: 'note0', ccid, domain, profile: 'main', messageUri: `cckv://${ccid}/concrnt.world/main/posts/old`, mediaUris: [] as string[],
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
	fixtures.api.mockImplementation(async (endpoint: string, data: Record<string, unknown>) => {
		switch (endpoint) {
			case 'notes/show':
				// misskeyApi は API の誤り（code を持つ）で断る。
				if (!currentNote) throw Object.assign(new Error('No such note.'), { code: 'NO_SUCH_NOTE', id: '24fcbfc6-2e37-42b6-8388-c29b3861a08d' });
				return structuredClone(currentNote);
			case 'hata/concrnt/copies/create':
				return { id: 'copy-new', ...data, state: 'sent', noteDeleted: false, createdAt: noteCreatedAt, updatedAt: noteCreatedAt };
			case 'hata/concrnt/copies/pending':
				return structuredClone(pending);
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

describe('同時投稿の待ち', () => {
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

	test('つながらなければ待ちにして 1 回だけ知らせ、間隔のあとに同じ鍵と時刻で送り直す', async () => {
		const queue = await import('./crosspost-queue.js');
		fixtures.client.publish.mockRejectedValueOnce(new ServerOfflineError(domain));
		await expect(queue.startConcrntCrosspost(note() as never, mfmPlan, target)).resolves.toBe('waiting');
		expect(fixtures.toast).toHaveBeenCalledOnce();
		expect(fixtures.toast.mock.calls[0][0]).toBe(copy.waiting);
		expect(crossposts()[0]).toMatchObject({ status: 'waiting', crosspost: { attempts: 1 } });
		expect(queue.concrntQueueSummary.value).toEqual({ waiting: 1, failed: 0, deleting: 0, noteDeleted: 0 });
		expect(calls('hata/concrnt/copies/create')).toHaveLength(0);

		await vi.advanceTimersByTimeAsync(29_000);
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(fixtures.client.publish).toHaveBeenCalledTimes(2);
		const [first, second] = fixtures.client.publish.mock.calls.map(([input]) => input);
		expect(second.key).toBe(first.key);
		expect(second.createdAt).toBe(noteCreatedAt);
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
		expect(crossposts()[0].status).toBe('complete');
		expect(queue.concrntQueueSummary.value.waiting).toBe(0);
		// 待ちのあとで送れたときも 1 回だけ知らせる。
		expect(fixtures.toast).toHaveBeenCalledTimes(2);
		expect(fixtures.toast.mock.calls[1][0]).toBe(copy.sent);
		await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
		expect(fixtures.client.publish).toHaveBeenCalledTimes(2);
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
	});

	test('画像は送るたびにドライブから読み直して上げ、センシティブは warn にする', async () => {
		const queue = await import('./crosspost-queue.js');
		const file = { id: 'f1', type: 'image/png', isSensitive: true, url: 'https://hataskey.example/files/f1', comment: '夕焼け', name: 'f1.png' };
		currentNote = note({ files: [file] });
		const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Blob(['png'], { type: 'image/png' }), { status: 200 }));
		vi.stubGlobal('fetch', fetch);
		const plan: Extract<ConcrntCrosspostPlan, { send: true }> = { send: true, schema: 'media', body: '空', images: [file], warnings: [] };
		fixtures.client.publish.mockRejectedValueOnce(new ServerOfflineError(domain));
		await expect(queue.startConcrntCrosspost(currentNote as never, plan, target)).resolves.toBe('waiting');
		await vi.advanceTimersByTimeAsync(30_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(fetch.mock.calls[0][0]).toBe(file.url);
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

		fixtures.client.resolveOperation.mockImplementationOnce(async (operation: ConcrntOperation) => {
			const resolved = { ...operation, status: 'complete' as const, steps: operation.steps.map(step => ({ ...step, state: 'confirmed' as const })) };
			await fixtures.storage.saveOperation(account, resolved);
			return { status: 'complete', operation: resolved, messageUri: JSON.parse(operation.steps[0].document).key };
		});
		await queue.kickConcrntQueue();
		expect(fixtures.client.resolveOperation).toHaveBeenCalledOnce();
		expect(fixtures.client.publish).toHaveBeenCalledOnce();
		expect(calls('hata/concrnt/copies/create')).toHaveLength(1);
		expect(crossposts()[0].status).toBe('complete');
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
});
