/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 小さな明るさの地図と、板の後ろの明るさ（90% 点）（小さなUI 仕様 5.5）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { downsampleLuma, regionLum, bandLums, pathRects } from '../luminance-map.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
/** w×h の RGBA。bright(x, y) が true の所を白、ほかを黒にする */
const image = (w, h, bright) => {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const v = bright(x, y) ? 255 : 0;
		px.set([v, v, v, 255], (y * w + x) * 4);
	}
	return px;
};

test('an all-white picture gives 1 in every cell', () => {
	const map = downsampleLuma(new Uint8Array(8 * 4 * 4).fill(255), 8, 4, 2);
	assert.equal(map.w, 4);
	assert.equal(map.h, 2);
	for (const v of map.lum) near(v, 1);
});

test('the right half of a half-bright picture reads bright', () => {
	const map = downsampleLuma(image(8, 4, x => x >= 4), 8, 4, 2);
	assert.ok(regionLum(map, { left: 200, top: 0, right: 400, bottom: 200 }, { w: 400, h: 200 }) >= 0.99);
	assert.ok(regionLum(map, { left: 0, top: 0, right: 200, bottom: 200 }, { w: 400, h: 200 }) <= 0.01);
});

test('a rectangle off the screen has no value', () => {
	const map = downsampleLuma(image(8, 4, () => true), 8, 4, 2);
	assert.equal(regionLum(map, { left: 500, top: 0, right: 600, bottom: 100 }, { w: 400, h: 200 }), null);
	assert.equal(regionLum(map, { left: 0, top: -90, right: 100, bottom: -10 }, { w: 400, h: 200 }), null);
});

test('a rectangle half off the screen is decided by the cells inside', () => {
	const map = downsampleLuma(image(8, 4, x => x < 4), 8, 4, 2);
	assert.ok(regionLum(map, { left: -200, top: 0, right: 200, bottom: 200 }, { w: 400, h: 200 }) >= 0.99);
});

test('the value is the 90th percentile of the cells', () => {
	const map = { w: 10, h: 1, lum: Float32Array.from([0.5, 0.1, 0.9, 0, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6]) };
	near(regionLum(map, { left: 0, top: 0, right: 10, bottom: 1 }, { w: 10, h: 1 }, 0.9), 0.8);
});

test('bands run from top to bottom', () => {
	const map = downsampleLuma(image(4, 12, (x, y) => y < 6), 4, 12, 2);
	const bands = bandLums(map, { left: 0, top: 0, right: 200, bottom: 600 }, { w: 200, h: 600 });
	assert.equal(bands.length, 3);
	assert.ok(bands[0] >= 0.99, `top ${bands[0]}`);
	assert.ok(bands[2] <= 0.01, `bottom ${bands[2]}`);
});

// 動いている板（昇るカプセル）は、地図の間合いと寄せの遅れの分だけ、行く先でも測る。
// 通り道をまとめた広い範囲で測ると、90% 点が暗いマスに薄まるので、板の大きさのまま道の途中と先で測る
const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
const VIEW = { w: 1000, h: 600 };

test('a board that does not move is measured where it is', () => {
	assert.deepEqual(pathRects(box(100, 300, 80, 20), box(100, 300, 80, 20), 400, { leadMs: 1000, view: VIEW }), [box(100, 300, 80, 20)]);
});

test('a rising board is also measured halfway and at the end of the lead time', () => {
	// 0.4 秒で 8px 上へ → 0.5 秒先は 10px 上、1 秒先は 20px 上
	assert.deepEqual(pathRects(box(100, 300, 80, 20), box(100, 308, 80, 20), 400, { leadMs: 1000, view: VIEW }), [box(100, 300, 80, 20), box(100, 300, 80, 20), box(100, 290, 80, 20), box(100, 280, 80, 20)]);
});

test('a board seen for the first time is measured where it is', () => {
	assert.deepEqual(pathRects(box(100, 300, 80, 20), null, 400, { leadMs: 1000, view: VIEW }), [box(100, 300, 80, 20)]);
});

test('a jump (page switch, relayout) is not taken as movement', () => {
	// 0.4 秒で 400px は動きではなく置き直し
	assert.deepEqual(pathRects(box(100, 300, 80, 20), box(100, 700, 80, 20), 400, { leadMs: 1000, view: VIEW }), [box(100, 300, 80, 20)]);
});

test('a bright spot ahead is not diluted by dark cells along the way', () => {
	// 上の 1 段だけ明るい 10×10。板は一番下の段にいて、先読みの 1.5 秒で一番上まで上がる。
	// 通り道をまとめた 100 マスでは明るいのが 1 割に届かず 90% 点は 0 になるが、行く先の板の所は明るい
	const map = downsampleLuma(image(10, 10, (x, y) => y === 0), 10, 10, 1);
	const view = { w: 10, h: 10 };
	const rects = pathRects(box(0, 9, 10, 1), box(0, 11.4, 10, 1), 400, { leadMs: 1500, view });
	near(Math.max(...rects.map(r => regionLum(map, r, view))), 1);
	near(regionLum(map, box(0, 0, 10, 10), view), 0);
});

test('a moving board is measured with room around it, so its edges do not step into brighter cells unseen', () => {
	// 横に揺れたり大きくなったりする分。pad だけ四方に広げる
	const pad = { x: 14, y: 18 };
	// 広げた範囲は 90% 点が暗いマスに薄まることがあるので、今の位置はそのままの大きさでも測る
	assert.deepEqual(pathRects(box(100, 300, 80, 20), box(100, 308, 80, 20), 400, { leadMs: 1000, view: VIEW, pad }), [box(100, 300, 80, 20), box(86, 282, 108, 56), box(86, 272, 108, 56), box(86, 262, 108, 56)]);
	// 止まっている板は広げない
	assert.deepEqual(pathRects(box(100, 300, 80, 20), box(100, 300, 80, 20), 400, { leadMs: 1000, view: VIEW, pad }), [box(100, 300, 80, 20)]);
});

test('the lead is capped, so a short slide-in is not extrapolated far past where it stops', () => {
	// 0.4 秒で 100px 上へ → 1 秒先は 250px だが、先読みは maxShift（60px）まで
	const rects = pathRects(box(100, 300, 80, 20), box(100, 400, 80, 20), 400, { leadMs: 1000, view: VIEW, maxShift: { x: 56, y: 60 } });
	assert.deepEqual(rects, [box(100, 300, 80, 20), box(100, 300, 80, 20), box(100, 270, 80, 20), box(100, 240, 80, 20)]);
});
