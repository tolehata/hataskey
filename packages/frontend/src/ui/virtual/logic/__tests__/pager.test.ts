/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { Pager, ringDistance } from '../pager.js';

const YAW = [0, -0.62, -1.12, -1.6];
const make = (w = 1000) => { const p = new Pager({ pageCount: 4, pageYaw: YAW }); p.setViewportWidth(w); return p; };
const settle = (p, ms = 1000) => { for (let t = 0; t < ms; t += 16) p.update(16); };
const close = (a, b, eps = 0.001) => Math.abs(a - b) < eps;

test('dragging 0.3 of the width moves half a page', () => {
	const p = make();
	p.dragStart(800);
	p.dragMove(500);
	assert.ok(close(p.position, 0.5), `${p.position}`);
	assert.equal(p.dragging, true);
});

test('releasing slowly snaps to the nearest page', () => {
	const p = make();
	p.dragStart(800);
	p.dragMove(500);
	p.dragEnd(0);
	settle(p);
	assert.ok(close(p.position, 1), `${p.position}`);
	assert.equal(p.contentPage, 1);
	assert.equal(p.dragging, false);
});

test('a quick flick to the left moves one page even after a short drag', () => {
	const p = make();
	p.dragStart(500);
	p.dragMove(450);
	p.dragEnd(-0.8);
	settle(p);
	assert.ok(close(p.position, 1), `${p.position}`);
});

test('past the first page the drag only gives 0.3 of the movement', () => {
	const p = make();
	p.dragStart(100);
	p.dragMove(700);
	assert.ok(close(p.position, -0.3), `${p.position}`);
	p.dragEnd(0);
	settle(p);
	assert.ok(close(p.position, 0));
});

test('a width change during a drag keeps the position', () => {
	const p = make(1000);
	p.dragStart(800);
	p.dragMove(500);
	assert.ok(close(p.position, 0.5));
	p.setViewportWidth(500);
	assert.ok(close(p.position, 0.5), 'no jump on resize');
	p.dragMove(440);
	assert.ok(close(p.position, 0.7), `${p.position}`);
});

test('yaw follows the position between pages', () => {
	const p = make();
	p.goTo(1);
	settle(p);
	p.dragStart(600);
	p.dragMove(300);
	assert.ok(close(p.position, 1.5));
	assert.ok(close(p.yaw, -0.87), `${p.yaw}`);
});

test('goTo clamps to the pages that exist', () => {
	const p = make();
	p.goTo(9);
	settle(p);
	assert.ok(close(p.position, 3));
	assert.equal(p.contentPage, 3);
});

test('a pager can open on a middle page (the fire), with pages on both sides', () => {
	const yaw5 = [0.62, 0, -0.62, -1.12, -1.6];
	const p = new Pager({ pageCount: 5, pageYaw: yaw5, initialPage: 1 });
	p.setViewportWidth(1000);
	assert.equal(p.position, 1);
	assert.equal(p.target, 1);
	assert.equal(p.contentPage, 1);
	assert.equal(p.yaw, 0);
	// 右へなぞると左のページ（タイムライン）へ
	p.dragStart(500);
	p.dragMove(900);
	p.dragEnd(1);
	for (let i = 0; i < 120; i++) p.update(16);
	assert.equal(p.position, 0);
	assert.ok(Math.abs(p.yaw - 0.62) < 1e-6);
});

// 動きを減らす設定（instant）: 景色を回さず、ページはその場で切り替わる（その間は画面側でふわっと溶かす）
const makeInstant = () => { const p = new Pager({ pageCount: 4, pageYaw: YAW, initialPage: 1, instant: true }); p.setViewportWidth(1000); return p; };

test('動きを減らす設定を変えたら、移動中のページも目的地で止まり、解除後にまた動く', () => {
	const p = makeInstant();
	p.setInstant(false);
	p.goTo(3);
	p.update(16);
	assert.ok(p.position > 1 && p.position < 3);
	p.setInstant(true);
	assert.equal(p.position, 3);
	p.goTo(0);
	assert.equal(p.position, 0);
});

test('instant mode: goTo switches the page at once, without a spring', () => {
	const p = makeInstant();
	p.goTo(3);
	assert.equal(p.position, 3);
	p.update(16);
	assert.equal(p.position, 3);
});

test('instant mode: the view does not follow the finger, and a long drag switches one page on release', () => {
	const p = makeInstant();
	p.dragStart(800);
	p.dragMove(500);
	assert.equal(p.position, 1, 'no rotation while dragging');
	p.dragEnd(0);
	assert.equal(p.position, 2);
});

