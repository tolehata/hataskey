/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 読み込み画面（base.pug の #splash・splash.js・style.css）。アイコンの小片と背景は splash.js が並べ、
// 並べられないときは、base.pug が出したアイコンと回る印がそのまま残る。

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';

const pug = createRequire(import.meta.url)('pug') as typeof import('pug');
const web = resolve(process.cwd(), 'src/server/web');
const splashSource = readFileSync(resolve(web, 'splash.js'), 'utf8');
const styleSource = readFileSync(resolve(web, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const baseSource = readFileSync(resolve(web, 'views/base.pug'), 'utf8');

/** base.pug のうち、読み込み画面の部分だけを描く */
function render(locals: Record<string, unknown> = {}): string {
	const start = baseSource.indexOf('\t\tdiv#splash\n');
	const end = baseSource.indexOf('\t\tscript\n\t\t\tinclude ../splash.js', start);
	expect(start).toBeGreaterThan(-1);
	expect(end).toBeGreaterThan(start);
	return pug.compile(baseSource.slice(start, end).replace(/^\t\t/gm, ''))({
		hasInstanceName: true, instanceName: 'はたすきー', config: { host: 'hata.example' },
		appleTouchIcon: '/icon.png', icon: null, customSplashText: 'いい旗日和', ...locals,
	});
}

function run(o: { locals?: Record<string, unknown>; virtual?: boolean; modern?: boolean; size?: [number, number] } = {}) {
	const { window } = new JSDOM(`<body>${render(o.locals)}</body>`, { runScripts: 'outside-only', url: 'https://hata.example/' });
	if (o.virtual) window.document.documentElement.dataset.bootUi = 'virtual';
	Object.assign(window, { CSS: { supports: () => o.modern !== false } });
	[window.innerWidth, window.innerHeight] = o.size ?? [390, 844];
	window.eval(splashSource);
	const $ = (s: string) => window.document.querySelector<HTMLElement>(s)!;
	return { window, $, $$: (s: string) => [...window.document.querySelectorAll<HTMLElement>(s)] };
}

describe('読み込み画面', () => {
	test('サーバー名とスプラッシュテキストを出す。名前が未設定ならホスト名。HTML は文字として出す', () => {
		const { $ } = run({ locals: { instanceName: '<b>旗</b>', customSplashText: '<i>a</i>' } });
		expect($('#splashName').textContent).toBe('<b>旗</b>');
		expect($('#splashText').textContent).toBe('<i>a</i>');
		expect(run({ locals: { hasInstanceName: false, instanceName: 'Hataskey' } }).$('#splashName').textContent).toBe('hata.example');
		expect(run({ locals: { customSplashText: undefined } }).$('#splashText').textContent).toBe('');
	});

	test('アイコンを 25 の小片に分け、絵が届いてから見せる', () => {
		const { window, $, $$ } = run();
		expect($$('.sp-piece')).toHaveLength(25);
		expect(new Set($$('.sp-piece').map(e => `${e.style.getPropertyValue('--x')},${e.style.getPropertyValue('--y')}`)).size).toBe(25);
		expect($('.sp-piece').style.backgroundImage).toContain('https://hata.example/icon.png');
		expect($('#splash').className).toBe('sp-on');
		$('#splashIcon').dispatchEvent(new window.Event('load'));
		expect($('#splash').className).toBe('sp-on sp-icon');
	});

	test('小片は場所を動かさない（顔の絵を崩さない）', () => {
		for (let i = 0; i < 20; i++) expect(run().$('.sp-piece').style.getPropertyValue('--f')).toMatch(/^scale\(0\)( rotate\(-?90deg\))?$/);
	});

	test('アイコンの URL に引用符や括弧があっても、背景の指定を壊さない', () => {
		const { $ } = run({ locals: { appleTouchIcon: 'https://m.example/a(1)\'".png' } });
		expect($('.sp-piece').style.backgroundImage).toMatch(/^url\("?https:\/\/m\.example\/a/);
		expect($('.sp-piece').style.getPropertyValue('--f')).toMatch(/^scale/);
		expect($('.sp-piece').style).toHaveLength(6);
	});

	test('背景は、アイコンの後ろに大きい順で重ねる 4 枚だけ', () => {
		const { $$ } = run();
		expect($$('.sp-scene > .sp-ring').map(e => e.style.getPropertyValue('--i'))).toEqual(['3', '2', '1', '0']);
		expect($$('#splash *').length).toBeLessThan(45);
	});

	test.each([{ name: 'UI V', o: { virtual: true } }, { name: '古いブラウザ', o: { modern: false } }])('$name では並べず、サーバーが出した画面のままにする', ({ o }) => {
		const { $, $$ } = run(o);
		expect($('#splash').className).toBe('');
		expect($$('.sp-mark, .sp-ring')).toHaveLength(0);
		expect($('#splashIcon')).not.toBeNull();
		expect($('#splashSpinner')).not.toBeNull();
	});

	test('動かすのは transform と opacity だけ（読み込みでメインスレッドがふさがっても止まらない）', () => {
		const frames = [...styleSource.matchAll(/@keyframes (sp-[\w-]+) \{([\s\S]*?)\n\}/g)];
		expect(frames.length).toBeGreaterThan(4);
		for (const [, name, body] of frames) {
			const props = [...body.matchAll(/([\w-]+):/g)].map(m => m[1]).filter(p => !p.startsWith('--') && p !== 'animation-timing-function');
			expect(props.filter(p => p !== 'transform' && p !== 'opacity'), name).toEqual([]);
		}
	});

	test('動きを減らす設定では、アイコンと背景を止める', () => {
		expect(styleSource).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.sp-on \.sp-scene \* \{\s*animation: none !important;/);
	});
});
