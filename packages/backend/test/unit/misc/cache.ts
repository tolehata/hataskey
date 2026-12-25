/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryKVCache, MemorySingleCache } from '@/misc/cache.js';

describe('misc:MemoryKVCache', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('set and get returns the value within lifetime', () => {
		const cache = new MemoryKVCache<string>(1000);
		cache.set('key', 'value');
		expect(cache.get('key')).toBe('value');
		cache.dispose();
	});

	test('get returns undefined after lifetime expires', () => {
		const cache = new MemoryKVCache<string>(1000);
		cache.set('key', 'value');
		vi.advanceTimersByTime(1001);
		expect(cache.get('key')).toBeUndefined();
		cache.dispose();
	});

	test('delete removes the entry', () => {
		const cache = new MemoryKVCache<string>(1000);
		cache.set('key', 'value');
		cache.delete('key');
		expect(cache.get('key')).toBeUndefined();
		cache.dispose();
	});

	test('keeps current behavior when limit is omitted', () => {
		const cache = new MemoryKVCache<number>(1000 * 60);
		cache.set('a', 1);
		cache.set('b', 2);
		cache.set('c', 3);
		expect(cache.get('a')).toBe(1);
		expect(cache.get('b')).toBe(2);
		expect(cache.get('c')).toBe(3);
		cache.dispose();
	});

	test('evicts least recently used entry when limit is reached', () => {
		const cache = new MemoryKVCache<number>(1000 * 60, 2);
		cache.set('a', 1);
		cache.set('b', 2);
		expect(cache.get('a')).toBe(1);
		cache.set('c', 3);
		expect(cache.get('a')).toBe(1);
		expect(cache.get('b')).toBeUndefined();
		expect(cache.get('c')).toBe(3);
		cache.dispose();
	});

	describe('gc()', () => {
		test('removes expired entries', () => {
			const cache = new MemoryKVCache<string>(1000);
			cache.set('a', '1');
			cache.set('b', '2');
			vi.advanceTimersByTime(1001);
			cache.gc();
			expect(cache.get('a')).toBeUndefined();
			expect(cache.get('b')).toBeUndefined();
			cache.dispose();
		});

		test('retains entries that have not yet expired', () => {
			const cache = new MemoryKVCache<string>(2000);
			cache.set('a', '1');
			vi.advanceTimersByTime(1001);
			cache.gc();
			expect(cache.get('a')).toBe('1');
			cache.dispose();
		});

		test('removes only expired entries when mixed with live entries', () => {
			const cache = new MemoryKVCache<string>(2000);
			cache.set('old', 'oldValue');
			vi.advanceTimersByTime(2001);
			cache.set('new', 'newValue');
			cache.gc();
			expect(cache.get('old')).toBeUndefined();
			expect(cache.get('new')).toBe('newValue');
			cache.dispose();
		});

		// Regression test for https://github.com/misskey-dev/misskey/issues/15500
		// Updated keys keep their original insertion position in Map. gc() must not
		// assume that entries are ordered from oldest to youngest, otherwise it can
		// stop early at an updated key and leave later, truly-expired keys alive.
		// The key observable symptom is that gc() fails to *remove* the expired entry
		// from the Map — get() has its own expiry check so it returns undefined either
		// way, but the stale entry keeps consuming memory.
		test('correctly expires old entries after a key is updated (issue #15500)', () => {
			const lifetime = 1000;
			const cache = new MemoryKVCache<string>(lifetime);

			// Insert 'a' and 'b' at t=0
			cache.set('a', 'v1');
			cache.set('b', 'v1');

			// Advance time and update 'a'. It stays at position 0 in the Map, so a
			// gc() implementation that stops at the first fresh entry would leave 'b'
			// in the Map even though get() would hide it as expired.
			vi.advanceTimersByTime(500);
			cache.set('a', 'v2'); // refresh 'a'; 'b' is still at t=0

			// 'b' is now expired, 'a' has 400ms left
			vi.advanceTimersByTime(600); // total 1100ms

			cache.gc();

			// Verify the entry is actually removed from the Map, not just hidden by get().
			// get() always checks expiry itself, so it returns undefined even without gc() —
			// the real bug is memory not being freed.
			const entries = [...cache.entries];
			expect(entries.find(([k]) => k === 'b')).toBeUndefined(); // 'b' must be gone from Map
			expect(entries.find(([k]) => k === 'a')?.[1].value).toBe('v2'); // 'a' still in Map
			cache.dispose();
		});

		test('gc does not break when cache is empty', () => {
			const cache = new MemoryKVCache<string>(1000);
			expect(() => cache.gc()).not.toThrow();
			cache.dispose();
		});
	});

	test('set does not cause active entries iteration to revisit the same key', () => {
		const cache = new MemoryKVCache<{ id: string }>(1000);
		cache.set('key', { id: 'user-1' });

		let iterations = 0;
		for (const [key, { value }] of cache.entries) {
			iterations++;
			if (value.id === 'user-1') {
				cache.set(key, value);
			}

			expect(iterations).toBeLessThan(3);
		}

		expect(iterations).toBe(1);
		cache.dispose();
	});

	describe('fetch()', () => {
		test('calls fetcher on cache miss', async () => {
			const cache = new MemoryKVCache<string>(1000);
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch('key', fetcher);
			expect(fetcher).toHaveBeenCalledOnce();
			expect(result).toBe('fetched');
			cache.dispose();
		});

		test('does not call fetcher on cache hit', async () => {
			const cache = new MemoryKVCache<string>(1000);
			cache.set('key', 'cached');
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch('key', fetcher);
			expect(fetcher).not.toHaveBeenCalled();
			expect(result).toBe('cached');
			cache.dispose();
		});

		test('respects validator and bypasses cache when validator returns false', async () => {
			const cache = new MemoryKVCache<string>(1000);
			cache.set('key', 'cached');
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch('key', fetcher, () => false);
			expect(fetcher).toHaveBeenCalledOnce();
			expect(result).toBe('fetched');
			cache.dispose();
		});
	});

	describe('fetchMaybe()', () => {
		test('does not cache undefined returned by fetcher', async () => {
			const cache = new MemoryKVCache<string>(1000);
			const fetcher = vi.fn().mockResolvedValue(undefined);
			const result = await cache.fetchMaybe('key', fetcher);
			expect(result).toBeUndefined();
			// A second call should invoke the fetcher again because undefined was not cached
			await cache.fetchMaybe('key', fetcher);
			expect(fetcher).toHaveBeenCalledTimes(2);
			cache.dispose();
		});
	});
});

