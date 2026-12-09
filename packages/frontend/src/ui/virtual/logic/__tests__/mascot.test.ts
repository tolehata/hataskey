/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// マスコット専用の椅子（mascot.js）：どれを座らせるかの保存、絵のどこを座面に合わせるか、板の大きさと置き場所。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { MASCOT_SEAT, mascotChairYaw, loadMascotChoice, saveMascotChoice, measureArt, seatLineFor, placeArt } from '../mascot.js';

const memory = () => {
	const m = new Map();
	return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
};

/** w×h の透明な絵に、[x0, x1)×[y0, y1) の不透明な四角を描く */
const art = (w, h, rects) => {
	const d = new Uint8ClampedArray(w * h * 4);
	for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[(y * w + x) * 4 + 3] = 255;
	return d;
};

test('the chosen mascot is remembered as sample or nothing, and broken storage reads as nothing', () => {
	const s = memory();
	assert.equal(loadMascotChoice(s), null);
	saveMascotChoice(s, 'sample');
	assert.equal(loadMascotChoice(s), 'sample');
	saveMascotChoice(s, null);
	assert.equal(loadMascotChoice(s), null);
	assert.equal(s.m.size, 0);
	// 知らない値・壊れた保存は「なし」
	s.setItem('campfire-mock:mascot', 'file');
	assert.equal(loadMascotChoice(s), null);
	const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
	assert.equal(loadMascotChoice(broken), null);
	assert.doesNotThrow(() => saveMascotChoice(broken, 'sample'));
});

test('the mascot chair sits on the near left of the fire and turns its front toward the viewer', () => {
	// 火（0, −0.6）より手前・左
	assert.ok(MASCOT_SEAT.x < -0.4 && MASCOT_SEAT.x > -1.0);
	assert.ok(MASCOT_SEAT.z > 0);
	// 椅子の前は −z。回したあとの前の向きが、カメラ（0, 4）の側を向く
	const yaw = mascotChairYaw();
	const front = [-Math.sin(yaw), -Math.cos(yaw)];
	const toCam = [0 - MASCOT_SEAT.x, 4 - MASCOT_SEAT.z];
	const cos = (front[0] * toCam[0] + front[1] * toCam[1]) / Math.hypot(...toCam);
	assert.ok(cos > 0.9, `cos ${cos}`);
});

test('measureArt finds the opaque box and centres on the torso, not on a raised arm', () => {
	// 100×100：胴（x 40〜80・y 50〜95）と、上げた腕（x 5〜20・y 10〜60）
	const m = measureArt(art(100, 100, [[40, 50, 80, 95], [5, 10, 20, 60]]), 100, 100);
	assert.equal(m.top, 0.1);
	assert.equal(m.bottom, 0.95);
	assert.equal(m.left, 0.05);
	assert.equal(m.right, 0.8);
	// 下の帯（胴だけ）の真ん中：x 40〜79 の平均 59.5 → 画素の中心で 0.6
	assert.ok(Math.abs(m.anchorX - 0.6) < 1e-9, `anchorX ${m.anchorX}`);
	// 何も描いていない絵
	assert.equal(measureArt(art(10, 10, []), 10, 10), null);
});

test('a bust sits on its bottom edge; a tall full-body picture sits a little above its middle', () => {
	assert.equal(seatLineFor({ top: 0.1, bottom: 0.95, aspect: 1 }), 0.95);
	// 縦長（高さが幅の 1.4 倍より大きい）は全身とみなし、上から 55% の所（腰）を座面に
	const full = seatLineFor({ top: 0.05, bottom: 0.95, aspect: 0.5 });
	assert.ok(Math.abs(full - (0.05 + 0.55 * 0.9)) < 1e-9, `full ${full}`);
});

test('placeArt sizes the plane so the part above the seat is the given height, with the seat point at the anchor', () => {
	const p = placeArt({ top: 0.1, anchorX: 0.6, seatLine: 0.9, aspect: 1, height: 0.5 });
	// 座面より上に見える部分（0.1〜0.9 = 板の 0.8）が 0.5m
	assert.ok(Math.abs(p.h * 0.8 - 0.5) < 1e-9);
	assert.ok(Math.abs(p.w - p.h) < 1e-9);
	// 板の真ん中は、座面の点から左へ 0.1 板、上へ 0.4 板
	assert.ok(Math.abs(p.dx - -0.1 * p.w) < 1e-9, `dx ${p.dx}`);
	assert.ok(Math.abs(p.dy - 0.4 * p.h) < 1e-9, `dy ${p.dy}`);
	// 板の uv で、座面より下を切る線（uv の y は下が 0）
	assert.ok(Math.abs(p.clipV - 0.1) < 1e-9);
});

test('a set of pictures drawn at the same scale keeps one frame size, so a tall umbrella does not shrink the character', () => {
	const a = placeArt({ top: 0.05, anchorX: 0.7, seatLine: 0.97, aspect: 1, height: 0.4, frameH: 0.6 });
	const b = placeArt({ top: 0.3, anchorX: 0.5, seatLine: 0.95, aspect: 1, height: 0.4, frameH: 0.6 });
	assert.equal(a.h, 0.6);
	assert.equal(b.h, 0.6);
	assert.ok(Math.abs(a.dy - 0.47 * 0.6) < 1e-9);
	assert.ok(Math.abs(a.dx - -0.2 * 0.6) < 1e-9);
});
