/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import { dropInflight, shareInflight } from './share-inflight.js';
import { loadHataAppsExtras } from './hata-apps-carousel.js';
import { loadHataCarousel } from './hata-carousel.js';

const mocks = vi.hoisted(() => ({ account: { id: 'a' } as { id: string } | null, api: vi.fn() }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.account; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));

beforeEach(() => { mocks.account = { id: 'a' }; mocks.api.mockReset(); });

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((ok, ng) => { resolve = ok; reject = ng; });
	return { promise, resolve, reject };
}

test('重なった取得は 1 つにまとめ、終わったら取り直す', async () => {
	const first = deferred<number>();
	const load = vi.fn(() => first.promise);
	const both = [shareInflight('x', load), shareInflight('x', load)];
	expect(load).toHaveBeenCalledTimes(1);
	first.resolve(1);
	expect(await Promise.all(both)).toEqual([1, 1]);
	load.mockResolvedValueOnce(2);
	expect(await shareInflight('x', load)).toBe(2);
});

test('失敗は重なった呼び出しの全部に伝え、次は取り直す', async () => {
	const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('ok');
	const results = await Promise.allSettled([shareInflight('x', load), shareInflight('x', load)]);
	expect(results.map(result => result.status)).toEqual(['rejected', 'rejected']);
	expect(await shareInflight('x', load)).toBe('ok');
	expect(load).toHaveBeenCalledTimes(2);
});

test('アカウントが違えば共有しない', async () => {
	const a = deferred<string>(), b = deferred<string>();
	const first = shareInflight('x', () => a.promise);
	mocks.account = { id: 'b' };
	const second = shareInflight('x', () => b.promise);
	b.resolve('b');
	a.resolve('a');
	expect([await first, await second]).toEqual(['a', 'b']);
});

test('捨てたあとの呼び出しは、前に始めた取得を使わない。前の取得が終わっても新しい取得の共有は続く', async () => {
	const old = deferred<string>(), fresh = deferred<string>();
	const first = shareInflight('x', () => old.promise);
	dropInflight('x');
	const load = vi.fn(() => fresh.promise);
	const second = shareInflight('x', load);
	old.resolve('old');
	expect(await first).toBe('old');
	const third = shareInflight('x', load);
	fresh.resolve('fresh');
	expect([await second, await third, load.mock.calls.length]).toEqual(['fresh', 'fresh', 1]);
});

test('今日の窓と Apps の紹介は、同時に読むと 1 回の要求で済み、整形は別々', async () => {
	mocks.api.mockResolvedValue({ apps: [{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん。', color: 'green', shape: 'circle' }], support: { visible: true, community: [] } });
	const [carousel, extras] = await Promise.all([loadHataCarousel(), loadHataAppsExtras()]);
	expect(mocks.api.mock.calls).toEqual([['hata/hatagoes/carousel/show', {}]]);
	expect(carousel).not.toHaveProperty('support');
	expect(extras).toMatchObject({ apps: [{ id: 'r' }], support: { visible: true } });
	await loadHataAppsExtras();
	expect(mocks.api).toHaveBeenCalledTimes(2);
});