// 旗鯖fork: set の全件走査をやめても、期限・上限・追い出す順が変わらないことを固定する。
describe('misc:MemoryKVCache with a limit', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: 1_000_000 });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const keysOf = (cache: { entries: Iterable<[string, unknown]> }) => [...cache.entries].map(([key]) => key);

	test('never exceeds the limit and evicts in least recently used order', () => {
		const cache = new MemoryKVCache<number>(1000, 3);
		for (const [i, key] of ['a', 'b', 'c'].entries()) cache.set(key, i);
		cache.get('a');
		cache.set('d', 3);
		expect(keysOf(cache)).toEqual(['c', 'a', 'd']);
		cache.set('e', 4);
		expect(keysOf(cache)).toEqual(['a', 'd', 'e']);
		cache.dispose();
	});

	test('overwriting a key at the limit evicts nothing and makes it the most recent', () => {
		const cache = new MemoryKVCache<number>(1000, 2);
		cache.set('a', 1);
		cache.set('b', 2);
		cache.set('a', 3);
		expect(keysOf(cache)).toEqual(['b', 'a']);
		expect(cache.get('a')).toBe(3);
		cache.dispose();
	});

	test('drops an expired entry before evicting a live one, even if the expired one was used last', () => {
		const cache = new MemoryKVCache<number>(1000, 2);
		cache.set('old', 1);
		vi.advanceTimersByTime(500);
		cache.set('live', 2);
		cache.get('old');
		vi.advanceTimersByTime(500);
		cache.set('new', 3);
		expect(keysOf(cache)).toEqual(['live', 'new']);
		cache.dispose();
	});

	test('reading does not extend the lifetime, writing does', () => {
		const cache = new MemoryKVCache<number>(1000, 10);
		cache.set('read', 1);
		cache.set('written', 2);
		vi.advanceTimersByTime(600);
		cache.get('read');
		cache.set('written', 3);
		vi.advanceTimersByTime(600);
		cache.set('other', 4);
		expect(keysOf(cache)).toEqual(['written', 'other']);
		cache.dispose();
	});

	test('an entry exactly at its lifetime is readable until the next set removes it', () => {
		const cache = new MemoryKVCache<number>(1000, 10);
		cache.set('a', 1);
		vi.advanceTimersByTime(1000);
		expect(cache.get('a')).toBe(1);
		cache.set('b', 2);
		expect(cache.get('a')).toBeUndefined();
		cache.dispose();
	});

	test('a key set again after delete, expiry or eviction is not removed by its old date', () => {
		const cache = new MemoryKVCache<number>(1000, 2);
		cache.set('deleted', 1);
		cache.delete('deleted');
		cache.set('evicted', 1);
		cache.set('x', 1);
		cache.set('y', 1);
		vi.advanceTimersByTime(900);
		cache.set('deleted', 2);
		cache.set('evicted', 2);
		vi.advanceTimersByTime(900);
		cache.set('evicted', 3);
		expect(cache.get('deleted')).toBe(2);
		expect(cache.get('evicted')).toBe(3);
		vi.advanceTimersByTime(1001);
		expect(cache.get('evicted')).toBeUndefined();
		cache.set('evicted', 4);
		cache.set('z', 1);
		expect(cache.get('evicted')).toBe(4);
		cache.dispose();
	});

	test('the periodic gc still removes expired entries', () => {
		const cache = new MemoryKVCache<number>(1000, 10);
		cache.set('a', 1);
		vi.advanceTimersByTime(1000 * 60 * 3);
		expect(keysOf(cache)).toEqual([]);
		cache.dispose();
	});

	test('without a limit, set neither removes expired entries nor reorders keys', () => {
		const cache = new MemoryKVCache<number>(1000);
		cache.set('a', 1);
		cache.set('b', 2);
		vi.advanceTimersByTime(2000);
		cache.set('a', 3);
		expect(keysOf(cache)).toEqual(['a', 'b']);
		cache.dispose();
	});

	test('rejects a limit that is not positive', () => {
		const cache = new MemoryKVCache<number>(1000, 0);
		expect(() => cache.set('a', 1)).toThrow('Limit must be greater than 0');
		cache.dispose();
	});

	// 直す前の実装の写し。set のたびに全件の期限を見る。
	class ReferenceCache {
		private readonly cache = new Map<string, { date: number; value: number }>();
		constructor(private readonly lifetime: number, private readonly limit: number) {}

		public set(key: string, value: number) {
			if (this.limit !== Infinity) {
				this.gc();
				this.cache.delete(key);
				while (this.cache.size >= this.limit) this.cache.delete(this.cache.keys().next().value!);
			}
			this.cache.set(key, { date: Date.now(), value });
		}

		public get(key: string) {
			const cached = this.cache.get(key);
			if (cached == null) return undefined;
			if ((Date.now() - cached.date) > this.lifetime) {
				this.cache.delete(key);
				return undefined;
			}
			if (this.limit !== Infinity) {
				this.cache.delete(key);
				this.cache.set(key, cached);
			}
			return cached.value;
		}

		public delete(key: string) {
			this.cache.delete(key);
		}

		public gc() {
			for (const [key, { date }] of this.cache.entries()) {
				if (Date.now() - date >= this.lifetime) this.cache.delete(key);
			}
		}

		public get entries() {
			return this.cache.entries();
		}
	}

	test.each([
		[50, 1], [50, 5], [50, 20], [7, 8], [0, 3], [Infinity, 6], [50, Infinity],
	])('matches the full-scan implementation for random operations (lifetime %s, limit %s)', async (lifetime, limit) => {
		// 失敗を再現できるよう、種を固定した乱数（mulberry32）を使う
		let seed = 20261225;
		const random = (max: number) => {
			seed = (seed + 0x6D2B79F5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) % max;
		};
		const actual = new MemoryKVCache<number>(lifetime, limit);
		const expected = new ReferenceCache(lifetime, limit);
		for (let i = 0; i < 5000; i++) {
			const key = `k${random(16)}`;
			const op = random(20);
			if (op < 7) {
				actual.set(key, i);
				expected.set(key, i);
			} else if (op < 13) {
				expect(actual.get(key)).toBe(expected.get(key));
			} else if (op < 14) {
				actual.delete(key);
				expected.delete(key);
			} else if (op < 15) {
				actual.gc();
				expected.gc();
			} else if (op < 17) {
				const cached = expected.get(key);
				if (cached === undefined) expected.set(key, i);
				expect(await actual.fetch(key, async () => i)).toBe(cached ?? i);
			} else {
				vi.setSystemTime(Date.now() + random(12));
			}
			expect([...actual.entries]).toEqual([...expected.entries]);
		}
		actual.dispose();
	});

	test('set does not walk all entries', () => {
		const cache = new MemoryKVCache<number>(1000, 20_000);
		for (let i = 0; i < 5000; i++) cache.set(`k${i}`, i);

		const iterator = Object.getPrototypeOf(new Map().entries()) as { next: () => unknown };
		const next = iterator.next;
		let steps = 0;
		iterator.next = function (this: unknown) {
			steps++;
			return next.call(this);
		};
		try {
			for (let i = 0; i < 10; i++) cache.set(`new${i}`, i);
		} finally {
			iterator.next = next;
		}
		expect(steps).toBeLessThanOrEqual(20);
		cache.dispose();
	});
});

