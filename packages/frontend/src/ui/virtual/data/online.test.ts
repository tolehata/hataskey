/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// オンラインの数（15 秒ごと・最初の数が出るまでは null＝「–」）と、オンラインの一覧の取り方を確かめる（設計 6.6・6.7.5）。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fetchOnlineUsers, useOnlineCount } from './online.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));

const api = vi.mocked(misskeyApi);

/** 返事を手で返せる約束 */
function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (err: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

const countCalls = () => api.mock.calls.filter(c => c[0] === 'get-online-users-count');

beforeEach(() => {
	vi.useFakeTimers();
	api.mockReset();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('useOnlineCount', () => {
	test('while the tab is hidden it stops reading, and it reads once as soon as the tab comes back', async () => {
		api.mockResolvedValue({ count: 1 } as never);
		const hidden = vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
		const { stop } = useOnlineCount();
		await vi.advanceTimersByTimeAsync(15000);
		expect(countCalls()).toHaveLength(2);
		hidden.mockReturnValue(true);
		window.document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(600000);
		expect(countCalls()).toHaveLength(2);
		hidden.mockReturnValue(false);
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(countCalls()).toHaveLength(3);
		stop();
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(countCalls()).toHaveLength(3);
		hidden.mockRestore();
	});

	test('count is null until the first answer, then re-reads every 15 s', async () => {
		let n = 3;
		api.mockImplementation(async () => ({ count: n++ }) as never);
		const { count, stop } = useOnlineCount();
		expect(count.value).toBeNull();
		expect(countCalls()).toEqual([['get-online-users-count', {}]]);
		await vi.advanceTimersByTimeAsync(0);
		expect(count.value).toBe(3);

		await vi.advanceTimersByTimeAsync(14999);
		expect(countCalls()).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(countCalls()).toHaveLength(2);
		expect(count.value).toBe(4);
		await vi.advanceTimersByTimeAsync(15000);
		expect(countCalls()).toHaveLength(3);
		expect(count.value).toBe(5);
		stop();
	});

	test('stays null while every read fails, and keeps the last good value when a later read fails', async () => {
		api.mockRejectedValueOnce(new Error('offline'));
		const { count, stop } = useOnlineCount();
		await vi.advanceTimersByTimeAsync(0);
		expect(count.value).toBeNull();

		api.mockResolvedValueOnce({ count: 12 } as never);
		await vi.advanceTimersByTimeAsync(15000);
		expect(count.value).toBe(12);

		api.mockRejectedValueOnce(new Error('offline'));
		await vi.advanceTimersByTimeAsync(15000);
		expect(countCalls()).toHaveLength(3);
		expect(count.value).toBe(12);
		stop();
	});

	test('an older answer that arrives late does not overwrite a newer one', async () => {
		const first = deferred<{ count: number }>();
		const second = deferred<{ count: number }>();
		api.mockReturnValueOnce(first.promise as never).mockReturnValueOnce(second.promise as never);
		const { count, stop } = useOnlineCount(1000);
		await vi.advanceTimersByTimeAsync(1000);
		second.resolve({ count: 8 });
		await vi.advanceTimersByTimeAsync(0);
		expect(count.value).toBe(8);
		first.resolve({ count: 5 });
		await vi.advanceTimersByTimeAsync(0);
		expect(count.value).toBe(8);
		stop();
	});

	test('stop() clears the timer and ignores an answer still on its way', async () => {
		const late = deferred<{ count: number }>();
		api.mockReturnValueOnce(late.promise as never);
		const { count, stop } = useOnlineCount();
		stop();
		late.resolve({ count: 9 });
		await vi.advanceTimersByTimeAsync(60000);
		expect(countCalls()).toHaveLength(1);
		expect(count.value).toBeNull();
	});

	test('takes another interval', async () => {
		api.mockResolvedValue({ count: 1 } as never);
		const { stop } = useOnlineCount(5000);
		await vi.advanceTimersByTimeAsync(5000);
		expect(countCalls()).toHaveLength(2);
		stop();
	});
});

describe('fetchOnlineUsers', () => {
	test('reads hata/ui-v/online-users and returns its users', async () => {
		const users = [
			{ user: { id: 'u1', username: 'a' }, place: 'other-fire' },
			{ user: { id: 'u2', username: 'b' }, place: 'hataskey' },
		];
		api.mockResolvedValueOnce({ users } as never);
		await expect(fetchOnlineUsers()).resolves.toEqual(users);
		expect(api).toHaveBeenCalledExactlyOnceWith('hata/ui-v/online-users', {});
	});
});
