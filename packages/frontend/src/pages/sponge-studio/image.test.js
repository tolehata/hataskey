// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { makeMold } from './mold.js';
import { cutout, photoField, brush, prepareMold, checkPhoto } from './image.js';
import { World } from './physics.js';
import { makeSurface } from './surface.js';

test('角丸なしの全面型は全画素が不透明で工房に置ける', () => {
	const m = makeMold({ radius: 0 });
	assert.equal(m.mask[0], 255);
	assert.ok(m.mask.every((v) => v === 255));
	assert.equal(new World(m).cols.length, 24 * 15);
});

const photo = (w, h, paint) => {
	const data = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), 4 * (y * w + x));
	return data;
};

test('外周から色が連続する部分を外す。囲まれた同じ色と中央は残す', () => {
	const mask = cutout(
		photo(101, 101, (x, y) => {
			const d = Math.hypot(x - 50, y - 50);
			return d > 32 || d < 8 ? [195 + x / 2, 141 + y, 128 + x, 255] : [195, 71, 60, 255];
		}),
		101,
		101,
	);
	assert.ok(mask instanceof Uint8Array);
	assert.equal(mask[0], 0);
	assert.equal(mask[50 + 50 * 101], 255);
	assert.equal(mask[50 + 30 * 101], 255);
	assert.equal(mask[50 + 15 * 101], 0);
});
test('透過と部分透明を尊重。透明部の隠れた色を残す筆で引き戻さない', () => {
	const p = photo(48, 48, (x) => [30, 210, 50, x < 10 ? 0 : x === 10 ? 138 : 255]);
	const mask = cutout(p, 48, 48);
	assert.equal(mask[0], 0);
	assert.equal(mask[10], 138);
	const field = photoField(p, 48, 48);
	brush(field, { x: 10, y: 0, radius: 15, tool: 'erase' });
	assert.equal(field.mask[10], 0);
	brush(field, { x: 10, y: 0, radius: 15, tool: 'keep' });
	assert.equal(field.mask[10], 138);
	assert.equal(field.mask[0], 0);
});
test('透明な写真、空の型、細すぎる型は理由を示す。筆で直して再試行できる', () => {
	assert.throws(() => cutout(new Uint8Array(100 * 100 * 4), 100, 100), { code: 'photoTransparent' });
	const m = makeMold({ width: 100, height: 100, mask: new Uint8Array(10000) });
	assert.throws(() => prepareMold(m), { code: 'photoEmpty' });
	m.mask.fill(255, 0, 100);
	assert.throws(() => prepareMold(m), { code: 'photoTooThin' });
	brush(m, { tool: 'keep', x: 50, y: 20, radius: 24 });
	assert.ok(new World(prepareMold(m)).cols.length > 8);
});
test('縁をまたいでも反対側へ漏れない。丸い筆でへこませても裏に抜けず、穴は埋まらない', () => {
	const field = makeMold({ width: 100, height: 60, radius: 0 });
	field.mask[100 * 30 + 1] = 0;
	for (let n = 0; n < 50; n++) brush(field, { tool: 'dent', x: 0, y: 30, radius: 8 });
	assert.ok(field.relief[3000] >= 0.23999 && field.relief[3000] < 0.5);
	assert.equal(field.relief[3001], 1);
	assert.equal(field.relief[2999], 1);
	assert.equal(field.relief[3009], 1);
	assert.equal(field.relief[3507], 1);
	brush(field, { x: -10, y: 30, radius: 8, tool: 'erase' });
	assert.equal(field.mask[2990], 255);
});
test('盛るほど厚く重くなる。ならす筆が山と谷の差を減らす', () => {
	const field = makeMold({ width: 99, height: 99, radius: 0 });
	const dry = new World(field).totals().dry;
	for (let n = 0; n < 3; n++) brush(field, { tool: 'raise', x: 49, y: 49, radius: 16 });
	const peak = field.relief[4900];
	assert.ok(peak > 1.3 && new World(field).totals().dry > dry);
	brush(field, { tool: 'smooth', x: 49, y: 49, radius: 20 });
	assert.ok(field.relief[4900] < peak && field.relief[4900] > 1);
});
test('余白のある被写体の縦横比、穴、凹凸を保つ。作品には背景色と作業データを含めない', () => {
	const m = photoField(
		photo(640, 420, (x, y) => (x >= 135 && y >= 200 && x < 183 && y < 232 ? [233, 99, 80, 255] : [14, 16, 201, 0])),
		640,
		420,
	);
	brush(m, { x: 159, y: 216, tool: 'erase', radius: 7 });
	brush(m, { x: 144, y: 207, tool: 'raise', radius: 6 });
	const output = prepareMold(m);
	assert.equal(output.width, 48);
	assert.equal(output.height, 32);
	assert.ok(Math.abs(output.sx / output.sy - 1.5) < 1e-5 && output.sx === 4.4);
	const hole = 24 + 16 * 48;
	assert.equal(output.mask[hole], 0);
	assert.ok(output.relief[9 + 7 * 48] > 1.1);
	assert.ok(output.pixels.every((v, i) => output.mask[i >> 2] >= 128 || v === 0));
	assert.equal(m.pixels[4 * (159 + 216 * 640)], 233);
	assert.equal(new World(output).cell(12, 8), undefined);
	const order = prepareMold(m, { crop: false });
	assert.equal(order.width, 640);
	assert.equal(order.height, 420);
	order.pixels.fill(11);
	assert.equal(m.pixels[4 * (159 + 216 * 640)], 233);
});
test('入力の上限をデコード前に調べる。MIME だけでは受け付けない', () => {
	const p = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 32, 0, 0, 0, 32, 0]);
	assert.throws(() => checkPhoto(p), { code: 'photoTooLarge' });
	assert.throws(() => checkPhoto(new Uint8Array(80)), { code: 'photoFormat' });
});

