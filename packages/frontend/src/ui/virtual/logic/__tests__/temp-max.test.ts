/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの板を一時的に大きくしたときの板の大きさ（利用者の頼み 2026-12-09）。
// 板を置いてよい上下（上のナビの下〜ページの点の上）いっぱい、横は窓の左右から 16px ずつあけた幅。板の px に直して返す。

import { describe, expect, test } from 'vitest';
import { maxedBox, TEMP_MAX_SIDE } from '../temp-max.js';

describe('maxedBox', () => {
	test('画面の上の大きさを、板の 1px が画面で何 px か（k）で割って板の px にする（切り捨て）', () => {
		// 1440×900、置いてよいのは 75〜856、k = 0.9
		expect(maxedBox({ top: 75, bottom: 856, viewportWidth: 1440, k: 0.9 })).toEqual([Math.floor((1440 - 2 * TEMP_MAX_SIDE) / 0.9), Math.floor(781 / 0.9)]);
	});

	test('縦長の窓（390×844、k = 0.4）でも同じ式', () => {
		expect(maxedBox({ top: 106, bottom: 776, viewportWidth: 390, k: 0.4 })).toEqual([Math.floor(358 / 0.4), Math.floor(670 / 0.4)]);
	});

	test('測れない・あきがないときは null（今の大きさのまま）', () => {
		expect(maxedBox({ top: 500, bottom: 500, viewportWidth: 1440, k: 0.9 })).toBeNull();
		expect(maxedBox({ top: 75, bottom: 856, viewportWidth: 1440, k: 0 })).toBeNull();
		expect(maxedBox({ top: 75, bottom: 856, viewportWidth: 20, k: 0.9 })).toBeNull();
	});
});
