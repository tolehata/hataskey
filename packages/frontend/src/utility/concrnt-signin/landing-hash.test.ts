/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { captureConcrntLanding, takeConcrntLanding } from './landing-hash.js';

const PATH = '/signin/concrnt';

/** url を開いたことにして、読み込んだときと同じに動かす */
function open(url: string) {
	window.history.replaceState({ before: true }, '', url);
	const replaceState = vi.spyOn(window.history, 'replaceState');
	captureConcrntLanding(window.location, window.history);
	const calls = replaceState.mock.calls.length;
	replaceState.mockRestore();
	return calls;
}

const source = (path: string) => readFileSync(new URL(path, `file://${process.cwd()}/src/`), 'utf8');
const imports = (path: string) => [...source(path).matchAll(/^import\s(?:[^'";]*?\sfrom\s+)?'([^']+)'/gmu)].map(m => m[1]);

beforeEach(() => { takeConcrntLanding(); });

describe('コンカレントのアプリから戻ったときの値', () => {
	test('hash と n を取り出し、URL から消す。渡すのは 1 回だけ', () => {
		open(`${PATH}?n=NONCE#id_token=TOKEN`);
		expect(window.location.href).not.toMatch(/TOKEN|NONCE/u);
		expect(window.location.pathname + window.location.search + window.location.hash).toBe(PATH);
		expect(window.history.state).toBeNull();
		expect(takeConcrntLanding()).toEqual({ params: { id_token: 'TOKEN' }, requestNonce: 'NONCE' });
		expect(takeConcrntLanding()).toBeNull();
	});

	test('拒否の応答は error と nonce を渡し、知らない項目は捨てる', () => {
		open(`${PATH}?n=NONCE#error=access_denied&nonce=NONCE&extra=1`);
		expect(takeConcrntLanding()).toEqual({ params: { error: 'access_denied', nonce: 'NONCE' }, requestNonce: 'NONCE' });
	});

	test('n が無くても取り出せる', () => {
		open(`${PATH}#id_token=TOKEN`);
		expect(takeConcrntLanding()).toEqual({ params: { id_token: 'TOKEN' }, requestNonce: null });
	});

	test.each([PATH, `${PATH}?n=NONCE`, `${PATH}#`, `${PATH}#id_token=`, `${PATH}#nonce=NONCE`, `${PATH}#other`])('%s は値なしで、URL はきれいにする', url => {
		open(url);
		expect(takeConcrntLanding()).toBeNull();
		expect(window.location.search + window.location.hash).toBe('');
	});

	test('値のない読み込み直しでは、前の値を返さない', () => {
		open(`${PATH}?n=NONCE#id_token=TOKEN`);
		open(PATH);
		expect(takeConcrntLanding()).toBeNull();
	});

	test.each(['/', '/signin', '/signin/concrnt-other', '/notes/1'])('ほかのパス %s では、hash も履歴も変えない', path => {
		expect(open(`${path}?n=NONCE#id_token=TOKEN`)).toBe(0);
		expect(window.location.href).toContain(`${path}?n=NONCE#id_token=TOKEN`);
		expect(window.history.state).toEqual({ before: true });
		expect(takeConcrntLanding()).toBeNull();
	});
});

describe('読み込む順番', () => {
	const NAME = '@/utility/concrnt-signin/landing-hash.js';

	test('landing-hash は何も読み込まず、読み込んだときに自分で動く', async () => {
		expect(imports('utility/concrnt-signin/landing-hash.ts')).toEqual([]);
		window.history.replaceState(null, '', `${PATH}?n=NONCE#id_token=TOKEN`);
		vi.resetModules();
		const fresh = await import('./landing-hash.js');
		expect(window.location.href).not.toMatch(/TOKEN|NONCE/u);
		expect(fresh.takeConcrntLanding()?.params).toEqual({ id_token: 'TOKEN' });
	});

	test('_boot_.ts では vite/modulepreload-polyfill の次で、ほかのどの部品よりも前', () => {
		expect(imports('_boot_.ts').slice(0, 2)).toEqual(['vite/modulepreload-polyfill', NAME]);
	});

	// build すると router は _boot_ とは別のファイルになり、_boot_ の中身より先に動く。並びだけでは守れないので、router からも読み込む
	test('URL を読む router.ts も、いちばん先に読み込む', () => {
		expect(imports('router.ts')[0]).toBe(NAME);
	});

	test('着地のページは小さい画面（subBoot）で開く', () => {
		expect(source('_boot_.ts')).toMatch(/subBootPaths = \[[^\]]*'\/signin\/concrnt'/u);
		expect(source('router.definition.ts')).toMatch(/path: '\/signin\/concrnt',\s*component: page\(\(\) => import\('@\/pages\/signin-concrnt\.vue'\)\)/u);
	});
});
