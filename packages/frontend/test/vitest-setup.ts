import { inject } from 'vitest';

// 旗鯖fork: Node.js 22+ は `--localstorage-file` 指定なしで起動すると
// globalThis.localStorage / sessionStorage を「undefined を返す実験的 getter」として定義する。
// vitest の happy-dom 環境でもこの getter が生き残る(window === globalThis のため
// window.localStorage も undefined になる)ので、モジュールトップレベルの localStorage 参照
// (例: frontend-shared/js/config.ts)が
// `Cannot read properties of undefined (reading 'getItem')` で落ちる。
// テスト用にインメモリの Storage 実装で上書きして防ぐ。
const createMemoryStorage = (): Storage => {
	const map = new Map<string, string>();
	return {
		get length() { return map.size; },
		clear: () => { map.clear(); },
		getItem: (key) => map.get(key) ?? null,
		key: (index) => [...map.keys()][index] ?? null,
		removeItem: (key) => { map.delete(key); },
		setItem: (key, value) => { map.set(key, String(value)); },
	};
};

for (const name of ['localStorage', 'sessionStorage'] as const) {
	if (globalThis[name] == null) {
		Object.defineProperty(globalThis, name, {
			value: createMemoryStorage(),
			configurable: true,
			writable: true,
		});
	}
}

// happy-dom advertises OffscreenCanvas, but its 2D context is not implemented.
// Treat it as unavailable so canvas-confetti takes its SSR-safe path.
Object.defineProperty(globalThis, 'OffscreenCanvas', {
	value: undefined,
	configurable: true,
	writable: true,
});

// 旗鯖fork: 言語データ（下の ja-JP）と、日付・数字の書式に使う言語（frontend-shared/js/config.ts の lang）をそろえる。
// happy-dom の navigator.language は en-US なので、そのままだと文言は日本語・日付は英語、と食い違う。
// 保存した言語（localStorage の lang）が無いときの既定だけを変える。navigator を差し替えるテストはそちらが優先される。
Object.defineProperty(globalThis.navigator, 'language', { value: 'ja-JP', configurable: true });
Object.defineProperty(globalThis.navigator, 'languages', { value: ['ja-JP', 'ja'], configurable: true });

// 旗鯖fork: frontend-shared/js/locale.ts は読込時に /assets/locales/<lang>.<version>.json を取りに行く。
// テストにはその配信先が無いので、test/vitest-global-setup.ts で作った言語データ（ja-JP）を返す。
// ほかの通信は今までどおり（各テストのモックや stub がこの上に重なる）。
const hataTestLocale = inject('hataTestLocale');
const fetchBeforeTestLocale = globalThis.fetch;
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	if (/\/assets\/locales\/[^/]+\.json(?:$|\?)/.test(url)) {
		return Promise.resolve(new Response(JSON.stringify(hataTestLocale), { headers: { 'Content-Type': 'application/json' } }));
	}
	return fetchBeforeTestLocale(input, init);
};
