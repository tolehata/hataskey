/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレントのアプリから戻るページ（/signin/concrnt#id_token=…&?n=）でアプリを読み込めなかったとき、
// 起動の失敗の画面に URL の値を出さない。ほかのパスの「セーフモードで起動」のリンクは変えない。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, test, vi } from 'vitest';

const bootSource = readFileSync(resolve(process.cwd(), 'src/server/web/boot.js'), 'utf8');

/** 起動の失敗の画面を出し、body を返す。APP_IMPORT は、本物と同じく import の失敗から出す */
async function fail(url: string, code: 'FORCED_ERROR' | 'APP_IMPORT'): Promise<HTMLElement> {
	// 失敗の console.error と、import できない jsdom の警告は見ない
	const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', { url, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
	const { window } = dom;
	await vi.waitFor(() => expect(window.document.readyState).not.toBe('loading'));
	if (code === 'FORCED_ERROR') window.localStorage.setItem('forceError', '1');
	Object.assign(window, { LANGS: ['ja-JP'], CLIENT_ENTRY: 'scripts/boot.js' });
	window.eval(bootSource);
	await vi.waitFor(() => expect(window.document.getElementById('errorInfo')?.textContent).toContain(`ERROR CODE: ${code}`));
	return window.document.body;
}

const safeModeLink = (body: HTMLElement) => body.querySelector('details a')?.getAttribute('href');

describe.each(['FORCED_ERROR', 'APP_IMPORT'] as const)('起動の失敗の画面（%s）', code => {
	test.each([
		'https://hata.example/signin/concrnt?n=NONCE#id_token=ID-SECRET',
		'https://hata.example/signin/concrnt?n=NONCE&lang=ja#error=ERR-SECRET&nonce=NONCE',
	])('%s の値を、リンクにも詳しい情報にも出さない', async url => {
		const body = await fail(url, code);
		expect(body.innerHTML).not.toMatch(/SECRET|NONCE/u);
		const link = new URL(safeModeLink(body)!);
		expect(link.pathname).toBe('/signin/concrnt');
		expect(link.searchParams.get('safemode')).toBe('true');
		expect(link.searchParams.get('lang')).toBe(new URL(url).searchParams.get('lang'));
	});

	test('ほかのパスでは、今までどおり hash も n も残す', async () => {
		const body = await fail('https://hata.example/notes/1?n=2&a=b#c', code);
		expect(safeModeLink(body)).toBe('https://hata.example/notes/1?n=2&a=b&safemode=true#c');
	});
});
