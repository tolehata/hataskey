/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ANNOUNCE_MS, OPEN_EASE, cubicBezier, createAnnounceTimeline } from '../announce-phases.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} は ${b} の近く（±${eps}）のはず`);
/** ms だけ、step ずつ時間を送る */
const run = (tl, ms, step = 50) => {
	for (let t = 0; t < ms; t += step) tl.update(Math.min(step, ms - t));
};
/** 開ききるまで送る */
const openUp = tl => run(tl, ANNOUNCE_MS.descend + ANNOUNCE_MS.pause + ANNOUNCE_MS.expand);

test('cubicBezier(.22,1,.36,1) starts at 0, ends at 1 and is past 0.85 halfway', () => {
	const f = cubicBezier(0.22, 1, 0.36, 1);
	near(f(0), 0);
	near(f(1), 1);
	assert.ok(f(0.5) > 0.85, `半分で ${f(0.5)}`);
	// 途中で戻らない
	let prev = 0;
	for (let i = 1; i <= 100; i++) {
		const v = f(i / 100);
		assert.ok(v >= prev - 1e-9, `${i / 100} で ${v} < ${prev}`);
		prev = v;
	}
});

test('opens in order: down, pause, unfold, open', () => {
	const tl = createAnnounceTimeline();
	assert.equal(tl.phase, 'descend');
	assert.equal(tl.openness, 0);
	run(tl, 1300, 100);
	assert.equal(tl.phase, 'descend');
	near(tl.descend, 1300 / 1400);
	run(tl, 100, 100);
	assert.equal(tl.phase, 'pause');
	assert.equal(tl.descend, 1);
	run(tl, 200, 100);
	assert.equal(tl.phase, 'pause');
	run(tl, 100, 100);
	assert.equal(tl.phase, 'expand');
	run(tl, 350, 50);
	assert.equal(tl.phase, 'expand');
	near(tl.openness, 0.5);
	run(tl, 350, 50);
	assert.equal(tl.phase, 'open');
	assert.equal(tl.openness, 1);
	run(tl, 5000, 100);
	assert.equal(tl.phase, 'open');
});

test('checking folds the body back, rests, then shatters for 2 s, then done', () => {
	const tl = createAnnounceTimeline();
	openUp(tl);
	assert.equal(tl.phase, 'open');
	assert.equal(tl.check(), true);
	assert.equal(tl.phase, 'fill');
	assert.equal(tl.fill, 0);
	run(tl, 200);
	assert.equal(tl.phase, 'fill');
	near(tl.fill, 200 / 250);
	assert.equal(tl.openness, 1);
	run(tl, 50);
	assert.equal(tl.phase, 'collapse');
	assert.equal(tl.fill, 1);
	run(tl, 250);
	near(tl.openness, 0.5);
	run(tl, 250);
	assert.equal(tl.phase, 'rest');
	assert.equal(tl.openness, 0);
	run(tl, 150);
	assert.equal(tl.phase, 'rest');
	run(tl, 50);
	assert.equal(tl.phase, 'shatter');
	assert.equal(tl.shatter, 0);
	run(tl, 1000);
	near(tl.shatter, 0.5);
	run(tl, 950);
	assert.equal(tl.phase, 'shatter');
	run(tl, 50);
	assert.equal(tl.phase, 'done');
	assert.equal(tl.shatter, 1);
	run(tl, 1000);
	assert.equal(tl.phase, 'done');
});

test('checking while it is still unfolding folds back from where it was', () => {
	const tl = createAnnounceTimeline();
	run(tl, ANNOUNCE_MS.descend + ANNOUNCE_MS.pause + 350);
	assert.equal(tl.phase, 'expand');
	near(tl.openness, 0.5);
	assert.equal(tl.check(), true);
	run(tl, 250);
	assert.equal(tl.phase, 'collapse');
	near(tl.openness, 0.5);
	run(tl, 200);
	assert.equal(tl.phase, 'collapse');
	near(tl.openness, 0.1);
	run(tl, 50);
	assert.equal(tl.phase, 'rest');
	assert.equal(tl.openness, 0);
});

test('a second check does nothing', () => {
	const tl = createAnnounceTimeline();
	openUp(tl);
	assert.equal(tl.check(), true);
	run(tl, 100);
	const fill = tl.fill;
	assert.equal(tl.check(), false);
	assert.equal(tl.phase, 'fill');
	assert.equal(tl.fill, fill);
	run(tl, 150 + 500 + 200);
	assert.equal(tl.phase, 'shatter');
	assert.equal(tl.check(), false);
	assert.equal(tl.phase, 'shatter');
	assert.equal(tl.shatter, 0);
});

test('with reduced motion the body shows at once and it just fades', () => {
	const tl = createAnnounceTimeline({ reduceMotion: true });
	assert.equal(tl.openness, 1);
	assert.equal(tl.phase, 'descend');
	run(tl, ANNOUNCE_MS.descend);
	assert.equal(tl.phase, 'open');
	assert.equal(tl.openness, 1);
	assert.equal(tl.check(), true);
	assert.equal(tl.phase, 'fade');
	assert.equal(tl.openness, 1);
	run(tl, 250);
	assert.equal(tl.phase, 'fade');
	near(tl.fade, 250 / 300);
	run(tl, 50);
	assert.equal(tl.phase, 'done');
	assert.equal(tl.fade, 1);
	assert.equal(tl.shatter, 0);
});

test('a long frame does not skip the scattering', () => {
	const tl = createAnnounceTimeline();
	openUp(tl);
	tl.check();
	run(tl, 250 + 500 + 200);
	assert.equal(tl.phase, 'shatter');
	tl.update(5000);
	assert.equal(tl.phase, 'shatter');
	near(tl.shatter, 0.05);
});

test('the body unfolds along the curve and folds into the title quickly at first, then gently', () => {
	const tl = createAnnounceTimeline();
	run(tl, ANNOUNCE_MS.descend + ANNOUNCE_MS.pause + 350);
	near(tl.body, OPEN_EASE(0.5));
	run(tl, 350);
	assert.equal(tl.body, 1);
	tl.check();
	run(tl, ANNOUNCE_MS.fill);
	assert.equal(tl.phase, 'collapse');
	assert.equal(tl.body, 1);
	// しまい始めの 4 分の 1 で、半分より多くしまわれている（押してから動かない間を作らない）
	run(tl, 125, 25);
	assert.ok(tl.body < 0.5, `しまい始めて 125ms で ${tl.body}`);
	let prev = tl.body;
	for (let i = 0; i < 15; i++) {
		run(tl, 25, 25);
		assert.ok(tl.body <= prev, `${tl.body} > ${prev}`);
		prev = tl.body;
	}
	assert.equal(tl.phase, 'rest');
	assert.equal(tl.body, 0);
});

test('checking mid-unfold folds back from the height it was showing', () => {
	const tl = createAnnounceTimeline();
	run(tl, ANNOUNCE_MS.descend + ANNOUNCE_MS.pause + 100);
	const shown = tl.body;
	assert.ok(shown > 0 && shown < 1);
	tl.check();
	run(tl, ANNOUNCE_MS.fill);
	near(tl.body, shown);
	// 続けて動く（跳ばない）
	tl.update(1);
	assert.ok(tl.body < shown && tl.body > shown * 0.85, `${tl.body}`);
});

test('with reduced motion the body is fully shown until it fades', () => {
	const tl = createAnnounceTimeline({ reduceMotion: true });
	assert.equal(tl.body, 1);
	run(tl, ANNOUNCE_MS.descend);
	tl.check();
	run(tl, 150);
	assert.equal(tl.body, 1);
});
