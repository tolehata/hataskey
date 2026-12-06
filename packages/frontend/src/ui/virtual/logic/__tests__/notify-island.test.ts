/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { sheetHeight, bodyHeight, islandWidth, islandGeom, islandPath, createIslandMotion, toastBelowIsland, CAP_PAD, pendingSheetReady } from '../notify-island.js';

const CAP = { capW: 202, capH: 52 };

test('the body is tall enough for the cards and the "N more" pill', () => {
	assert.equal(bodyHeight(0, false), 0);
	assert.equal(bodyHeight(0, true), 0);
	assert.equal(bodyHeight(1, false), 6 + 64 + 8);
	assert.equal(bodyHeight(2, false), 6 + 64 * 2 + 8 + 8);
	assert.equal(bodyHeight(3, true), 6 + 64 * 3 + 8 * 2 + 8 + 30 + 8);
});

test('the island is 330px wide, but keeps 8px from the left edge on narrow screens and never gets narrower than the buttons', () => {
	assert.equal(islandWidth({ viewW: 1440, right: 16, capW: 202 }), 330);
	assert.equal(islandWidth({ viewW: 320, right: 16, capW: 202 }), 320 - 16 + CAP_PAD - 8);
	assert.equal(islandWidth({ viewW: 200, right: 16, capW: 202 }), 202);
});

test('the open island keeps clear of the back button on the left (minLeft), but never gets narrower than the buttons', () => {
	// 390 幅：戻るの右の縁 58 + 8 = 66 より左へは出ない
	assert.equal(islandWidth({ viewW: 390, right: 16, capW: 202, minLeft: 66 }), 390 - 16 + CAP_PAD - 66);
	assert.equal(islandWidth({ viewW: 1440, right: 16, capW: 202, minLeft: 66 }), 330);
	assert.equal(islandWidth({ viewW: 360, right: 16, capW: 300, minLeft: 66 }), 300);
});

test('with no body, the island is just the pill around the buttons', () => {
	const g = islandGeom({ ...CAP, bodyW: 330, bodyH: 0 });
	assert.equal(g.w, 202);
	assert.equal(g.h, 52);
	assert.equal(g.rc, 26);
	assert.equal(g.rbr, 26);
	assert.equal(g.rbl, 26);
	assert.equal(g.rn, 0);
	assert.equal(g.rbt, 0);
});

test('a short body hangs straight down from the buttons; it widens only once it is 44px tall', () => {
	const short = islandGeom({ ...CAP, bodyW: 330, bodyH: 44 });
	assert.equal(short.w, 202);
	assert.equal(short.x1, short.x0);
	const open = islandGeom({ ...CAP, bodyW: 330, bodyH: 200 });
	assert.equal(open.w, 330);
	assert.equal(open.x0, 330 - 202);
	assert.equal(open.x1, 0);
	assert.equal(open.h, 252);
	assert.deepEqual([open.rn, open.rbt, open.rbl, open.rbr], [14, 22, 22, 22]);
});

test('the corners always fit, so the outline never doubles back', () => {
	for (const bodyW of [202, 230, 260, 330]) {
		for (let bodyH = 0; bodyH <= 300; bodyH += 0.5) {
			const g = islandGeom({ ...CAP, bodyW, bodyH });
			const eps = 1e-9;
			assert.ok(g.rn + g.rbt <= g.x0 - g.x1 + eps, `neck ${bodyW}x${bodyH}`);
			assert.ok(g.yStep <= g.h - g.rbl + eps, `left side ${bodyW}x${bodyH}`);
			assert.ok(g.yStep - g.rn >= g.rc - eps, `cap side ${bodyW}x${bodyH}`);
			assert.ok(g.rc + g.rbr <= g.h + eps, `right side ${bodyW}x${bodyH}`);
			assert.ok(g.x1 + g.rbl <= g.w - g.rbr + eps, `bottom ${bodyW}x${bodyH}`);
		}
	}
});

