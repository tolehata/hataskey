/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 長い表示名・ハンドル・自己紹介でも、人のカードとプロフィールのカードの中身が板の外へはみ出さない決まり（source contract）。
// jsdom は CSS モジュールの配置を計算しないので、規則そのものがあることを見る。実際の幅（スマホ 390 px・板の幅 380 px・人のカード 230 px）は本物の画面で確かめる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

/** .vue の <style> の中身 */
function styleOf(file: string): string {
	const src = readFileSync(resolve(__dirname, file), 'utf8');
	const m = /<style[^>]*>([\s\S]*)<\/style>/.exec(src);
	if (!m) throw new Error(`${file} に style がない`);
	return m[1];
}

/** セレクタの並び（カンマ区切り）にそのセレクタが入っている規則の中身を、全部つなぐ */
function rule(css: string, selector: string): string {
	const out: string[] = [];
	for (const m of css.matchAll(/(?:^|\n)\s*([^{}\n/][^{}\n]*)\{([^}]*)\}/g)) {
		if (m[1].split(',').some(sel => sel.trim() === selector)) out.push(m[2]);
	}
	return out.join(' ');
}

const ONE_LINE_CUT = [/overflow:\s*hidden/, /text-overflow:\s*ellipsis/, /white-space:\s*nowrap/, /min-width:\s*0/];

describe('人の小さなカード（幅 230 px）', () => {
	const css = styleOf('VPersonCard.vue');

	test('カードの列は、中身の長さで広がらない', () => {
		expect(rule(css, '.person-card')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
	});

	test('名前もハンドルも、1 行で「…」で切る（block で、親の幅を超えない）', () => {
		for (const sel of ['.person-card .name', '.person-card .handle']) {
			const body = rule(css, sel);
			for (const re of ONE_LINE_CUT) expect(body, sel).toMatch(re);
			expect(body, sel).toMatch(/max-width:\s*100%/);
		}
	});

	test('短い名前の見た目（大きさ・太さ・色・余白）は変えない', () => {
		expect(rule(css, '.person-card .name')).toMatch(/font-size:\s*15px;\s*font-weight:\s*600/);
		expect(rule(css, '.person-card .handle')).toMatch(/font-size:\s*12px;\s*color:\s*var\(--ink-dim\);\s*margin-top:\s*-8px/);
	});
});

describe('プロフィールのカード（幅 min(380px, 100vw - 32px)。390 px の画面では 358 px）', () => {
	const css = styleOf('VProfileCard.vue');

	test('カードの列は、中身の長さで広がらない', () => {
		expect(rule(css, '.profile')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
	});

	test('顔と名前の並びは、名前の箱を縮められる', () => {
		expect(rule(css, '.nc-head > div')).toMatch(/min-width:\s*0/);
	});

	test('名前もハンドルも、1 行で「…」で切る', () => {
		for (const sel of ['.nc-name', '.nc-handle']) {
			const body = rule(css, sel);
			for (const re of ONE_LINE_CUT) expect(body, sel).toMatch(re);
		}
	});

	test('自己紹介は板の中で折り返す（長い 1 語も）', () => {
		expect(rule(css, '.nc-text')).toMatch(/overflow-wrap:\s*anywhere/);
	});

	test('ボタンの並びは板の幅に収める（長い字のボタンも板を超えない）', () => {
		const body = rule(css, '.nc-acts.text .glass-btn');
		expect(body).toMatch(/min-width:\s*0/);
		expect(body).toMatch(/max-width:\s*100%/);
		expect(body).toMatch(/overflow-wrap:\s*anywhere/);
	});
});

describe('一緒にいる人の一覧の行（VPeople）', () => {
	const css = styleOf('VPeople.vue');

	test('名前の字は自分の箱で「…」で切り、「自分」の札は縮めない', () => {
		const body = rule(css, '.lc-name-text');
		for (const re of ONE_LINE_CUT) expect(body).toMatch(re);
		expect(rule(css, '.lc-me')).toMatch(/flex:\s*none/);
	});

	test('名前の字は箱の中に入っていて、札はその外（同じ行）にある', () => {
		const src = readFileSync(resolve(__dirname, 'VPeople.vue'), 'utf8');
		expect(src).toMatch(/<span :class="c\('lc-name'\)"><span :class="c\('lc-name-text'\)"><Mfm :text="r\.person\.name"[^>]*:nowrap="true"\/><\/span><span v-if="r\.isMe" :class="c\('lc-me'\)">/);
	});
});
