/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { createHatariaClock } from './hataria-clock.js';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function setup() {
	let ms = 5000;
	vi.spyOn(performance, 'now').mockImplementation(() => ms);
	const page = Object.assign(new EventTarget(), { hidden: false });
	vi.stubGlobal('document', page);
	const calls: { signal: AbortSignal; resolve: (time: number) => void; reject: () => void }[] = [];
	const clock = createHatariaClock(signal => new Promise<number>((resolve, reject) => {
		calls.push({ signal, resolve, reject });
	}));
	return {
		clock, calls,
		advance(time: number) { ms += time; },
		hide(hidden: boolean) {
			page.hidden = hidden;
			page.dispatchEvent(new Event('visibilitychange'));
		},
	};
}

test('サーバー時刻を送受信の中点に合わせ、端末の時刻変更から独立して進む', async () => {
	const { clock, calls, advance } = setup();
	assert.equal(clock.now(), null);
	advance(80);
	calls[0].resolve(1000000);
	await Promise.resolve();
	assert.equal(clock.now(), 1000040);
	vi.spyOn(Date, 'now').mockReturnValue(123);
	advance(3000);
	assert.equal(clock.now(), 1003040);
	clock.dispose();
	assert.equal(clock.now(), null);
});

test('復帰時に再同期し、遅れた応答や破棄後の応答を採用しない', async () => {
	const { clock, calls, hide } = setup();
	hide(true);
	assert.equal(calls[0].signal.aborted, true);
	assert.equal(calls.length, 1);
	hide(false);
	calls[1].resolve(3000);
	await Promise.resolve();
	calls[0].resolve(300);
	await Promise.resolve();
	assert.equal(clock.now(), 3000);
	hide(true);
	hide(false);
	assert.equal(clock.now(), null);
	clock.dispose();
	clock.dispose();
	assert.equal(calls[2].signal.aborted, true);
	calls[2].resolve(5000);
	await Promise.resolve();
	hide(false);
	assert.equal(calls.length, 3);
	assert.equal(clock.now(), null);
});

test('初回の失敗後も屋上を離れずに同期でき、成功後は再取得しない', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const { clock, calls } = setup();
	calls[0].reject();
	await vi.advanceTimersByTimeAsync(4999);
	assert.equal(calls.length, 1);
	await vi.advanceTimersByTimeAsync(1);
	calls[1].resolve(123456);
	await vi.advanceTimersByTimeAsync(120000);
	assert.equal(clock.now(), 123456);
	assert.equal(calls.length, 2);
	clock.dispose();
});

test('応答のない要求は打ち切り、再試行は2回まで。遅れて届いた応答は使わない', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const { clock, calls } = setup();
	await vi.advanceTimersByTimeAsync(180000);
	assert.equal(calls.length, 3);
	assert.ok(calls.every(call => call.signal.aborted));
	calls[0].resolve(123456);
	await Promise.resolve();
	assert.equal(clock.now(), null);
	clock.dispose();
});

test('非表示と退室では再試行を取り消し、再表示時だけ即時同期する', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const { clock, calls, hide } = setup();
	calls[0].reject();
	await Promise.resolve();
	hide(true);
	await vi.advanceTimersByTimeAsync(60000);
	assert.equal(calls.length, 1);
	hide(false);
	assert.equal(calls.length, 2);
	calls[1].resolve(Number.NaN);
	await Promise.resolve();
	clock.dispose();
	hide(false);
	await vi.advanceTimersByTimeAsync(60000);
	assert.equal(calls.length, 2);
});

test('取得できない間は未同期。失敗後の復帰でもう一度試す', async () => {
	const missing = createHatariaClock();
	assert.equal(missing.now(), null);
	missing.dispose();
	const { clock, calls, hide } = setup();
	calls[0].reject();
	await Promise.resolve();
	assert.equal(clock.now(), null);
	hide(true);
	hide(false);
	calls[1].resolve(Number.NaN);
	await Promise.resolve();
	assert.equal(clock.now(), null);
	hide(true);
	hide(false);
	calls[2].resolve(987654);
	await Promise.resolve();
	assert.equal(clock.now(), 987654);
	clock.dispose();
});
