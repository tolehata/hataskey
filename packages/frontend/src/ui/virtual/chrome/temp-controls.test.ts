/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 臨時のページの操作（拡大｜×）のカプセルを、上のナビの段（左上のカプセルと右上の島のあいだ）に置けるか（利用者の頼み 2026-12-09）。

import { describe, expect, test } from 'vitest';
import { placeTempControls, settledClusterLeft, TEMP_CONTROLS_GAP } from './temp-controls.js';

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

// 2026-12-10：焚き火のページから臨時のページへ移ると、右上の並びの焚き火へ戻るボタン（.cap-home）が 0.38 秒かけて幅 0 → 42px に伸びる。
// 伸びる前の幅で置けると決めると、境目の窓幅では伸びきったところで入らなくなり、上の段のカプセルが消えて板の外に出直し、板が跳ぶ。
// カプセルを出すのは臨時のページ（焚き火のページではない）だけなので、焚き火へ戻るボタンは伸びきった幅で見積もる
describe('settledClusterLeft', () => {
	test('焚き火へ戻るボタンが幅 0・margin -8px のときは、伸びきった分（42＋8＝50px）だけ左に見積もる', () => {
		expect(settledClusterLeft({ left: 700, tight: false, home: { width: 0, margin: -8 }, ann: null })).toBe(650);
	});

	test('伸びる途中（幅 20・margin -4）は、残りの 22＋4＝26px だけ左に見積もる', () => {
		expect(settledClusterLeft({ left: 676, tight: false, home: { width: 20, margin: -4 }, ann: null })).toBe(650);
	});

	test('伸びきっていれば今の左端のまま', () => {
		expect(settledClusterLeft({ left: 650, tight: false, home: { width: 42, margin: 0 }, ann: null })).toBe(650);
	});

	test('詰めた並び（tight）では、ボタンは 38px で見積もる', () => {
		expect(settledClusterLeft({ left: 700, tight: true, home: { width: 0, margin: -8 }, ann: null })).toBe(654);
	});

	test('お知らせのボタンは、出す印（shown）があるときだけ伸びきった幅で見積もる', () => {
		expect(settledClusterLeft({ left: 700, tight: false, home: { width: 42, margin: 0 }, ann: { width: 0, margin: -8, shown: true } })).toBe(650);
		expect(settledClusterLeft({ left: 700, tight: false, home: { width: 42, margin: 0 }, ann: { width: 0, margin: -8, shown: false } })).toBe(700);
	});

	test('境目の窓幅でも、伸びる前と伸びきった後で置けるかどうかが変わらない', () => {
		const row = 250, vw = 680, width = 102;
		const before = placeTempControls({ left: row, right: settledClusterLeft({ left: 545, tight: false, home: { width: 0, margin: -8 }, ann: null }) - 5, viewportWidth: vw, width });
		const after = placeTempControls({ left: row, right: settledClusterLeft({ left: 495, tight: false, home: { width: 42, margin: 0 }, ann: null }) - 5, viewportWidth: vw, width });
		expect(before).toBe(after);
	});
});
