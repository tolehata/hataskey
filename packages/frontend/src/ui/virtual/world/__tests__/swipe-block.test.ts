/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページ送りのなぞり（ui/swipe.js）を、階を移る間（扉が閉まる・閉じている・開く間。起動の扉も）は受けない。
// 起動の画面には移動のときの幕がないので、なぞりの受け手そのものが止まる（扉の奥でページが回らないように）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { attachSwipe } from '../swipe.js';

/** 画面全体の受け手（addEventListener）を差し替えて付け、なぞりを流し込めるようにする */
function setup(blocked) {
	const handlers = {};
	globalThis.addEventListener = (type, fn) => { (handlers[type] ??= []).push(fn); };
	const calls = [];
	const pager = {
		targetPage: 0,
		dragStart: x => calls.push(['start', x]),
		dragMove: x => calls.push(['move', x]),
		dragEnd: v => calls.push(['end', v]),
		step: d => calls.push(['step', d]),
	};
	try {
		attachSwipe({ pager, onPage: () => {}, blocked });
	} finally {
		delete globalThis.addEventListener;
	}
	const fire = (type, e) => { for (const fn of handlers[type] ?? []) fn(e); };
	return { fire, calls };
}

const nothing = { closest: () => null };
const ptr = (x, t) => ({ button: 0, pointerId: 1, clientX: x, clientY: 300, timeStamp: t, target: nothing, composedPath: () => [nothing] });

/** 右から左へ横になぞる（途中で between(i) を呼ぶ） */
function drag(fire, between = () => {}) {
	fire('pointerdown', ptr(900, 0));
	for (let i = 1; i <= 8; i++) {
		between(i);
		fire('pointermove', ptr(900 - 60 * i, 16 * i));
	}
	fire('pointerup', ptr(420, 140));
}

test('a sideways drag turns the pages when no ride is going on', () => {
	const { fire, calls } = setup(() => false);
	drag(fire);
	assert.equal(calls[0][0], 'start');
	assert.equal(calls.at(-1)[0], 'end');
});

test('a sideways drag does nothing while the doors are moving (a ride, or the doors at start-up)', () => {
	const { fire, calls } = setup(() => true);
	drag(fire);
	assert.deepEqual(calls, []);
});

test('a drag under way when a ride begins stops there and lets the pages settle', () => {
	let riding = false;
	const { fire, calls } = setup(() => riding);
	drag(fire, i => { if (i === 4) riding = true; });
	const ends = calls.filter(c => c[0] === 'end');
	assert.equal(ends.length, 1, JSON.stringify(calls));
	// 止めたときは勢いを付けない（今いちばん近いページに落ち着く）
	assert.equal(ends[0][1], 0);
	// 移動が始まってからは、ページを動かさない
	const endAt = calls.findIndex(c => c[0] === 'end');
	assert.ok(calls.slice(endAt + 1).every(c => c[0] !== 'move'), JSON.stringify(calls));
});
