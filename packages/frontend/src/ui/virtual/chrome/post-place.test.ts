/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋ をガラスの板のすぐ右に置く位置の決め方（chrome/post-place.ts）。
import { describe, expect, test } from 'vitest';
import { POST_GAP, POST_MARGIN, POST_SIZE, postPlace } from './post-place.js';

describe('postPlace：板のすぐ右', () => {
	test('入りきるとき：板の右の縁のすぐ外（すき間 16px）に、板の下の端にそろえて置く', () => {
		expect(postPlace({ rect: { right: 700, bottom: 640 }, vw: 1280, vh: 768 })).toEqual({ left: 716, bottom: 128 });
	});

	test('ちょうど入るとき（右の縁＋16＋54＋右の余白 16 が窓の幅と同じ）は置く。1px 足りなければ右下の角（null）', () => {
		expect(POST_GAP + POST_SIZE + POST_MARGIN).toBe(86);
		expect(postPlace({ rect: { right: 1014, bottom: 600 }, vw: 1100, vh: 700 })).toEqual({ left: 1030, bottom: 100 });
		expect(postPlace({ rect: { right: 1015, bottom: 600 }, vw: 1100, vh: 700 })).toBeNull();
	});

	test('入りきらないとき（スマホ・縦長の窓）は null（今どおり右下の角）', () => {
		expect(postPlace({ rect: { right: 375, bottom: 700 }, vw: 390, vh: 800 })).toBeNull();
		expect(postPlace({ rect: { right: 700, bottom: 900 }, vw: 760, vh: 1000 })).toBeNull();
	});

	test('板の下の端が窓の下にはみ出すときは、下の余白まで上げる。窓の上へも出ない', () => {
		expect(postPlace({ rect: { right: 500, bottom: 790 }, vw: 1280, vh: 768 })).toEqual({ left: 516, bottom: POST_MARGIN });
		expect(postPlace({ rect: { right: 500, bottom: 10 }, vw: 1280, vh: 768 })).toEqual({ left: 516, bottom: 768 - POST_SIZE - POST_MARGIN });
	});

	test('小数の四角は整数に丸める', () => {
		expect(postPlace({ rect: { right: 700.4, bottom: 640.6 }, vw: 1280, vh: 768 })).toEqual({ left: 716, bottom: 127 });
	});
});
