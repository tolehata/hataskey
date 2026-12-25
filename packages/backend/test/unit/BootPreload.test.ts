/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 起動に要る JS と CSS を、言語と UI に合わせてはじめにまとめて頼む

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, test, vi } from 'vitest';

const bootSource = readFileSync(resolve(process.cwd(), 'src/server/web/boot.js'), 'utf8');
const PRELOAD = { js: ['entry.js'], ui: { simple: { js: ['simple.js'], css: ['assets/simple.css'] }, deck: { js: ['deck.js'], css: [] }, visitor: { js: ['visitor.js'], css: [] } } };

async function hints(search: string, storage: Record<string, string>, globals: Record<string, unknown> = { CLIENT_PRELOAD: PRELOAD }): Promise<string[]> {
	const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', { url: `https://hata.example/${search}`, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
	const { window } = dom;
	await vi.waitFor(() => expect(window.document.readyState).not.toBe('loading'));
	for (const [key, value] of Object.entries({ lang: 'ja-JP', ...storage })) window.localStorage.setItem(key, value);
	Object.assign(window, { LANGS: ['ja-JP'], CLIENT_ENTRY: 'scripts/entry.js', ...globals });
	window.eval(bootSource);
	await new Promise(done => setTimeout(done, 20));
	return Array.from(window.document.querySelectorAll('link[rel="modulepreload"], link[rel="preload"]'), link => link.getAttribute('href')!);
}

describe('起動に要るファイルの先読み', () => {
	test.each([
		['保存した UI が無いログイン中は simple', '', { account: '{}' }, ['/vite/ja-JP/entry.js', '/vite/ja-JP/simple.js', '/vite/assets/simple.css']],
		['保存した UI', '', { account: '{}', ui: 'deck' }, ['/vite/ja-JP/entry.js', '/vite/ja-JP/deck.js']],
		['?ui= は保存した UI より優先', '?ui=simple', { account: '{}', ui: 'deck' }, ['/vite/ja-JP/entry.js', '/vite/ja-JP/simple.js', '/vite/assets/simple.css']],
		['ログインしていなければ visitor', '', {}, ['/vite/ja-JP/entry.js', '/vite/ja-JP/visitor.js']],
		['知らない UI は共通の分だけ', '', { account: '{}', ui: 'constructor' }, ['/vite/ja-JP/entry.js']],
	] as [string, string, Record<string, string>, string[]][])('%s', async (_, search, storage, expected) => {
		expect(await hints(search, storage)).toEqual(expected);
	});

	test('一覧が無いページでは何もしない', async () => {
		expect(await hints('', { account: '{}' }, {})).toEqual([]);
	});
});
