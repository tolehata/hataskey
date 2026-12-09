/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの操作（拡大｜×）のカプセルを、上のナビの段（左上のカプセルと右上の島のあいだ）に置けるか（利用者の頼み 2026-12-09）。

import { describe, expect, test } from 'vitest';
import { placeTempControls, TEMP_CONTROLS_GAP } from './temp-controls.js';

describe('placeTempControls', () => {
	test('広い窓は、画面の横の真ん中に置く（1440 幅、左のカプセルの右端 260・右の島の左端 1100、幅 106）', () => {
		expect(placeTempControls({ left: 260, right: 1100, viewportWidth: 1440, width: 106 })).toBe(667);
	});

	test('真ん中だとどちらかに寄りすぎて重なるときは、左右のあいだの真ん中に置く', () => {
		// 真ん中（447〜553）は、右の島の左端 560 から 12px あかない
		expect(placeTempControls({ left: 200, right: 560, viewportWidth: 1000, width: 106 })).toBe(327);
	});

	test('あいだが幅＋左右のあき（12px ずつ）に足りなければ置かない（null。板の外の今の場所に出す）', () => {
		expect(placeTempControls({ left: 200, right: 200 + 106 + 2 * TEMP_CONTROLS_GAP - 1, viewportWidth: 800, width: 106 })).toBeNull();
		expect(placeTempControls({ left: 200, right: 200 + 106 + 2 * TEMP_CONTROLS_GAP, viewportWidth: 800, width: 106 })).toBe(212);
	});

	test('スマホの幅（390）で左右がほぼ埋まっているときは置かない', () => {
		expect(placeTempControls({ left: 230, right: 250, viewportWidth: 390, width: 106 })).toBeNull();
	});

	test('測れない値（幅 0・NaN）なら置かない', () => {
		expect(placeTempControls({ left: 260, right: 1100, viewportWidth: 1440, width: 0 })).toBeNull();
		expect(placeTempControls({ left: Number.NaN, right: 1100, viewportWidth: 1440, width: 106 })).toBeNull();
	});
});
