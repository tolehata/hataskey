/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');
const keyframes = (source: string, name: string) => {
	const start = source.indexOf(`@keyframes ${name} {`);
	if (start < 0) throw new Error(`Missing keyframes: ${name}`);
	const end = source.indexOf('\n}', start);
	return source.slice(start, end);
};

// 旗鯖fork(2026-11-26 利用者の指摘): 組み込みの確認
describe('Hatask まわりの直し', () => {
	test('お花の図鑑の詳細は body に出して画面の真ん中に置く（ページの入れ物の container-type が fixed の基準になるため）', () => {
		const source = read('components/hatask/HataskFlowerZukan.vue');
		const modal = source.match(/<MkModal\b[^>]*>/)![0];
		expect(modal).toContain('preferType="dialog"');
		expect(modal).not.toContain('anchorElement');
		expect(modal).toContain(':returnFocusTo="detailSource"');
		const teleport = source.indexOf('<Teleport to="body">');
		expect(teleport).toBeGreaterThan(-1);
		expect(source.indexOf('<MkModal')).toBeGreaterThan(teleport);
		expect(source.indexOf('</Teleport>')).toBeGreaterThan(source.indexOf('</MkModal>'));
		// MkModal の dialog は入れ物を画面いっぱいの flex にするだけ。中身が margin:auto で真ん中に寄る（無いと左に寄って縦に伸びた・実機で確認）
		expect(source).toMatch(/\.detail \{[^}]*\bmargin:auto;/);
		// 入れ物の container-type はそのまま（ページの中の名前の無い @container が、いちばん近いこの入れ物の幅を見ている）
		expect(read('pages/hatask.vue')).toContain('.htk-tabpage{container-type:inline-size}');
	});

	test('Welcome の入れ物は傾いて揺れない（ふわっと現れるだけ）。手の振りは残す', () => {
		const source = read('pages/hatagoes.vue');
		const welcome = keyframes(source, 'lookWelcome');
		expect(welcome).not.toContain('rotate');
		expect(welcome).toContain('opacity: 0');
		expect(keyframes(source, 'lookHand')).toContain('rotate(20deg)');
	});

	// 2026-11-27 段階8g の実機（390・320px）：ロゴが真ん中に置かれて右の検索に重なった（390 で 6px・320 で 40px）。2段目の左右も1段目とずれた
	test('スマホの Hatady の見出しはロゴを × のすぐ右に寄せ、2段目の左右は1段目と同じ 10px', () => {
		const source = read('pages/hatagoes.vue');
		// スマホの見出しは grid（左右が同じ幅で題名が真ん中）。Hatady だけ × ｜ ロゴ（残り全部）｜ 右の4つ
		expect(source).toContain(".lookHeader[data-narrow='true'][data-mode='hatady'] { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 6px; }");
		expect(source).toContain(".lookHeader[data-mode='hatady'][data-narrow='true'] .lookTitle { min-width: 0; text-align: left; }");
		expect(source).toMatch(/\.lookCaseRow\[data-hatady='true'\] \{[^}]*margin: 0 10px 8px;/u);
	});
});
