/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(UI V): 開く UI が Hataskey UI V のときだけ、サーバーが出す読み込み画面（base.pug の #splash）を UI V の暗い地（#05080f）にし、
// アプリのアイコンを出さない。開く UI かどうかは boot.js の opensHataskeyUiV が、フロントの boot/main-boot.ts と同じ順で決める
// （住所の ?ui= → ?zen → ログインしていなければ visitor → 端末の保存の ui）。ほかの UI の読み込み画面は変えない。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

const web = resolve(process.cwd(), 'src/server/web');
const bootSource = readFileSync(resolve(web, 'boot.js'), 'utf8');
const styleSource = readFileSync(resolve(web, 'style.css'), 'utf8');
const baseSource = readFileSync(resolve(web, 'views/base.pug'), 'utf8');

type Boot = { search?: string; ui?: string | null; account?: string | null };

/**
 * boot.js を、head の中で読まれたときと同じく（まだ body を読んでいない）走らせ、html の data-* を返す。
 * 本物のアプリの読み込み（import）は DOMContentLoaded を待つので、ここでは走らない
 */
function runBoot({ search = '', ui = null, account = null }: Boot): Record<string, string> {
	const store = new Map<string, string>();
	if (ui != null) store.set('ui', ui);
	if (account != null) store.set('account', account);
	const dataset: Record<string, string> = {};
	const sandbox = {
		window: { location: { search }, addEventListener: () => undefined },
		document: {
			readyState: 'loading',
			documentElement: { dataset, style: { setProperty: () => undefined }, classList: { add: () => undefined } },
			head: { children: [], appendChild: () => undefined },
		},
		localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
		navigator: { language: 'ja-JP' },
		LANGS: ['ja-JP'],
		CLIENT_ENTRY: 'scripts/boot.js',
		URLSearchParams,
		console,
	};
	runInNewContext(bootSource, sandbox);
	return dataset;
}

const ACCOUNT = JSON.stringify({ id: 'me', token: 't' });
/** boot.js が html に付ける印の選択子 */
const MARK = 'html[data-boot-ui=\'virtual\']';

/** style.css の規則の中身（選択子は空白を 1 つに詰めて引く。@keyframes の中の段は別の規則として出るが、ここでは引かない） */
function rule(selector: string): string | null {
	const css = styleSource.replace(/\/\*[\s\S]*?\*\//g, '');
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (m[1].trim().replace(/\s+/g, ' ') === selector) return m[2];
	}
	return null;
}

describe('Hataskey UI V の読み込み画面', () => {
	test('boot.js は、開く UI が UI V かを小さな関数（opensHataskeyUiV）で決め、head の中で html に印を付ける（body の #splash を描く前）', () => {
		expect(bootSource).toMatch(/function opensHataskeyUiV\(search, savedUi, signedIn\) \{/);
		const head = baseSource.indexOf('include ../boot.js');
		expect(head).toBeGreaterThan(-1);
		expect(head).toBeLessThan(baseSource.indexOf('\tbody'));
		expect(head).toBeLessThan(baseSource.indexOf('div#splash'));
	});

	test.each([
		{ name: '端末の保存の ui が virtual（ログインしている）', boot: { ui: 'virtual', account: ACCOUNT } },
		{ name: '住所の ?ui=virtual（ゲスト）', boot: { search: '?ui=virtual' } },
		{ name: '住所の ?ui=virtual（保存はほかの UI）', boot: { search: '?ui=virtual', ui: 'deck', account: ACCOUNT } },
		{ name: '住所の ?ui=virtual は ?zen より強い', boot: { search: '?zen&ui=virtual', ui: 'deck', account: ACCOUNT } },
	])('UI V を開く：$name', ({ boot }) => {
		expect(runBoot(boot).bootUi).toBe('virtual');
	});

	test.each([
		{ name: '保存なし（ログインしている）', boot: { account: ACCOUNT } },
		{ name: '保存なし（ゲスト）', boot: {} },
		{ name: 'ほかの UI を保存', boot: { ui: 'hataskey3', account: ACCOUNT } },
		{ name: '住所の ?ui= がほかの UI（保存は virtual）', boot: { search: '?ui=simple', ui: 'virtual', account: ACCOUNT } },
		{ name: '住所の ?ui= が空（フロントは simple）', boot: { search: '?ui=', ui: 'virtual', account: ACCOUNT } },
		{ name: '住所の ?zen（保存は virtual）', boot: { search: '?zen', ui: 'virtual', account: ACCOUNT } },
		{ name: '保存は virtual でもゲスト（フロントは visitor）', boot: { ui: 'virtual' } },
		{ name: '保存は virtual でも、アカウントが空（フロントはゲスト）', boot: { ui: 'virtual', account: '' } },
	])('UI V を開かない：$name', ({ boot }) => {
		expect(runBoot(boot).bootUi).toBeUndefined();
	});

	test('印があるときだけ、地（html と #splash）を UI V の暗い地 #05080f にし、アイコンを出さない。字は暗い地で読める色', () => {
		expect(rule(`${MARK}, ${MARK} #splash`)).toMatch(/^\s*background-color: #05080f;\s*$/);
		expect(rule(`${MARK} #splashIcon`)).toMatch(/^\s*display: none;\s*$/);
		expect(rule(`${MARK} #splashText`)).toMatch(/^\s*color: rgba\(244, 239, 232, \.62\);\s*$/);
	});

	test('ほかの UI の読み込み画面（印のないときの html・#splash・#splashIcon）は今までどおり', () => {
		expect(rule('html')).toMatch(/^\s*background-color: var\(--MI_THEME-bg\);\s*color: var\(--MI_THEME-fg\);\s*$/);
		expect(rule('#splash')).toContain('background-color: var(--MI_THEME-bg);');
		expect(rule('#splashIcon')).toContain('width: 64px;');
		expect(rule('#splashIcon')).not.toContain('display');
		// 印を付けない UI では、data-boot-ui の規則に当たらない
		expect(runBoot({ ui: 'deck', account: ACCOUNT })).toEqual({});
	});
});
