/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 音を端末（Cache Storage）に保存して使い回す（設計書 6.5）。2 回目からは通信しない。
// 保存の名前に版を付け、音を作り直して版が変わったら古い保存を消す。
// Cache Storage が無い・使えないときは、保存せずに毎回落とす（エラーにしない）。

const PREFIX = 'hatabonfire-sound-';

/**
 * @param {{ version: string, caches?: CacheStorage|null, fetch?: typeof fetch }} options
 * @returns {{ get(url: string): Promise<Blob>, prune(): Promise<void> }}
 */
export function createSoundCache({ version, caches = globalThis.caches, fetch = globalThis.fetch?.bind(globalThis) }) {
	const name = `${PREFIX}${version}`;
	const inflight = new Map();
	// 保存している最中の URL。終わるまでに同じ音を頼まれたら、落とし直さずに保存を待つ
	const saving = new Map();
	let opened = null;

	/** 保存を開く。開けないときは null（保存せずに続ける）。 */
	function open() {
		opened ??= (async () => {
			if (!caches) return null;
			try { return await caches.open(name); } catch { return null; }
		})();
		return opened;
	}

	async function load(url) {
		const store = await open();
		if (store) {
			await saving.get(url);
			try {
				const hit = await store.match(url);
				if (hit) return await hit.blob();
			} catch { /* 読めなければ落とし直す */ }
		}
		const res = await fetch(url);
		if (!res.ok) throw new Error(`Could not download the sound (${url}, ${res.status})`);
		const blob = await res.blob();
		// 保存は待たずに、落とした中身をすぐ返す（端末への書き込みは遅いことがあり、鳴り始めが遅れるため）
		if (store) {
			const type = res.headers.get('content-type') ?? blob.type;
			const put = Promise.resolve()
				.then(() => store.put(url, new Response(blob, { headers: type ? { 'content-type': type } : {} })))
				.catch(() => { /* 保存できなくても鳴らす */ })
				.finally(() => saving.delete(url));
			saving.set(url, put);
		}
		return blob;
	}

	// 鳴らす前（開いた時）に保存を開いておく。最初に鳴らす時に、開くのを待たないように
	open();

	return {
		get(url) {
			if (!inflight.has(url)) inflight.set(url, load(url).finally(() => inflight.delete(url)));
			return inflight.get(url);
		},
		async prune() {
			if (!caches) return;
			try {
				for (const key of await caches.keys()) {
					if (key.startsWith(PREFIX) && key !== name) await caches.delete(key);
				}
			} catch { /* 消せなくても困らない */ }
		},
	};
}
