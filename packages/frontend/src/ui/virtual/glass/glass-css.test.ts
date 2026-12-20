/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';

// vitest は packages/frontend で動く
const dir = `${resolve(process.cwd(), 'src/ui/virtual/glass')}/`;

// 書き出された CSS の、規則ごとの選択子（@media・@supports の中も辿る）
function selectorsOf(css: string): string[] {
	const out: string[] = [];
	const walk = (text: string) => {
		let start = 0;
		for (let i = 0; i < text.length; i++) {
			if (text[i] !== '{') continue;
			const head = text.slice(start, i).trim();
			const close = matchBrace(text, i);
			if (head.startsWith('@')) {
				if (/^@(media|supports|layer)/.test(head)) walk(text.slice(i + 1, close));
			} else {
				out.push(head);
			}
			i = close;
			start = close + 1;
		}
	};
	const matchBrace = (text: string, open: number) => {
		let d = 0;
		for (let i = open; i < text.length; i++) {
			if (text[i] === '{') d++;
			else if (text[i] === '}' && --d === 0) return i;
		}
		return text.length - 1;
	};
	walk(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@charset[^;]*;/, ''));
	return out;
}

describe('glass-skin.scss', () => {
	const css = sass.compile(`${dir}glass-skin.scss`).css;

	test('どの規則の選択子も .v-glass-skin の中に閉じている', () => {
		const selectors = selectorsOf(css);
		expect(selectors.length).toBe(4);
		for (const sel of selectors) {
			for (const part of sel.split(',').map(s => s.trim())) {
				expect(part, sel).toMatch(/^\.v-glass-skin(?![\w-])/);
			}
		}
	});

	test('モックの * は .v-glass-skin と .v-glass-skin * に、!important は残る', () => {
		expect(css).toMatch(/\.v-glass-skin,\s*\.v-glass-skin \*\s*\{/);
		expect(css).toContain('--MI_THEME-bg: transparent !important');
		expect(css).toContain('--hl-bg: transparent !important');
		expect(css).toContain('backdrop-filter: none !important');
		expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/@\{/);
	});
});

describe('_v-glass.scss', () => {
	test('公開範囲色は投稿フォームの縁だけに重なり、ガラス本来の光と影も残る', () => {
		const src = [
			"@use './_v-glass' as g;",
			'.panel { @include g.glass; }',
			'.post { @include g.glass($post-form: true); }',
		].join('\n');
		const css = sass.compileString(src, { url: pathToFileURL(`${dir}x.scss`) }).css;
		const shadows = [...css.matchAll(/box-shadow: ([^;]+);/g)].map(m => m[1]);
		expect(shadows[0]).not.toContain('--v-post-frame');
		expect(shadows[1]).toBe(`var(--v-post-frame, inset 0 0 transparent), ${shadows[0]}`);
	});

	const mixins = [
		'readability-ink-dim', 'readability-text-shadow', 'readability-panel-btn',
		'glass', 'glass-btn', 'icon-btn', 'morph',
		'keyframes-rise', 'keyframes-fade-in', 'keyframes-fade-out', 'keyframes-pf-in', 'keyframes-pf-out',
	];

	test('全部の mixin を @include して書き出せる', () => {
		const src = [
			"@use './_v-glass' as g;",
			'.a { @include g.glass; }',
			'.b { @include g.glass-btn; }',
			'.c { @include g.icon-btn; }',
			'.d { @include g.morph; }',
			'.e { @include g.readability-panel-btn; @include g.readability-ink-dim; @include g.readability-text-shadow; }',
			'@include g.keyframes-rise;',
			'@include g.keyframes-fade-in;',
			'@include g.keyframes-fade-out;',
			'@include g.keyframes-pf-in;',
			'@include g.keyframes-pf-out;',
		].join('\n');
		const css = sass.compileString(src, { url: pathToFileURL(`${dir}x.scss`) }).css;

		expect(css).toContain('.a');
		expect(css).toContain('.b:hover');
		expect(css).toContain('.b:active');
		expect(css).toContain('.b:focus-visible');
		expect(css).toContain(':global(html.no-blur) .a');
		expect(css).toContain(':global(html.no-blur) .c');
		expect(css).toContain('.d[aria-expanded=true] > :global(.ti):not(.morph-x)');
		for (const name of ['rise', 'fade-in', 'fade-out', 'pf-in', 'pf-out']) {
			expect(css).toContain(`@keyframes ${name}`);
		}
		for (const m of mixins) expect(readFileSync(`${dir}_v-glass.scss`, 'utf8')).toContain(`@mixin ${m}`);
	});
});
