/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { collectIconCss, collectVitePreload } from '@/misc/collect-vite-preload.js';

describe('collectVitePreload', () => {
	test('入口と UI の静的な import だけを、重ねずに集める', () => {
		const result = collectVitePreload({
			'src/_boot_.ts': { file: 'scripts/entry.js', css: ['assets/entry.css'], imports: ['_a.js'] },
			'_a.js': { file: 'scripts/a.js', css: ['assets/a.css'], imports: ['_b.js'] },
			'_b.js': { file: 'scripts/b.js', imports: ['_a.js'] },
			'src/ui/simple.vue': { file: 'scripts/simple.js', css: ['assets/simple.css', 'assets/a.css'], imports: ['_b.js', '_c.js'] },
			'_c.js': { file: 'scripts/c.js', css: ['assets/simple.css'] },
			'src/pages/other.vue': { file: 'scripts/other.js' },
		});
		expect(result.js.toSorted()).toEqual(['a.js', 'b.js', 'entry.js']);
		expect(Object.keys(result.ui)).toEqual(['simple']);
		expect(result.ui.simple.js.toSorted()).toEqual(['c.js', 'simple.js']);
		expect(result.ui.simple.css).toEqual(['assets/simple.css']);
	});

	test('manifest に入口が無い開発時は空にする', () => {
		expect(collectVitePreload({ 'src/_boot_.ts': { file: null } })).toEqual({ js: [], ui: {} });
	});
});

describe('collectIconCss', () => {
	const KEY = '../icons-subsetter/built/tabler-icons-frontend.css';

	test('frontend のアイコンの CSS だけを、元のファイルの場所から引く', () => {
		expect(collectIconCss({
			'src/_boot_.ts': { file: 'scripts/entry.js', css: ['assets/entry.css'] },
			[KEY]: { file: 'assets/icons.css', src: KEY },
			'../icons-subsetter/built/tabler-icons-frontendEmbed.css': { file: 'assets/embed.css' },
		})).toEqual(['assets/icons.css']);
	});

	test('JS の塊に付く形で載っていても、CSS だけを重ねずに返す', () => {
		expect(collectIconCss({
			[KEY]: { file: 'scripts/icons.js', src: KEY, css: ['assets/icons.css'] },
			'_icons.css': { file: 'assets/icons.css', src: KEY },
		})).toEqual(['assets/icons.css']);
	});

	test('見つからないとき・開発時は空にする（frontend が自分で読む）', () => {
		expect(collectIconCss({ 'src/_boot_.ts': { file: 'scripts/entry.js', css: ['assets/entry.css'] } })).toEqual([]);
		expect(collectIconCss({ 'src/_boot_.ts': { file: null } })).toEqual([]);
	});
});
