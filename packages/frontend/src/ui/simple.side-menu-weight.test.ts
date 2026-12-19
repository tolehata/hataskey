/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { resolve } from 'node:path';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import { beforeAll, describe, expect, test } from 'vitest';
import source from './simple.vue?raw';

let css = '';

// module の SCSS を CSS にして、happy-dom の計算値で太さを確かめる
beforeAll(async () => {
	const style = parse(source).descriptor.styles.find(block => block.module);
	if (!style) throw new Error('Missing module stylesheet');
	const compiled = await compileStyleAsync({ source: style.content, filename: resolve(process.cwd(), 'src/ui/simple.vue'), id: 'simple-side-menu-weight', preprocessLang: 'scss' });
	expect(compiled.errors).toEqual([]);
	css = compiled.code;
});

function weightOf(html: string, selector: string): string {
	window.document.head.innerHTML = '';
	const style = window.document.createElement('style');
	style.textContent = css;
	window.document.head.append(style);
	window.document.body.innerHTML = html;
	return window.getComputedStyle(window.document.body.querySelector(selector)!).fontWeight;
}

describe('Hataskey UI の左のメニューの字の太さ', () => {
	test('項目の字は、組の見出しと同じ 700 にする', () => {
		const html = '<div class="hssGroupTitle">基本機能</div><button class="sbItem hssButton" data-menu-id="timeline"><span class="sbLabel">タイムライン</span></button>';
		expect(weightOf(html, '.hssGroupTitle')).toBe('700');
		expect(weightOf(html, '.sbLabel')).toBe('700');
	});

	test('開いている項目が、ほかの項目より細くならない', () => {
		expect(weightOf('<button class="sbItem sbActive"><span class="sbLabel">通知</span></button>', '.sbLabel')).toBe('700');
	});

	test('HATabo のロゴの書体は 400 しか無いので、太らせない', () => {
		expect(weightOf('<button class="sbItem hssButton" data-menu-id="hatabo"><span class="sbLabel">はたぼ</span></button>', '.sbLabel')).toBe('400');
	});

	test('大きいボタンの補足の行は、項目の名前より細いままにする', () => {
		expect(weightOf('<button class="sbItem hssButton" data-hss-size="large"><span class="hssButtonLines"><span class="line">今日</span></span></button>', '.line')).toBe('400');
	});
});