describe('misc:MemorySingleCache', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('set and get returns the value within lifetime', () => {
		const cache = new MemorySingleCache<string>(1000);
		cache.set('value');
		expect(cache.get()).toBe('value');
	});

	test('get returns undefined after lifetime expires', () => {
		const cache = new MemorySingleCache<string>(1000);
		cache.set('value');
		vi.advanceTimersByTime(1001);
		expect(cache.get()).toBeUndefined();
	});

	test('delete removes the cached value', () => {
		const cache = new MemorySingleCache<string>(1000);
		cache.set('value');
		cache.delete();
		expect(cache.get()).toBeUndefined();
	});

	describe('fetch()', () => {
		test('calls fetcher on cache miss', async () => {
			const cache = new MemorySingleCache<string>(1000);
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch(fetcher);
			expect(fetcher).toHaveBeenCalledOnce();
			expect(result).toBe('fetched');
		});

		test('does not call fetcher on cache hit', async () => {
			const cache = new MemorySingleCache<string>(1000);
			cache.set('cached');
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch(fetcher);
			expect(fetcher).not.toHaveBeenCalled();
			expect(result).toBe('cached');
		});

		test('respects validator and bypasses cache when validator returns false', async () => {
			const cache = new MemorySingleCache<string>(1000);
			cache.set('cached');
			const fetcher = vi.fn().mockResolvedValue('fetched');
			const result = await cache.fetch(fetcher, () => false);
			expect(fetcher).toHaveBeenCalledOnce();
			expect(result).toBe('fetched');
		});
	});
});
