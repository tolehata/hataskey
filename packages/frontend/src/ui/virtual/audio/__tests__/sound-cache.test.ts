/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 音を端末に保存して使い回す（設計書 6.5）。偽の caches・fetch で確かめる。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createSoundCache } from '../sound-cache.js';

function fakeCaches() {
	const stores = new Map();
	return {
		stores,
		async open(name) {
			if (!stores.has(name)) stores.set(name, new Map());
			const store = stores.get(name);
			return {
				async match(url) { return store.get(url)?.clone(); },
				async put(url, res) { store.set(url, res); },
				async delete(url) { return store.delete(url); },
			};
		},
		async keys() { return [...stores.keys()]; },
		async delete(name) { return stores.delete(name); },
	};
}

function fakeFetch(body = 'sound-bytes') {
	const f = async url => {
		f.calls.push(url);
		await new Promise(r => setTimeout(r, 5));
		return new Response(new Blob([`${body}:${url}`]));
	};
	f.calls = [];
	return f;
}

test('a sound is fetched once and then read from the saved copy', async () => {
	const fetch = fakeFetch();
	const caches = fakeCaches();
	const cache = createSoundCache({ version: 'v1', caches, fetch });
	const first = await cache.get('audio/wave.m4a');
	const second = await cache.get('audio/wave.m4a');
	assert.equal(fetch.calls.length, 1);
	assert.equal(await first.text(), 'sound-bytes:audio/wave.m4a');
	assert.equal(await second.text(), 'sound-bytes:audio/wave.m4a');
	assert.ok(caches.stores.has('hatabonfire-sound-v1'));
});

test('two requests for the same sound at once fetch it only once', async () => {
	const fetch = fakeFetch();
	const cache = createSoundCache({ version: 'v1', caches: fakeCaches(), fetch });
	const [a, b] = await Promise.all([cache.get('audio/wind.m4a'), cache.get('audio/wind.m4a')]);
	assert.equal(fetch.calls.length, 1);
	assert.equal(await a.text(), await b.text());
});

test('without cache storage every request is fetched and nothing breaks', async () => {
	const fetch = fakeFetch();
	const cache = createSoundCache({ version: 'v1', caches: null, fetch });
	assert.equal(await (await cache.get('audio/wave.m4a')).text(), 'sound-bytes:audio/wave.m4a');
	await cache.get('audio/wave.m4a');
	assert.equal(fetch.calls.length, 2);
	await cache.prune();
});

test('a cache storage that refuses to open still hands back the fetched sound', async () => {
	const fetch = fakeFetch();
	const caches = { ...fakeCaches(), open: async () => { throw new Error('denied'); } };
	const cache = createSoundCache({ version: 'v1', caches, fetch });
	assert.equal(await (await cache.get('audio/wave.m4a')).text(), 'sound-bytes:audio/wave.m4a');
});

test('pruning removes older sound versions and leaves everything else', async () => {
	const caches = fakeCaches();
	await caches.open('hatabonfire-sound-old');
	await caches.open('hatabonfire-sound-v2');
	await caches.open('other-cache');
	await createSoundCache({ version: 'v2', caches, fetch: fakeFetch() }).prune();
	assert.deepEqual([...caches.stores.keys()].sort(), ['hatabonfire-sound-v2', 'other-cache']);
});

test('a failed download is not saved and is reported', async () => {
	const caches = fakeCaches();
	const fetch = async () => new Response('nope', { status: 404 });
	const cache = createSoundCache({ version: 'v1', caches, fetch });
	await assert.rejects(cache.get('audio/missing.m4a'));
	assert.equal(caches.stores.get('hatabonfire-sound-v1')?.size ?? 0, 0);
});

test('破損した1件の保存中に再取得しても、古い書き込みや削除が新しい音を上書きしない', async () => {
	const caches = fakeCaches();
	const gate = Promise.withResolvers<void>();
	const open = caches.open.bind(caches);
	const writes: string[] = [];
	caches.open = async name => {
		const bucket = await open(name);
		return {
			...bucket,
			async put(url, res) {
				if (url === 'life' && !writes.includes('life')) {
					writes.push(url);
					await gate.promise;
				}
				return bucket.put(url, res);
			},
		};
	};
	const received: string[] = [];
	const fetch = async (url: string) => {
		received.push(url);
		return new Response(new Blob([received.length === 2 ? 'broken' : 'ok']));
	};
	const cache = createSoundCache({ version: 'v1', caches, fetch });
	await cache.get('wave');
	assert.equal(await (await cache.get('life')).text(), 'broken');
	cache.discard('life');
	const retry = cache.get('life');
	const same = cache.get('life');
	gate.resolve();
	assert.equal(await (await retry).text(), 'ok');
	assert.equal(await (await same).text(), 'ok');
	assert.equal(await (await cache.get('life')).text(), 'ok');
	assert.equal(await (await cache.get('wave')).text(), 'ok');
	assert.deepEqual(received, ['wave', 'life', 'life']);
});

test('a fresh download is handed back without waiting for the slow save to finish', async () => {
	const caches = fakeCaches();
	let release;
	const slowPut = new Promise(r => { release = r; });
	const open = caches.open.bind(caches);
	caches.open = async name => {
		const store = await open(name);
		return { ...store, async put(url, res) { await slowPut; return store.put(url, res); } };
	};
	const fetch = fakeFetch();
	const cache = createSoundCache({ version: 'v1', caches, fetch });
	const got = await Promise.race([cache.get('audio/wave.m4a'), new Promise(r => setTimeout(() => r('timeout'), 200))]);
	assert.ok(got instanceof Blob, 'the first download did not finish before the timeout');
	assert.equal(await got.text(), 'sound-bytes:audio/wave.m4a');
	// 保存が終わるまでにもう一度頼まれても、落とし直さずに保存を待つ
	const again = cache.get('audio/wave.m4a');
	release();
	assert.equal(await (await again).text(), 'sound-bytes:audio/wave.m4a');
	assert.equal(fetch.calls.length, 1);
});
