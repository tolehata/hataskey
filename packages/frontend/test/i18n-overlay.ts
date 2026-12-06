/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: テストの i18n モックで書いていないキーを、本物の i18n（テストでは ja-JP、test/vitest-global-setup.ts）で補う。
// モックに書いたキーはそのまま使う（キー名を返す Proxy なども、そのまま優先される）。
// 使い方: vi.mock('@/i18n.js', async importOriginal => (await import('<相対パス>/test/i18n-overlay.js')).overlayI18n(await importOriginal(), { ts: {...}, tsx: {...} }));

type I18nModule = { i18n: { ts: unknown; tsx: unknown } } & Record<string, unknown>;

function overlay(base: unknown, top: unknown): unknown {
	if (top === undefined) return base;
	if (top === null || typeof top !== 'object' || base === null || (typeof base !== 'object' && typeof base !== 'function')) return top;
	return new Proxy(top as object, {
		get(target, key) {
			const value = Reflect.get(target, key);
			return value === undefined ? Reflect.get(base as object, key) : overlay(Reflect.get(base as object, key), value);
		},
		has(target, key) {
			return Reflect.has(target, key) || Reflect.has(base as object, key);
		},
	});
}

export function overlayI18n(actual: unknown, mock: { ts?: object; tsx?: object } = {}): I18nModule {
	const real = actual as I18nModule;
	return {
		...real,
		// ts・tsx は本物では getter なので、上書きも getter にする（updateI18n で言語を替えても追いつく）
		i18n: Object.defineProperties(Object.create(real.i18n), {
			ts: { get: () => overlay(real.i18n.ts, mock.ts) },
			tsx: { get: () => overlay(real.i18n.tsx, mock.tsx) },
		}),
	};
}
