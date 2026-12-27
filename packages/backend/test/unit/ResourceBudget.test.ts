/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { acquireResourceLease, resourceDestination } from '@/misc/resource-budget.js';

const options = { name: 'test-budget', actor: 'user', concurrency: 2, actorConcurrency: 1, bytes: 16, maxBytes: 32, requestsPerMinute: 60 };
afterEach(() => vi.useRealTimers());

describe('shared resource admission lifecycle', () => {
	test('fails closed on unavailable Redis and denied admission', async () => {
		await expect(acquireResourceLease(undefined, options)).rejects.toMatchObject({ statusCode: 503 });
		await expect(acquireResourceLease({ eval: vi.fn().mockRejectedValue(new Error('offline')) } as never, options)).rejects.toMatchObject({ statusCode: 503 });
		await expect(acquireResourceLease({ eval: vi.fn().mockResolvedValue(0) } as never, options)).rejects.toMatchObject({ statusCode: 429 });
	});

	test('two workers submit the same resource/actor keys with distinct lease identities', async () => {
		const firstRedis = { eval: vi.fn().mockResolvedValue(1) };
		const secondRedis = { eval: vi.fn().mockResolvedValue(1) };
		const first = await acquireResourceLease(firstRedis as never, options);
		const second = await acquireResourceLease(secondRedis as never, options);
		expect(firstRedis.eval.mock.calls[0].slice(2, 6)).toEqual(secondRedis.eval.mock.calls[0].slice(2, 6));
		expect(firstRedis.eval.mock.calls[0][6]).not.toBe(secondRedis.eval.mock.calls[0][6]);
		await first.release();
		await first.release();
		await second.release();
		expect(firstRedis.eval).toHaveBeenCalledTimes(2);
		expect(secondRedis.eval).toHaveBeenCalledTimes(2);
	});

	test('取得先を渡したときだけ取得先の鍵が増え、返すときにその鍵も空ける', async () => {
		const redis = { eval: vi.fn().mockResolvedValue(1) };
		const lease = await acquireResourceLease(redis as never, { ...options, destination: 'example.test', destinationConcurrency: 1 });
		await lease.release();
		const [acquired, released] = redis.eval.mock.calls;
		expect(acquired[1]).toBe(5);
		expect(released.slice(1, 6)).toEqual([4, ...acquired.slice(2, 5), acquired[6]]);
		redis.eval.mockClear();
		await (await acquireResourceLease(redis as never, { ...options, destinationConcurrency: 1 })).release();
		expect(redis.eval.mock.calls.map(call => call[1])).toEqual([4, 3]);
	});

	test.each([
		['https://a.example.com/x', 'example.com'],
		['https://b.c.example.com./x', 'example.com'],
		['https://img.example.co.jp/x', 'example.co.jp'],
		['https://a.b.xy.io/x', 'xy.io'],
		['https://example.jp/x', 'example.jp'],
		['https://192.0.2.1:8080/x', '192.0.2.1'],
		['https://localhost/x', 'localhost'],
		['not a url', 'invalid'],
	])('取得先の鍵: %s は %s', (url, expected) => {
		expect(resourceDestination(url)).toBe(expected);
	});

	test('loss of renewal aborts work and release remains explicit until work ends', async () => {
		vi.useFakeTimers();
		const redis = { eval: vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValue(1) };
		const lease = await acquireResourceLease(redis as never, options);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(lease.signal.aborted).toBe(true);
		expect(redis.eval).toHaveBeenCalledTimes(2);
		await lease.release();
		expect(redis.eval).toHaveBeenCalledTimes(3);
	});

	test('a late Redis grant after the admission deadline is returned without starting work', async () => {
		vi.useFakeTimers();
		let grant!: (value: number) => void;
		const redis = { eval: vi.fn().mockImplementationOnce(() => new Promise(resolve => { grant = resolve; })).mockResolvedValue(1) };
		const result = acquireResourceLease(redis as never, options);
		const rejected = expect(result).rejects.toMatchObject({ statusCode: 503 });
		await vi.advanceTimersByTimeAsync(2000);
		await rejected;
		grant(1);
		await vi.advanceTimersByTimeAsync(0);
		expect(redis.eval).toHaveBeenCalledTimes(2);
	});
});
