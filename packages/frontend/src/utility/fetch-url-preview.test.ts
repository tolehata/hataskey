/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('@@/js/intl-const.js', () => ({ versatileLang: 'ja-JP' }));

let mod: typeof import('./fetch-url-preview.js');
let calls: { url: string; respond: (res: Response) => Promise<void>; fail: () => Promise<void> }[] = [];
const flush = () => vi.advanceTimersByTimeAsync(0);
const ok = (title: string) => new Response(JSON.stringify({ url: 'https://example.com/', title }));
const busy = (retryAfter?: string) => new Response('{}', { status: 429, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });
const asked = () => calls.map(call => new URL(new URL(call.url, 'https://local.test').searchParams.get('url')!).pathname.slice(1));

beforeEach(async () => {
	vi.useFakeTimers();
	vi.resetModules();
	calls = [];
	vi.spyOn(window, 'fetch').mockImplementation(input => new Promise<Response>((res, rej) => {
		calls.push({
			url: String(input),
			respond: async response => { res(response); await flush(); },
			fail: async () => { rej(new TypeError('offline')); await flush(); },
		});
	}));
	mod = await import('./fetch-url-preview.js');
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const request = (name: string) => mod.fetchUrlPreview(`https://example.com/${name}`);

test('同時に頼むのは 2 件までで、終わった分だけ、頼まれた順に続きを頼む', async () => {
	const requests = ['a', 'b', 'c', 'd'].map(request);
	await flush();
	expect(asked()).toEqual(['a', 'b']);
	await calls[1].respond(ok('B'));
	expect(asked()).toEqual(['a', 'b', 'c']);
	// 失敗しても、後ろの順番をふさがない
	await calls[0].respond(new Response('{}', { status: 422 }));
	await calls[2].fail();
	expect(asked()).toEqual(['a', 'b', 'c', 'd']);
	await calls[3].respond(ok('D'));
	const results = await Promise.all(requests.map(x => x.result));
	expect(results.map(x => x?.title)).toEqual([undefined, 'B', undefined, 'D']);
	// ページの側の失敗は、頼み直さない
	await vi.advanceTimersByTimeAsync(60_000);
	expect(calls).toHaveLength(4);
});

test('混雑で断られたら、言われた時間だけ全体を休み、同じ物から頼み直す', async () => {
	const requests = ['a', 'b', 'c'].map(request);
	await calls[0].respond(busy('5'));
	await calls[1].respond(ok('B'));
	await vi.advanceTimersByTimeAsync(4_900);
	expect(asked()).toEqual(['a', 'b']);
	await vi.advanceTimersByTimeAsync(200);
	expect(asked()).toEqual(['a', 'b', 'a', 'c']);
	await calls[2].respond(ok('A'));
	await calls[3].respond(ok('C'));
	expect((await Promise.all(requests.map(x => x.result))).map(x => x?.title)).toEqual(['A', 'B', 'C']);
});

test('断られ続けたら、3 回であきらめる', async () => {
	const { result } = request('a');
	for (let i = 0; i < 3; i++) {
		expect(calls).toHaveLength(i + 1);
		await calls[i].respond(busy());
		await vi.advanceTimersByTimeAsync(5_000);
	}
	expect(await result).toBeNull();
	await vi.advanceTimersByTimeAsync(60_000);
	expect(calls).toHaveLength(3);
});

test('まだ頼んでいない分は、取り消すと頼まない', async () => {
	const [a, , c] = ['a', 'b', 'c', 'd'].map(request);
	c.cancel();
	expect(await c.result).toBeNull();
	a.cancel(); // 頼んだあとの取り消しは、何もしない
	await calls[0].respond(ok('A'));
	expect((await a.result)?.title).toBe('A');
	expect(asked()).toEqual(['a', 'b', 'd']);
});

test('同時に頼む数は、サーバーが 1 人あたりに受け付ける数と同じ', () => {
	const source = readFileSync(resolve(process.cwd(), '../backend/src/misc/resource-budget.ts'), 'utf8');
	expect(Number(source.match(/URL_PREVIEW_BUDGET = \{[^}]*actorConcurrency: (\d+)/)![1])).toBe(mod.URL_PREVIEW_CONCURRENCY);
});