test('the outline changes smoothly as the body grows (no jumps from one corner rule to the next)', () => {
	const keys = ['w', 'h', 'x0', 'x1', 'rc', 'rn', 'rbt', 'rbl', 'rbr', 'yStep'];
	for (const bodyW of [202, 260, 330]) {
		let prev = islandGeom({ ...CAP, bodyW, bodyH: 0 });
		for (let bodyH = 0.25; bodyH <= 300; bodyH += 0.25) {
			const g = islandGeom({ ...CAP, bodyW, bodyH });
			for (const k of keys) assert.ok(Math.abs(g[k] - prev[k]) <= 2, `${k} jumps at ${bodyW}x${bodyH}: ${prev[k]} → ${g[k]}`);
			prev = g;
		}
	}
});

test('the path is one closed outline with the same commands every time', () => {
	const shape = d => d.replace(/[-\d.]+/g, '').replace(/\s+/g, '');
	const a = islandPath(islandGeom({ ...CAP, bodyW: 330, bodyH: 0 }));
	const b = islandPath(islandGeom({ ...CAP, bodyW: 330, bodyH: 200 }));
	assert.match(a, /^M/);
	assert.match(a, /Z$/);
	assert.equal(shape(a), shape(b));
	assert.doesNotMatch(b, /NaN/);
});

const run = (m, ms, target, dt = 16) => {
	const out = [];
	for (let t = 0; t < ms; t += dt) out.push({ ...m.step(dt, target) });
	return out;
};

test('the capsule is always there: closed, the island is just the pill, fully shown', () => {
	const s = createIslandMotion().step(16, { open: false, capW: 200, bodyW: 330, bodyH: 0 });
	assert.equal(s.opacity, 1); assert.equal(s.bodyH, 0); assert.equal(s.bodyW, 200); assert.equal(s.moving, false);
});

test('opening grows the body out of the capsule, then spreads to the card width', () => {
	const m = createIslandMotion(); const T = { open: true, capW: 200, bodyW: 330, bodyH: 222 };
	let s = m.step(16, T); assert.ok(s.bodyH > 0 && s.bodyH < 44); assert.equal(s.bodyW, 200); assert.equal(s.opacity, 1);
	for (let t = 0; t < 1500; t += 16) s = m.step(16, T);
	assert.ok(Math.abs(s.bodyH - 222) < 0.5); assert.ok(Math.abs(s.bodyW - 330) < 0.5); assert.equal(s.opacity, 1);
});

test('closing pulls the body back into the capsule, and the capsule stays', () => {
	const m = createIslandMotion(); const T = { open: true, capW: 200, bodyW: 330, bodyH: 222 };
	for (let t = 0; t < 1500; t += 16) m.step(16, T);
	let s; for (let t = 0; t < 1500; t += 16) s = m.step(16, { ...T, open: false });
	assert.equal(s.bodyH, 0); assert.equal(s.bodyW, 200); assert.equal(s.opacity, 1); assert.equal(s.moving, false);
});

test('long frame gaps (a hidden or slow tab) stay calm and inside sensible bounds', () => {
	const m = createIslandMotion();
	for (const f of run(m, 3000, { open: true, capW: 202, bodyW: 330, bodyH: 150 }, 250)) {
		assert.ok(Number.isFinite(f.bodyH) && f.bodyH >= 0 && f.bodyH <= 150 * 1.1, `bodyH ${f.bodyH}`);
		assert.ok(f.bodyW >= 202 && f.bodyW <= 330 * 1.1, `bodyW ${f.bodyW}`);
	}
});

test('reduced motion: the body appears at once and only its content fades; the capsule stays', () => {
	const m = createIslandMotion(); const T = { open: true, capW: 200, bodyW: 330, bodyH: 222, calm: true };
	let s = m.step(16, T); assert.equal(s.bodyH, 222); assert.equal(s.opacity, 1); assert.ok(s.reveal > 0 && s.reveal < 1);
	s = m.step(200, T); assert.equal(s.reveal, 1);
	s = m.step(16, { ...T, open: false }); assert.equal(s.bodyH, 222); assert.ok(s.reveal < 1);
	s = m.step(200, { ...T, open: false }); assert.equal(s.reveal, 0); assert.equal(s.bodyH, 0); assert.equal(s.opacity, 1);
});

