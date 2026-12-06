/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルの島（left-island.js）：胴に何を出すか、どの大きさか、右上のカプセルの下へ回り込むときの首。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { leftBody } from '../left-island.js';

// 390×844 の縦向き：左のカプセルは左 11・上 11・高さ 48、右上のカプセルは左 147・下 59
const BASE = { left: 11, top: 11, capH: 48, rightLeft: 147, rightBottom: 59, rightBody: null };

test('with nothing to show, the left capsule is just its row', () => {
	assert.deepEqual(leftBody({ ...BASE, roster: null }), { kind: null, bodyW: 0, bodyH: 0, neck: 0, innerH: 0 });
});

test('the people list opens a body; reaching under the right capsule grows a neck so it starts 8px below it', () => {
	assert.deepEqual(leftBody({ ...BASE, roster: { w: 320, h: 500 } }), { kind: 'roster', bodyW: 320, bodyH: 8 + 500, neck: 8, innerH: 500 });
	// 横向き：右上のカプセルは遠いので首は要らない
	assert.deepEqual(leftBody({ ...BASE, rightLeft: 531, rightBottom: 63, capH: 52, roster: { w: 320, h: 300 } }), { kind: 'roster', bodyW: 320, bodyH: 300, neck: 0, innerH: 300 });
	// 人の一覧は、右の島の胴があっても出す（一覧を開くと右の板は閉じる）
	assert.equal(leftBody({ ...BASE, rightBody: { left: 62 }, roster: { w: 320, h: 500 } }).kind, 'roster');
});

test('the side menu wins over the people list, and grows a neck under the right capsule too', () => {
	const r = leftBody({ ...BASE, menu: { w: 290, h: 900 }, roster: { w: 320, h: 500 } });
	assert.equal(r.kind, 'menu');
	assert.equal(r.neck, 8);
	assert.equal(r.bodyW, 290);
});

test('each panel is capped at its own bottom margin below the neck, and innerH is the height the panel gets', () => {
	// 390×844：頭の下 59、首 8 で胴は 67 から。メニューは画面の下から 16px まで → 844 − 16 − 67 = 761
	const m = leftBody({ ...BASE, viewH: 844, menu: { w: 290, h: 900, bottom: 16 }, roster: null });
	assert.equal(m.innerH, 761);
	assert.equal(m.bodyH, 8 + 761);
	// 人の一覧は入力バーに届かない（下から 108px）。中身が短ければ中身の高さのまま
	assert.equal(leftBody({ ...BASE, viewH: 844, roster: { w: 320, h: 900, bottom: 108 } }).innerH, 844 - 108 - 67);
	assert.equal(leftBody({ ...BASE, viewH: 844, roster: { w: 320, h: 300, bottom: 108 } }).innerH, 300);
	// 低い画面でも 80px は残す
	assert.equal(leftBody({ ...BASE, viewH: 200, roster: { w: 320, h: 300, bottom: 108 } }).innerH, 80);
});

// ── 階を移る操作盤（フロアの設計 5.1）：左の島の胴の 3 つ目の種類。メニュー＞人の一覧＞操作盤、同時には開かない ──
test('the body can hold the elevator panel, and only one body opens at a time', () => {
	const panel = { w: 168, h: 150 };
	// 390 の縦向きでは、168px の操作盤でも右上のカプセルの下へ届く（11 + 168 > 147 − 8）ので首が伸びる
	assert.deepEqual(leftBody({ ...BASE, panel }), { kind: 'panel', bodyW: 168, bodyH: 8 + 150, neck: 8, innerH: 150 });
	// 横向き・PC では右上のカプセルが遠いので首は要らない
	assert.deepEqual(leftBody({ ...BASE, rightLeft: 531, rightBottom: 63, capH: 52, panel }), { kind: 'panel', bodyW: 168, bodyH: 150, neck: 0, innerH: 150 });
	assert.equal(leftBody({ ...BASE, roster: { w: 280, h: 300 }, panel }).kind, 'roster');
	assert.equal(leftBody({ ...BASE, menu: { w: 290, h: 900 }, panel }).kind, 'menu');
});