test('instant mode: a short drag stays on the page, a fling switches', () => {
	const p = makeInstant();
	p.dragStart(800);
	p.dragMove(760);
	p.dragEnd(0);
	assert.equal(p.position, 1);
	p.dragStart(500);
	p.dragMove(520);
	p.dragEnd(1.2);
	assert.equal(p.position, 0);
});

// 一周の並び（wrap）：9 枚のページが輪になっていて、端がない
const STEP9 = -2 * Math.PI / 9;
const makeRing = (opts = {}) => { const p = new Pager({ pageCount: 9, wrap: true, yawStep: STEP9, initialPage: 0, ...opts }); p.setViewportWidth(1000); return p; };

test('a ring goes from the last page to the first and back', () => {
	const p = makeRing();
	p.step(-1);
	settle(p);
	assert.equal(p.contentPage, 8);
	assert.equal(p.position, -1);
	p.step(1);
	p.step(1);
	settle(p);
	assert.equal(p.contentPage, 1);
});

test('a ring has no edge resistance', () => {
	const p = makeRing();
	p.dragStart(100);
	p.dragMove(700);
	assert.ok(close(p.position, -1), `${p.position}`);
});

test('the yaw does not jump across the seam', () => {
	const p = makeRing();
	p.step(-1);
	let prev = p.yaw;
	for (let t = 0; t < 1500; t += 16) {
		p.update(16);
		assert.ok(p.yaw >= prev - 1e-12, `${p.yaw} < ${prev}`);
		assert.ok(p.yaw - prev < 0.05, `一コマで ${p.yaw - prev}`);
		prev = p.yaw;
	}
	assert.ok(close(p.yaw, 2 * Math.PI / 9, 1e-9), `${p.yaw}`);
});

test('goTo takes the short way round', () => {
	const p = makeRing();
	p.step(-1);
	settle(p);
	p.goTo(1);
	assert.equal(p.target, 1);
	settle(p);
	assert.equal(p.contentPage, 1);
});

test('ringDistance measures around the ring', () => {
	assert.equal(ringDistance(0, 8, 9), 1);
	assert.equal(ringDistance(0.5, 8.5, 9), 1);
	assert.equal(ringDistance(4, 0, 9), 4);
	assert.equal(ringDistance(-1, 8, 9), 0);
});

test('a fling across the seam lands on a page', () => {
	const p = makeRing();
	p.dragStart(500);
	p.dragMove(560);
	assert.ok(close(p.position, -0.1), `${p.position}`);
	p.dragEnd(1);
	settle(p);
	assert.equal(p.contentPage, 8);
	assert.equal(p.position, -1);
});

test('pressing a key many times keeps going the same way', () => {
	const p = makeRing();
	for (let i = 0; i < 7; i++) p.step(1);
	assert.equal(p.target, 7);
	settle(p, 2000);
	assert.equal(p.contentPage, 7);
	assert.ok(close(p.yaw, 7 * STEP9, 1e-9), `${p.yaw}`);
});

test('an instant ring switches across the seam at once', () => {
	const p = makeRing({ instant: true });
	p.goTo(8);
	assert.equal(p.position, -1);
	assert.equal(p.contentPage, 8);
	assert.equal(p.targetPage, 8);
});

test('step stops at the ends when the pages are not a ring', () => {
	const p = make();
	p.step(-1);
	assert.equal(p.target, 0);
	p.step(5);
	assert.equal(p.target, 3);
	assert.equal(p.targetPage, 3);
});

test('setRing moves onto a new ring at once and keeps taking the short way round', () => {
	const p = new Pager({ pageCount: 9, pageYaw: [], wrap: true, yawStep: -2 * Math.PI / 9, initialPage: 3 });
	p.setRing(5, -2 * Math.PI / 5, 2);
	assert.equal(p.position, 2); assert.equal(p.contentPage, 2); assert.equal(p.targetPage, 2);
	assert.ok(Math.abs(p.yaw - 2 * (-2 * Math.PI / 5)) < 1e-9);
	p.goTo(4); for (let i = 0; i < 200; i++) p.update(16);
	p.goTo(0); assert.equal(p.target, 5);
});

// ── 臨時のページ（設計 4.9）：輪の間隔を時間で動かす。足すページの幅は 0 から広がり、消すページの幅は 0 まで縮んでから抜ける ──
import { ringYawStep } from '../page-ring.js';

const ringPager = (n, page) => new Pager({ pageCount: n, wrap: true, yawStep: ringYawStep(n), initialPage: page });