test('the announcement list grows by rows up to five, then scrolls', () => {
	assert.equal(sheetHeight(0), 60); assert.equal(sheetHeight(3), 216);
	assert.equal(sheetHeight(5), 320); assert.equal(sheetHeight(9), 320);
});

test('the toast moves below an open island that reaches the middle of a narrow screen', () => {
	assert.equal(toastBelowIsland({ islandLeft: 66, islandBottom: 140, viewW: 375 }), 148);
});

test('a wide screen keeps the toast where it is', () => {
	assert.equal(toastBelowIsland({ islandLeft: 1099, islandBottom: 140, viewW: 1440 }), null);
});

test('a closed island does not move the toast', () => {
	assert.equal(toastBelowIsland({ islandLeft: 66, islandBottom: 0, viewW: 375 }), null);
});

test('a sheet can ask for its own width (menu, notifications); narrow screens still keep clear of the back button', () => {
	assert.equal(islandWidth({ viewW: 1440, right: 16, capW: 202, want: 420 }), 420);
	assert.equal(islandWidth({ viewW: 390, right: 16, capW: 202, minLeft: 66, want: 420 }), 390 - 16 + CAP_PAD - 66);
	assert.equal(islandWidth({ viewW: 1440, right: 16, capW: 202, want: 120 }), 202);
});

test('a sheet can ask for a body height of its own instead of rows', () => {
	assert.equal(sheetHeight(3), 6 + 46 + 3 * 52 + 8);
	assert.equal(sheetHeight({ height: 500 }), 500);
});

test('a sheet that fits its content (Focus) is the head plus the content, but never taller than the screen allows', async () => {
	const { fitSheetHeight, sheetHeight, SHEET_INSET } = await import('../notify-island.js');
	assert.equal(fitSheetHeight(150, 600), SHEET_INSET + 46 + 150);
	assert.equal(fitSheetHeight(900, 600), 600);
	assert.equal(sheetHeight({ height: fitSheetHeight(150, 600) }) - SHEET_INSET, 46 + 150);
});

test('when the open body reaches under the left capsule, the head grows a neck so the body starts 8px below that capsule', async () => {
	const { islandNeck } = await import('../notify-island.js');
	// 390 幅の縦向き：胴の左 67、左のカプセルは右の縁 169・下の縁 65、胴の上の縁 65
	assert.equal(islandNeck({ bodyLeft: 67, bodyTop: 65, leftRight: 169, leftBottom: 65 }), 8);
	// 胴が左のカプセルより右で終わるなら（横向き・広い画面）、首は伸ばさない
	assert.equal(islandNeck({ bodyLeft: 400, bodyTop: 65, leftRight: 169, leftBottom: 65 }), 0);
	// 左のカプセルがない・胴の上の縁がもう十分下にあるなら 0
	assert.equal(islandNeck({ bodyLeft: 67, bodyTop: 65, leftRight: 0, leftBottom: 0 }), 0);
	assert.equal(islandNeck({ bodyLeft: 67, bodyTop: 80, leftRight: 169, leftBottom: 65 }), 0);
});

test('a neck moves the step down without changing the width, and the body only widens once it is tall enough below the neck', () => {
	assert.deepEqual(islandGeom({ ...CAP, bodyW: 330, bodyH: 200, neck: 0 }), islandGeom({ ...CAP, bodyW: 330, bodyH: 200 }));
	const open = islandGeom({ ...CAP, bodyW: 330, bodyH: 200, neck: 10 });
	assert.equal(open.yStep, 52 + 10);
	assert.equal(open.w, 330);
	assert.equal(open.h, 52 + 200);
	// 首の下の胴が 44px に満たないうちは、並びの幅のまま
	assert.equal(islandGeom({ ...CAP, bodyW: 330, bodyH: 50, neck: 10 }).w, 202);
	// 胴がないときは首があっても帯だけ（閉じた形は変わらない）
	assert.deepEqual(islandGeom({ ...CAP, bodyW: 330, bodyH: 0, neck: 10 }), islandGeom({ ...CAP, bodyW: 330, bodyH: 0 }));
});