test('勾配のある明るい背景に似た明るさの花があっても、色相をまたがない', () => {
	const mask = cutout(
		photo(140, 140, (x, y) => {
			const t = Math.max(0, Math.min(1, (37 - Math.hypot(x - 70, y - 70)) * 0.11));
			return [210 + 22 * t, 220 - 80 * t, 230 - 48 * t, 255];
		}),
		140,
		140,
	);
	assert.equal(mask[0], 0);
	assert.equal(mask[70 + 70 * 140], 255);
});

test('全画素が薄い半透明なら不透明度を上げるよう案内し、透明・有効画素と区別する', () => {
	const fade = (alpha) =>
		cutout(
			photo(32, 32, (x) => [20, 130, 80, x > 7 ? alpha : 0]),
			32,
			32,
		);
	assert.throws(() => fade(0), { code: 'photoTransparent' });
	for (const alpha of [1, 64, 127]) assert.throws(() => fade(alpha), { code: 'photoLowOpacity' });
	assert.equal(fade(128)[20], 128);
});

test('画像と画素数が一致しない場合はエラーを区別する', () => {
	assert.throws(() => cutout(new Uint8Array(5), 20, 40), { code: 'photoSizeMismatch' });
});

test('写真の画素が不足したときや物理格子に形が残らないときも、翻訳用の理由を返す', () => {
	assert.throws(() => makeMold({ kind: 'photo', width: 16, height: 16, pixels: new Uint8Array(1) }), {
		code: 'photoSizeMismatch',
	});
	const mask = new Uint8Array(384 * 24);
	for (let i = 0; i < mask.length; i++) if (i % 16 === 0) mask[i] = 255;
	const m = makeMold({ kind: 'photo', width: 384, height: 24, mask });
	assert.throws(() => new World(m), { code: 'photoTooThin' });
	assert.throws(() => new World(prepareMold(m, { crop: false })), { code: 'photoTooThin' });
});

test('市松模様の写真が物理格子に残っても、切り出し後の描画面が空なら作業中の世界を差し替えない', () => {
	// 1画素ずつの透明な余白を除くと288×288。描画格子の全点が4画素の中央に重なる。
	const rgba = photo(290, 290, (x, y) => {
		const inside = x > 0 && x <= 288 && y > 0 && y <= 288;
		return [32, 64, 128, inside && (x + y) % 2 === 0 ? 255 : 0];
	});
	const field = photoField(rgba, 290, 290);
	const before = field.mask.slice();
	const original = new World(makeMold());
	let current = original;
	assert.throws(() => {
		current = new World(prepareMold(field));
	}, { code: 'photoTooThin' });
	assert.equal(current, original);
	assert.deepEqual(field.mask, before);
	// 余白ごと使うとサンプル位置が変わり、同じ写真でも面を作れる。
	const uncropped = new World(prepareMold(field, { crop: false }));
	assert.ok(makeSurface(uncropped).index.length > 0);
});