test('a new slot widens from nothing, so the view never jumps and ends on the new spacing', () => {
	const p = ringPager(9, 3);
	const y0 = p.yaw;
	p.insertPage(4, { animateMs: 500 });
	assert.equal(p.pageCount, 10);
	assert.ok(close(p.yaw, y0), 'inserting does not move the view');
	assert.ok(close(p.yawOf(3), p.yaw), 'the current page stays in front');
	let last = p.yaw;
	for (let t = 0; t < 500; t += 16) {
		p.update(16);
		assert.ok(Math.abs(p.yaw - last) < 0.02, `jumped ${p.yaw - last}`);
		assert.ok(close(p.yawOf(3), p.yaw), 'the current page stays in front while the spacing moves');
		last = p.yaw;
	}
	settle(p, 100);
	for (let i = 0; i < 10; i++) assert.ok(close(p.yawOf(i), i * ringYawStep(10)), `page ${i}`);
	assert.ok(close(p.yaw, 3 * ringYawStep(10)));
});

test('the new slot starts on top of its right neighbour, and pages to its right keep their place at first', () => {
	const p = ringPager(9, 6);
	const before = [...Array(9)].map((_, i) => i * ringYawStep(9));
	p.insertPage(2, { animateMs: 500 });
	assert.ok(close(p.position, 7), 'the view keeps looking at the same page (now one further along)');
	assert.ok(close(p.yaw, before[6]));
	assert.ok(close(p.yawOf(2), before[2]));
	assert.ok(close(p.yawOf(3), before[2]));
	assert.ok(close(p.yawOf(8), before[7]));
	assert.ok(close(p.yawOf(0), 0), 'the fire stays at 0');
});

test('a closing slot narrows to nothing, then drops out and says so once; the view does not jump when it drops', () => {
	const p = ringPager(10, 6);
	let done = 0;
	p.removePage(4, { animateMs: 500, onDone: () => done++ });
	p.update(250);
	assert.equal(p.pageCount, 10);
	assert.ok(p.yawOf(5) > 5 * ringYawStep(10) && p.yawOf(5) < 4 * ringYawStep(9) + 1e-9, 'the slot is half shut');
	let last = p.yaw;
	for (let t = 250; t < 600; t += 16) {
		p.update(16);
		assert.ok(Math.abs(p.yaw - last) < 0.02, `jumped ${p.yaw - last}`);
		last = p.yaw;
	}
	assert.equal(done, 1);
	assert.equal(p.pageCount, 9);
	assert.ok(close(p.position, 5), 'pages right of the dropped one shift back by one');
	for (let i = 0; i < 9; i++) assert.ok(close(p.yawOf(i), i * ringYawStep(9)), `page ${i}`);
	settle(p, 200);
	assert.equal(done, 1);
});

test('without animation a slot is added or dropped at once', () => {
	const p = ringPager(5, 1);
	p.insertPage(2, { animateMs: 0 });
	assert.equal(p.pageCount, 6);
	assert.ok(close(p.yawOf(2), 2 * ringYawStep(6)));
	let done = 0;
	p.removePage(2, { animateMs: 0, onDone: () => done++ });
	assert.equal(done, 1);
	assert.equal(p.pageCount, 5);
	assert.ok(close(p.yawOf(4), 4 * ringYawStep(5)));
});

test('a slot can open while another closes (a fourth temporary page pushes out the oldest)', () => {
	const p = ringPager(12, 2);
	let done = 0;
	p.removePage(5, { animateMs: 500, onDone: () => done++ });
	p.insertPage(3, { animateMs: 500 }); // 閉じている途中のページは 6 番へずれる
	assert.equal(p.pageCount, 13);
	settle(p, 700);
	assert.equal(done, 1);
	assert.equal(p.pageCount, 12);
	for (let i = 0; i < 12; i++) assert.ok(close(p.yawOf(i), i * ringYawStep(12)), `page ${i}`);
});

// 回っている間（なぞっている・行き先へ寄っていく・ページの出入りで間隔が動く）は moving。
// 景色の自動調整は、回っている間のコマを数えない（2026-12-09 利用者の指摘「Safari で左右に切り替えると後ろの景色がガビガビ」：
// 回すたびに 1 コマが重くなり、自動調整が 3D の解像度を下げたまま戻らなかった）
test('moving is true while dragging, while easing toward the target and while slots animate, and false once settled', () => {
	const p = make();
	assert.equal(p.moving, false);
	p.dragStart(800);
	assert.equal(p.moving, true);
	p.dragMove(500);
	p.dragEnd(0);
	assert.equal(p.moving, true);
	p.update(16);
	assert.equal(p.moving, true);
	settle(p);
	assert.equal(p.moving, false);
	p.goTo(2);
	assert.equal(p.moving, true);
	settle(p);
	assert.equal(p.moving, false);
});

test('moving is true while a page slides in, even when the position does not change', () => {
	const p = ringPager(9, 3);
	p.insertPage(4, { animateMs: 500 });
	assert.equal(p.moving, true);
	settle(p);
	assert.equal(p.moving, false);
});
