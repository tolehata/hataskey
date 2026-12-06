/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から湧く投稿にポインタを乗せると、投稿全体が広がって読めて、リアクションできる

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHoverIntent, keepInView, toggleReaction, easeZoom, QUICK_REACTIONS } from '../capsule-hover.js';

test('moving the pointer onto a post and resting there for 140 ms opens it', () => {
	const h = createHoverIntent();
	h.enter(0);
	h.move(10);
	assert.equal(h.update(100), null);
	assert.equal(h.update(160), 'open');
	assert.equal(h.open, true);
	assert.equal(h.update(400), null);
});

test('a post drifting under a still pointer does not open by itself', () => {
	const h = createHoverIntent();
	h.enter(0);
	assert.equal(h.update(2000), null);
	assert.equal(h.open, false);
	// 動かしたら、そこから数える
	h.move(2000);
	assert.equal(h.update(2100), null);
	assert.equal(h.update(2150), 'open');
});

test('leaving closes after a short grace, and coming back in time keeps it open', () => {
	const h = createHoverIntent();
	h.enter(0); h.move(0); h.update(200);
	h.leave(300);
	assert.equal(h.update(450), null);
	h.enter(500);
	assert.equal(h.update(900), null);
	assert.equal(h.open, true);
	h.leave(1000);
	assert.equal(h.update(1200), null);
	assert.equal(h.update(1270), 'close');
	assert.equal(h.open, false);
});

test('leaving before it opens cancels the opening', () => {
	const h = createHoverIntent();
	h.enter(0); h.move(0);
	h.leave(80);
	assert.equal(h.update(500), null);
	assert.equal(h.open, false);
});

test('keyboard focus opens at once and closing from outside works any time', () => {
	const h = createHoverIntent();
	assert.equal(h.focus(), 'open');
	assert.equal(h.focus(), null);
	assert.equal(h.close(), 'close');
	assert.equal(h.close(), null);
});

test('an opened post is nudged to stay 8px inside the screen', () => {
	const view = { w: 1000, h: 700 };
	assert.deepEqual(keepInView({ x: 500, y: 350, w: 300, h: 200 }, view), { dx: 0, dy: 0 });
	assert.deepEqual(keepInView({ x: 950, y: 350, w: 300, h: 200 }, view), { dx: 1000 - 8 - 150 - 950, dy: 0 });
	assert.deepEqual(keepInView({ x: 60, y: 40, w: 300, h: 200 }, view), { dx: 8 + 150 - 60, dy: 8 + 100 - 40 });
	// 画面より大きいときは、上と左をそろえる
	assert.deepEqual(keepInView({ x: 100, y: 100, w: 1200, h: 200 }, view), { dx: 8 + 600 - 100, dy: 8 + 100 - 100 });
});

test('one reaction per person: picking adds, picking the same removes, picking another moves it', () => {
	let r = toggleReaction({ '👍': 2 }, null, '❤️');
	assert.deepEqual(r, { reactions: { '👍': 2, '❤️': 1 }, mine: '❤️' });
	r = toggleReaction(r.reactions, r.mine, '👍');
	assert.deepEqual(r, { reactions: { '👍': 3 }, mine: '👍' });
	r = toggleReaction(r.reactions, r.mine, '👍');
	assert.deepEqual(r, { reactions: { '👍': 2 }, mine: null });
	// 元の数は変えない
	const before = { '🔥': 1 };
	toggleReaction(before, null, '🔥');
	assert.deepEqual(before, { '🔥': 1 });
});

test('the quick reactions are a short row of everyday emoji', () => {
	assert.ok(QUICK_REACTIONS.length >= 4 && QUICK_REACTIONS.length <= 6);
	assert.ok(QUICK_REACTIONS.includes('👍'));
});

test('zooming in and out eases smoothly and settles exactly', () => {
	let z = 0;
	const seen = [];
	for (let i = 0; i < 40; i++) seen.push(z = easeZoom(z, 1, 16));
	for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1]);
	assert.equal(seen.at(-1), 1);
	assert.ok(seen[5] > 0.3 && seen[5] < 0.9, `after 96ms ${seen[5]}`);
	assert.equal(easeZoom(1, 0, 10000), 0);
});
