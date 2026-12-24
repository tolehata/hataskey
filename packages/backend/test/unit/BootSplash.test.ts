/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 読み込み画面（base.pug の #splash・splash.js・style.css）。アイコンのまわりの線の記号は splash.js が並べ、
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
	test('スプラッシュテキストを出す（サーバー名は出さない）。HTML は文字として出す', () => {
		const { $ } = run({ locals: { instanceName: 'はたすきー', customSplashText: '<i>a</i>' } });
		expect($('#splashText').textContent).toBe('<i>a</i>');
		expect($('#splash').textContent).not.toContain('はたすきー');
		expect($('#splashName')).toBeNull();
		expect(run({ locals: { customSplashText: undefined } }).$('#splashText').textContent).toBe('');
	});

	const parse = (v: string) => v.match(/^translate\((-?[\d.]+)px,(-?[\d.]+)px\) rotate\((-?[\d.]+)deg\) scaleX\(([\d.]+)\)$/)!.slice(1).map(Number);

	test('16 本の線に、6 つの記号と「最初へ戻る」ぶんの位置・向き・長さを配る', () => {
		const { $, $$ } = run();
		expect($('#splash').className).toBe('sp-on');
		expect($$('.sp-glyph > .sp-spin > .sp-bar')).toHaveLength(16);
		expect($$('.sp-field > .sp-spin > .sp-bar')).toHaveLength(48);
		expect($$('#splash *').length).toBeLessThan(90);
		for (const bar of $$('.sp-bar')) {
			const steps = [0, 1, 2, 3, 4, 5, 6].map(k => parse(bar.style.getPropertyValue(`--t${k}`)));
			// 最後は最初と同じ形（線は半回転で同じ）なので、くり返しの継ぎ目が見えない
			expect(steps[6].slice(0, 2)).toEqual(steps[0].slice(0, 2));
			expect(steps[6][3]).toBe(steps[0][3]);
			expect(Math.abs(steps[6][2] - steps[0][2]) % 180).toBeCloseTo(0, 5);
			// 次の記号へは、半回転より多く回さない
			for (let k = 1; k < 7; k++) expect(Math.abs(steps[k][2] - steps[k - 1][2])).toBeLessThanOrEqual(90);
		}
	});

	test('記号はアイコンの外、サーバー名の上に収める。出る記号は開くたびに変わる', () => {
		const seen = new Set<string>();
		for (let n = 0; n < 30; n++) {
			for (const bar of run().$$('.sp-glyph .sp-bar')) {
				for (let k = 0; k < 6; k++) {
					const [x, y, deg, scale] = parse(bar.style.getPropertyValue(`--t${k}`));
					const half = scale * 20;
					for (const s of [-1, 1]) {
						const px = x + s * half * Math.cos(deg * Math.PI / 180);
						const py = y + s * half * Math.sin(deg * Math.PI / 180);
						expect(Math.hypot(px, py)).toBeLessThan(130);
						expect(Math.max(Math.abs(px), Math.abs(py))).toBeGreaterThan(58);
					}
					if (bar.previousElementSibling == null) seen.add(`${x},${y},${scale}`);
				}
			}
		}
		expect(seen.size).toBeGreaterThan(8);
	});

	test('いつも読み込み中の回る輪（4 分の 3 の弧）から始め、全体を回し続ける', () => {
		for (let n = 0; n < 10; n++) {
			const first = run().$$('.sp-glyph .sp-bar').map(bar => parse(bar.style.getPropertyValue('--t0')));
			expect(first.map(([, , , scale]) => scale)).toEqual([...Array(12).fill(1), 0, 0, 0, 0]);
			for (const [x, y] of first) expect(Math.hypot(x, y)).toBeCloseTo(100, 0);
		}
		expect(styleSource).toMatch(/\.sp-spin \{[^}]*animation: sp-spin [\d.]+s linear infinite;/);
	});

	test.each([[390, 844], [844, 390], [1920, 1080], [3840, 2160]])('背景の図は、回っても画面（%i×%i）の角まで届く', (w, h) => {
		const far = run({ size: [w, h] }).$$('.sp-field .sp-bar').map(bar => Math.hypot(...parse(bar.style.getPropertyValue('--t0')).slice(0, 2)));
		expect(Math.max(...far)).toBeGreaterThan(Math.hypot(w, h) / 2 * 0.85);
	});

	test('奥の大きな面は 7 つ。大きな輪がアイコンを囲む所から始め、最後は最初の形に戻る', () => {
		for (let n = 0; n < 10; n++) {
			const { $, $$ } = run();
			expect($$('.sp-shapes > .sp-shape')).toHaveLength(7);
			expect($('.sp-shapes').style.getPropertyValue('--u')).toBe('390px');
			expect($('.sp-hoop').style.getPropertyValue('--t0')).toMatch(/^translate\(0\.0px,0\.0px\) rotate\(-?\d+deg\) scale\(1\)$/);
			for (const shape of $$('.sp-shape')) {
				expect(shape.style.getPropertyValue('--t6')).toBe(shape.style.getPropertyValue('--t0'));
				// 画面の外へ出きらない（中心は画面の中）
				for (let k = 0; k < 6; k++) {
					const [x, y] = shape.style.getPropertyValue(`--t${k}`).match(/-?[\d.]+(?=px)/g)!.map(Number);
					expect(Math.abs(x)).toBeLessThanOrEqual(195);
					expect(Math.abs(y)).toBeLessThanOrEqual(422);
				}
			}
		}
	});

	test('アイコンは絵のまま見せる。届かなければ透明な絵に替えて、角丸の板だけにする', () => {
		const { window, $ } = run();
		expect($('#splashIcon').getAttribute('src')).toBe('/icon.png');
		$('#splashIcon').dispatchEvent(new window.Event('error'));
		expect($('#splashIcon').getAttribute('src')).toMatch(/^data:image\/gif;base64,/);
	});

	test.each([{ name: 'UI V', o: { virtual: true } }, { name: '古いブラウザ', o: { modern: false } }])('$name では並べず、サーバーが出した画面のままにする', ({ o }) => {
		const { $, $$ } = run(o);
		expect($('#splash').className).toBe('');
		expect($$('.sp-glyph, .sp-field, .sp-shapes, .sp-bar')).toHaveLength(0);
		expect($('#splashIcon')).not.toBeNull();
		expect($('#splashSpinner')).not.toBeNull();
	});

	test('動かすのは transform と opacity だけ（読み込みでメインスレッドがふさがっても止まらない）', () => {
		const frames = [...styleSource.matchAll(/@keyframes (sp-[\w-]+) \{([\s\S]*?)\n\}/g)];
		expect(frames.length).toBeGreaterThan(3);
		for (const [, name, body] of frames) {
			const props = [...body.matchAll(/([\w-]+):/g)].map(m => m[1]).filter(p => !p.startsWith('--') && p !== 'animation-timing-function');
			expect(props.filter(p => p !== 'transform' && p !== 'opacity'), name).toEqual([]);
		}
	});

	test('動きを減らす設定では、記号を最初の形のまま止める', () => {
		expect(styleSource).toMatch(/\.sp-bar \{[^}]*transform: var\(--t0\);/);
		expect(styleSource).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.sp-on \.sp-scene \* \{\s*animation: none !important;/);
	});
});