test('a short action message stays about two seconds; a longer one stays a little longer, up to four seconds', async () => {
	const { sayDuration } = await import('../notify-island.js');
	assert.equal(sayDuration('音を出します'), 2200);
	assert.equal(sayDuration('いつもの画面に移ります。戻ると焚き火に帰ります（モック）'), 2200 + (28 - 12) * 60);
	assert.equal(sayDuration('あ'.repeat(200)), 4000);
});

test('a message alone grows the head straight down (the width of the buttons); with cards or a sheet it takes their width', async () => {
	const { islandBodyWidth } = await import('../notify-island.js');
	assert.equal(islandBodyWidth({ sheetW: 0, closingW: null, cards: 0, say: true, islandW: 330, capW: 278 }), 278);
	assert.equal(islandBodyWidth({ sheetW: 0, closingW: null, cards: 2, say: true, islandW: 330, capW: 278 }), 330);
	assert.equal(islandBodyWidth({ sheetW: 384, closingW: null, cards: 0, say: true, islandW: 330, capW: 278 }), 384);
	// 板が縮んでいる途中は、その幅のまま（中身の薄れ方をそろえる）
	assert.equal(islandBodyWidth({ sheetW: 0, closingW: 480, cards: 0, say: true, islandW: 330, capW: 278 }), 480);
	assert.equal(islandBodyWidth({ sheetW: 0, closingW: null, cards: 0, say: false, islandW: 330, capW: 278 }), 330);
});

test('the body is the message row, then the sheet or cards, plus the neck; nothing at all means just the band', async () => {
	const { islandBodyTarget } = await import('../notify-island.js');
	assert.equal(islandBodyTarget({ inner: 0, say: 0, neck: 8 }), 0);
	assert.equal(islandBodyTarget({ inner: 0, say: 34, neck: 0 }), 34);
	assert.equal(islandBodyTarget({ inner: 300, say: 34, neck: 8 }), 342);
	assert.equal(islandBodyTarget({ inner: 300, say: 0, neck: 8 }), 308);
});

test('a mirrored island (the left capsule) has the head on the left and the body widening to the right', () => {
	const g = islandGeom({ ...CAP, bodyW: 330, bodyH: 200, neck: 10 });
	const d = islandPath(g, { mirror: true });
	const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
	// 頭は左の縁から並びの幅まで：始まりは頭の左上の角の丸みの終わり（rc）
	assert.ok(d.startsWith(`M${g.w - (g.x0 + g.rc)} 0`), d);
	assert.ok(nums.every(v => v >= 0 && v <= Math.max(g.w, g.h)), d);
	// 右へ鏡に映した形：段は x = 並びの幅（capW）の所にある
	assert.ok(d.includes(` ${g.w - g.x0} ${g.yStep - g.rn}`), d);
	// 閉じた帯は、鏡に映しても同じ形
	const band = islandGeom({ ...CAP, bodyW: 330, bodyH: 0 });
	assert.equal(islandPath(band, { mirror: true }).match(/[MHVAZ]/g).join(''), islandPath(band).match(/[MHVAZ]/g).join(''));
});

test('the next panel opens once the old one has shrunk to what is left (a say row or floating cards), not only at zero', () => {
	// 最後の読み手の I3：知らせの行（28px）が残っていても、縮み終わって止まれば次の板を開く
	assert.equal(pendingSheetReady({ sheetless: true, moving: false, bodyH: 28, targetH: 28 }), true);
	assert.equal(pendingSheetReady({ sheetless: true, moving: false, bodyH: 0, targetH: 0 }), true);
	// まだ縮んでいる・前の板の大きさのまま（閉じた直後のコマ）・前のコマはまだ板があった
	assert.equal(pendingSheetReady({ sheetless: true, moving: true, bodyH: 60, targetH: 28 }), false);
	assert.equal(pendingSheetReady({ sheetless: true, moving: false, bodyH: 320, targetH: 28 }), false);
	assert.equal(pendingSheetReady({ sheetless: false, moving: false, bodyH: 320, targetH: 320 }), false);
});

