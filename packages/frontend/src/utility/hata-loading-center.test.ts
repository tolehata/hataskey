/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 旗鯖fork(2026-11-26 利用者の指摘)：Hatask・HataFeed・Hatady の読み込み中のマークは画面（本文の場所）の真ん中に。
// 前はシェルの窓の左上・本文の上の方・欄の左寄せに出ていた。テストの DOM は並べ方を計算しないので、決まりの文字で確かめる
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');
const rule = (css: string, selector: string) => css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')} \\{([^}]*)\\}`, 'u'))?.[1] ?? '';
const centered = /display: flex; align-items: center; justify-content: center;/u;

describe('読み込み中のマークの置き場', () => {
	test('シェルの窓の読み込み待ち（3つのアプリ共通）は窓の真ん中', () => {
		const pane = read('components/hatagoes/HatagoesPane.vue');
		expect(pane).toMatch(/<template #fallback><div :class="\$style\.fallback"><HataAppLoading /u);
		expect(rule(pane, '.fallback')).toMatch(/height: 100%;/u);
		expect(rule(pane, '.fallback')).toMatch(centered);
	});

	test('HataFeed の読み込みは本文の場所の真ん中', () => {
		expect(read('pages/hatafeed.vue')).toMatch(/<div v-if="loading" class="hf-empty" :class="\$style\.loadingCenter"><HataAppLoading /u);
		const css = rule(read('components/hatafeed-page.module.css'), '.loadingCenter');
		expect(css).toMatch(/flex: 1;/u);
		expect(css).toMatch(centered);
	});

	test('Hatady の記録・コレクション・ホームは本文の残りの真ん中、PC の新しいタイムラインとコレクションも真ん中', () => {
		const page = read('pages/hatady.vue');
		expect(page.match(/class="hy-empty" :class="\$style\.loadingFill"><HataAppLoading /gu)).toHaveLength(2);
		expect(rule(page, '.loadingFill')).toMatch(centered);
		expect(page).toMatch(/\.page:has\(> \.loadingFill\) \{ display: flex; flex-direction: column; \}/u);
		expect(page).toMatch(/<div v-if="recordsLoading && !activities\.length && !recordsError" :class="\$style\.lookLoading"><HataAppLoading /u);
		expect(rule(page, '.lookLoading')).toMatch(centered);
		const home = read('components/HatadyHome.vue');
		expect(home).toMatch(/<div v-if="loading && !loaded" class="hy-empty" :class="\$style\.loadingFill">/u);
		expect(rule(home, '.loadingFill')).toMatch(centered);
		const collection = read('components/hatady/HatadyLookCollection.vue');
		expect(collection).toMatch(/<div v-if="loading && !works\.length && !error" :class="\$style\.loading"><HataAppLoading /u);
		expect(rule(collection, '.loading')).toMatch(centered);
	});

	test('Hatask の欄の中の「読み込み中」は欄の中で真ん中', () => {
		const layout = read('components/hatask/HataskAkatsukiLayout.vue');
		// 陽性対照：マークを入れているのは「読み込み中」の2か所
		expect(layout.match(/class="hak-empty"><HataAppLoading app="hatask"/gu)).toHaveLength(2);
		expect(rule(layout, ".hak-empty:has(> [role='status'])")).toMatch(/display: flex; flex-direction: column; align-items: center; justify-content: center;/u);
	});
});
