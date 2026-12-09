/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火を押して、火から湧く投稿のタイムラインを切り替える

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { CAPSULE_TIMELINES, DEFAULT_CAPSULE_TL, nextCapsuleTimeline, capsuleTimeline, CAPSULE_PACE, CAPSULE_MAX_VISIBLE, createFirePicker, loadFireTipSeen, saveFireTipSeen, FIRE_HINT_MAX, createFireHint, loadFireHint, saveFireHint } from '../capsule-timeline.js';
import { CAPSULE_LIFE_MS } from '../capsule-path.js';

const memoryStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the four timelines carry the names and icons Hataskey uses, in its order', () => {
	assert.deepEqual(CAPSULE_TIMELINES.map(t => [t.id, t.label, t.icon]), [
		['home', 'ホーム', 'home'],
		['local', 'ローカル', 'planet'],
		['social', 'ソーシャル', 'universe'],
		['global', 'グローバル', 'whirl'],
	]);
	assert.equal(DEFAULT_CAPSULE_TL, 'local');
});

test('tapping the fire moves to the next timeline and wraps around', () => {
	assert.equal(nextCapsuleTimeline('home'), 'local');
	assert.equal(nextCapsuleTimeline('local'), 'social');
	assert.equal(nextCapsuleTimeline('social'), 'global');
	assert.equal(nextCapsuleTimeline('global'), 'home');
	assert.equal(nextCapsuleTimeline('lava'), 'local');
	assert.equal(capsuleTimeline('lava').id, 'local');
	assert.equal(capsuleTimeline('global').label, 'グローバル');
});

test('busier timelines flow faster', () => {
	const order = ['home', 'local', 'social', 'global'];
	for (let i = 1; i < order.length; i++) {
		const a = CAPSULE_PACE[order[i - 1]], b = CAPSULE_PACE[order[i]];
		assert.ok(b.minMs < a.minMs && b.maxMs < a.maxMs && b.riseMs <= a.riseMs, `${order[i]} should be faster than ${order[i - 1]}`);
	}
});

test('the fire stays lively: on average about 6 posts are rising from it on the local timeline, and never fewer than 3 even at home', () => {
	// 火の上に同時に見えるカプセルのおおよその数 ＝ 1 つが見えている時間 ÷ 届く間合いの平均（立ちのぼる間合いより短くはならない）
	const onScreen = p => CAPSULE_LIFE_MS / Math.max(p.riseMs, (p.minMs + p.maxMs) / 2);
	assert.ok(onScreen(CAPSULE_PACE.local) >= 5.5, `local ${onScreen(CAPSULE_PACE.local)}`);
	assert.ok(onScreen(CAPSULE_PACE.home) >= 3, `home ${onScreen(CAPSULE_PACE.home)}`);
	// 多くても、同時に出すのは CAPSULE_MAX_VISIBLE まで（重なって読めなくならない）
	for (const p of Object.values(CAPSULE_PACE)) assert.ok(Math.min(onScreen(p), CAPSULE_MAX_VISIBLE) <= CAPSULE_MAX_VISIBLE);
	assert.equal(CAPSULE_MAX_VISIBLE, 9);
});

test('every tap on the fire switches and shows the picker; it closes by itself after 4.5 s without a touch', () => {
	const p = createFirePicker({ current: 'local' });
	assert.equal(p.open, false);
	assert.deepEqual(p.tapFire(), { changed: true, current: 'social' });
	assert.equal(p.open, true);
	assert.equal(p.update(4000, { hover: false }), false);
	assert.deepEqual(p.tapFire(), { changed: true, current: 'global' });
	// 押し直したら数え直す
	assert.equal(p.update(4000, { hover: false }), false);
	assert.equal(p.update(600, { hover: false }), true);
	assert.equal(p.open, false);
});

test('the picker stays while the pointer rests on it or keyboard focus is inside', () => {
	const p = createFirePicker({ current: 'home' });
	p.tapFire();
	assert.equal(p.update(9000, { hover: true }), false);
	assert.equal(p.open, true);
	assert.equal(p.update(4400, { hover: false }), false);
	assert.equal(p.update(200, { hover: false }), true);
});

test('choosing a chip switches directly; choosing the current one changes nothing', () => {
	const p = createFirePicker({ current: 'local' });
	p.tapFire();
	assert.equal(p.choose('home'), true);
	assert.equal(p.current, 'home');
	assert.equal(p.choose('home'), false);
	assert.equal(p.choose('lava'), false);
	assert.equal(p.current, 'home');
	p.close();
	assert.equal(p.open, false);
	assert.equal(p.update(10000, { hover: false }), false);
});

test('the fire tip is shown once per device', () => {
	const s = memoryStorage();
	assert.equal(loadFireTipSeen(s), false);
	saveFireTipSeen(s);
	assert.equal(loadFireTipSeen(s), true);
	const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
	assert.equal(loadFireTipSeen(broken), false);
	assert.doesNotThrow(() => saveFireTipSeen(broken));
});

test('the tap hint pops on the first three opens, then stays quiet', () => {
	assert.equal(FIRE_HINT_MAX, 3);
	const h = createFireHint();
	assert.deepEqual([h.onOpen(), h.onOpen(), h.onOpen(), h.onOpen()], [true, true, true, false]);
	assert.deepEqual(h.state, { shown: 3, learned: false });
});

test('tapping the fire again while the picker is open ends the hint for good', () => {
	const h = createFireHint({ shown: 1, learned: false });
	h.onRetap();
	assert.equal(h.onOpen(), false);
	assert.deepEqual(h.state, { shown: 1, learned: true });
	assert.equal(createFireHint({ shown: 0, learned: true }).onOpen(), false);
});

test('the tap hint remembers across reloads and survives broken storage', () => {
	const s = memoryStorage();
	assert.deepEqual(loadFireHint(s), { shown: 0, learned: false });
	saveFireHint(s, { shown: 2, learned: false });
	assert.deepEqual(loadFireHint(s), { shown: 2, learned: false });
	saveFireHint(s, { shown: 2, learned: true });
	assert.deepEqual(loadFireHint(s), { shown: 2, learned: true });
	s.setItem('campfire-mock:fire-hint', '{"shown":"x"}');
	assert.deepEqual(loadFireHint(s), { shown: 0, learned: false });
	const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
	assert.deepEqual(loadFireHint(broken), { shown: 0, learned: false });
	assert.doesNotThrow(() => saveFireHint(broken, { shown: 1, learned: false }));
});
