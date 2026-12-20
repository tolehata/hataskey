/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の段取り（フロアの設計 5.2・5.3・5.4・5.5）。時間は update に ms を渡して進める

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElevator, ELEVATOR_TIMING, FLOOR_RIDE_TIMING } from '../elevator.js';

test('動きの設定は乗車中の行き先を変えず、次の乗車から反映する', () => {
	const lift = createElevator();
	lift.setReduceMotion(true);
	lift.request(3);
	assert.equal(lift.state.phase, 'riding');
	lift.setReduceMotion(false);
	lift.loaded();
	const arrivals = run(lift, 1000).filter(e => e.type === 'arrived');
	assert.deepEqual(arrivals, [{ type: 'arrived', floor: 3 }]);
	lift.request(1);
	assert.equal(lift.state.phase, 'closing');
});

test('屋上に直接行っても書斎は通過せず、2Fに入る権限は変わらない', () => {
	for (const reduceMotion of [false, true]) {
		const lift = createElevator({ reduceMotion });
		assert.ok(lift.request(3, { upperRole: false }).ok);
		lift.loaded();
		const arrivals = run(lift, 5000).filter(e => e.type === 'arrived');
		assert.deepEqual(arrivals, [{ type: 'arrived', floor: 3 }]);
		assert.equal(lift.state.lamp, 3);
		assert.deepEqual(lift.request(2, { upperRole: false }), { ok: false, reason: 'locked' });
		assert.ok(lift.request(2, { upperRole: true }).ok);
		lift.failed();
		run(lift, 5000);
		assert.equal(lift.state.floor, 3);
	}
});

test.each([true, false])('書斎を出た後に権限が消え、屋上の読込が失敗したら1Fへ移る（動きの軽減 %s）', reduceMotion => {
	const lift = createElevator({ floor: 2, reduceMotion });
	assert.ok(lift.request(3).ok);
	lift.roleLost();
	lift.failed();
	const events = run(lift, 5000);
	assert.ok(events.some(e => e.type === 'start' && e.to === 1));
	lift.loaded();
	run(lift, 5000);
	assert.equal(lift.state.floor, 1);
});

/** ms だけ 1 コマ step ms で進め、出たイベントを順に集める */
type Elevator = ReturnType<typeof createElevator>;
type Events = ReturnType<Elevator['update']>;
function run(e: Elevator, ms: number, step = 16) {
	const out: Events = [];
	for (let t = 0; t < ms; t += step) out.push(...e.update(Math.min(step, ms - t)));
	return out;
}
const types = evs => evs.map(v => v.type);
/** 指定の段に入るまで 1ms ずつ進め、かかった時間を返す */
function until(e, phase, limit = 20000) {
	let t = 0;
	const evs: Events = [];
	while (e.state.phase !== phase && t < limit) { evs.push(...e.update(1)); t++; }
	return { t, evs };
}

test('the timing matches the design', () => {
	assert.deepEqual(ELEVATOR_TIMING, { stagger: 150, each: 750, rideMin: 1400, needleFinish: 300, settleMs: 300, settlePx: 2, slowNoteMs: 8000, fade: 300 });
});

test('2F is locked without the role, and the same floor or a busy elevator is refused', () => {
	const e = createElevator();
	assert.equal(e.blocksInput, false);
	assert.deepEqual(e.request(2, { upperRole: false }), { ok: false, reason: 'locked' });
	assert.deepEqual(e.request(1, { upperRole: true }), { ok: false, reason: 'same' });
	assert.deepEqual(e.request(2, { upperRole: true }), { ok: true });
	assert.deepEqual(e.request(1, { upperRole: true }), { ok: false, reason: 'busy' });
	assert.deepEqual(e.request(2, { upperRole: true }), { ok: false, reason: 'busy' });
	assert.equal(e.blocksInput, true);
	assert.deepEqual(e.update(0), [{ type: 'start', to: 2 }]);
	assert.equal(e.state.phase, 'closing');
	assert.equal(e.state.from, 1);
	assert.equal(e.state.to, 2);
});

test('the four doors close from the back, 150 ms apart, 750 ms each, 1200 ms in all', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	e.update(150);
	let s = e.state;
	assert.equal(s.layers.length, 4);
	assert.ok(s.layers[0] > 0 && s.layers[0] < 0.2, `glass ${s.layers[0]}`);
	assert.equal(s.layers[1], 0);
	assert.equal(s.layers[3], 0);
	assert.ok(s.lintel > 0 && s.lintel < 1, 'the lintel starts coming down');
	e.update(1049); // 1199ms
	s = e.state;
	assert.equal(s.phase, 'closing');
	assert.ok(s.layers[3] < 1, 'the bronze door is not shut yet');
	assert.equal(s.layers[0], 1);
	e.update(1); // 1200ms
	s = e.state;
	assert.deepEqual(s.layers, [1, 1, 1, 1]);
	assert.equal(s.lintel, 1);
	assert.equal(s.phase, 'riding');
});

test('the ride takes at least 1400 ms, and the needle waits short of 2 until loaded', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	e.update(1200);
	assert.equal(e.state.phase, 'riding');
	assert.equal(e.state.lamp, null, 'no floor is lit while the car moves');
	e.update(700);
	assert.ok(e.state.needle > 1 && e.state.needle < 1.9, `needle mid-ride ${e.state.needle}`);
	e.update(700); // 閉じてから 1400ms
	assert.equal(e.state.phase, 'waiting');
	const seen: number[] = [];
	for (let i = 0; i < 300; i++) { e.update(16); seen.push(e.state.needle); }
	assert.ok(Math.min(...seen) >= 1.8 && Math.max(...seen) <= 1.95, `sway ${Math.min(...seen)}..${Math.max(...seen)}`);
	assert.ok(Math.max(...seen) - Math.min(...seen) > 0.02, 'the needle sways while it waits');
	assert.equal(e.state.slowNote, false);
	e.update(8000 - 2600 - 4800 + 1); // start から 8001ms
	assert.equal(e.state.slowNote, true);
	e.loaded();
	const evs: Events = [];
	evs.push(...e.update(299));
	assert.ok(e.state.needle < 2);
	evs.push(...e.update(1));
	assert.equal(e.state.needle, 2);
	assert.equal(e.state.slowNote, false);
	const sink: number[] = [];
	for (let i = 0; i < 300; i++) { evs.push(...e.update(1)); sink.push(e.state.settle); }
	assert.ok(Math.abs(Math.max(...sink) - 2) < 0.05, `settle peak ${Math.max(...sink)}`);
	assert.equal(e.state.settle, 0);
	assert.deepEqual(evs.filter(v => v.type === 'arrived'), [{ type: 'arrived', floor: 2 }]);
	assert.equal(e.state.lamp, 2);
	assert.equal(e.state.floor, 2);
});

test('the doors open from the front and the elevator is idle on 2F about four seconds after a quick load', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	e.loaded();
	const { t, evs } = until(e, 'opening');
	assert.equal(t, 1200 + 1400 + 300 + 300);
	e.update(150);
	const s = e.state;
	assert.ok(s.layers[3] < 1 && s.layers[3] > 0.8, `bronze ${s.layers[3]}`);
	assert.equal(s.layers[2], 1);
	assert.equal(s.layers[0], 1);
	const rest = run(e, 1049, 16); // 開き始めて 1199ms
	assert.equal(e.state.phase, 'opening');
	rest.push(...run(e, 1, 16));
	const all = [...evs, ...rest];
	assert.deepEqual(types(all), ['start', 'arrived', 'opened']);
	assert.deepEqual(all.at(-1), { type: 'opened', floor: 2 });
	assert.equal(e.state.phase, 'idle');
	assert.equal(e.state.floor, 2);
	assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
	assert.equal(e.state.lintel, 0);
	assert.equal(e.blocksInput, false);
});

test('a load that fails brings the doors back open on the floor you left', () => {
	for (const when of [1800, 3000]) { // riding・waiting
		const e = createElevator();
		e.request(2, { upperRole: true });
		const evs = run(e, when);
		e.failed();
		evs.push(...run(e, 3000));
		assert.deepEqual(evs.filter(v => v.type === 'failed'), [{ type: 'failed', from: 1, to: 2 }], `at ${when}`);
		assert.ok(!types(evs).includes('arrived'));
		assert.deepEqual(evs.at(-1), { type: 'opened', floor: 1 });
		assert.equal(e.state.phase, 'idle');
		assert.equal(e.state.floor, 1);
		assert.equal(e.state.needle, 1);
		assert.equal(e.state.lamp, 1);
		assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
	}
});

test('a failure while the doors are still closing opens them again without moving', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	const evs = run(e, 400);
	e.failed();
	evs.push(...run(e, 3000));
	assert.deepEqual(types(evs), ['start', 'failed', 'opened']);
	assert.equal(e.state.floor, 1);
	assert.equal(e.state.needle, 1);
	assert.equal(e.state.phase, 'idle');
});

test('a second try after a failure starts a new ride', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	run(e, 3000);
	e.failed();
	run(e, 3000);
	assert.deepEqual(e.request(2, { upperRole: true }), { ok: true });
	e.loaded();
	const evs = run(e, 5000);
	assert.deepEqual(types(evs), ['start', 'arrived', 'opened']);
	assert.equal(e.state.floor, 2);
});

test('skipping jumps to the end when loaded, and to the waiting needle when not', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	assert.deepEqual(types(run(e, 300)), ['start']);
	e.skip();
	assert.equal(e.state.phase, 'waiting');
	assert.deepEqual(e.state.layers, [1, 1, 1, 1]);
	assert.equal(e.state.lintel, 1);
	assert.ok(e.state.needle >= 1.8 && e.state.needle <= 1.95);
	e.skip(); // 待っている間に飛ばしても、待ったまま
	assert.equal(e.state.phase, 'waiting');
	e.loaded();
	e.skip();
	const evs = e.update(0);
	assert.deepEqual(types(evs), ['arrived', 'opened']);
	assert.equal(e.state.phase, 'idle');
	assert.equal(e.state.floor, 2);
	assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
	assert.equal(e.state.settle, 0);
	// 着いてから開く途中で飛ばす
	e.request(1, { upperRole: true });
	e.loaded();
	run(e, 3500);
	assert.equal(e.state.phase, 'opening');
	e.skip();
	assert.deepEqual(types(e.update(0)), ['opened']);
	assert.equal(e.state.phase, 'idle');
	assert.equal(e.state.floor, 1);
});

test('losing the role on 2F takes you down to 1F; losing it on the way up turns back', () => {
	const e = createElevator({ floor: 2 });
	e.roleLost();
	assert.equal(e.blocksInput, true, 'it starts moving even though the person has no role');
	let evs = e.update(0);
	assert.deepEqual(evs, [{ type: 'roleLost' }, { type: 'start', to: 1 }]);
	e.loaded();
	evs = run(e, 5000);
	assert.deepEqual(evs.at(-1), { type: 'opened', floor: 1 });
	assert.equal(e.state.floor, 1);

	for (const when of [600, 1800, 3000]) { // closing・riding・waiting
		const up = createElevator();
		up.request(2, { upperRole: true });
		const got = run(up, when);
		up.roleLost();
		got.push(...run(up, 4000));
		assert.deepEqual(types(got), ['start', 'roleLost', 'opened'], `at ${when}`);
		assert.equal(up.state.floor, 1);
		assert.equal(up.state.phase, 'idle');
	}

	// 2F に着いて扉が開く途中で外れたら、開き終わってから 1F へ下りる
	const late = createElevator();
	late.request(2, { upperRole: true });
	late.loaded();
	const got = run(late, 3400);
	late.roleLost();
	got.push(...run(late, 1200));
	assert.deepEqual(types(got), ['start', 'arrived', 'roleLost', 'opened', 'start']);
	assert.equal(late.state.to, 1);
	// 1F にいるとき・下りている途中は何もしない
	const calm = createElevator();
	calm.roleLost();
	assert.deepEqual(calm.update(0), []);
	assert.equal(calm.state.phase, 'idle');
});

test('with reduced motion the doors never close and the scene swaps in 300 ms once loaded', () => {
	const e = createElevator({ reduceMotion: true });
	e.request(2, { upperRole: true });
	let evs = run(e, 5000);
	assert.deepEqual(types(evs), ['start']);
	assert.equal(e.state.phase, 'riding');
	assert.equal(e.state.floor, 1);
	assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
	assert.equal(e.state.slowNote, false);
	e.loaded();
	evs = [];
	const fades: number[] = [];
	for (let i = 0; i < 300; i++) {
		const got = e.update(1);
		evs.push(...got);
		fades.push(e.state.fade);
		if (got.some(v => v.type === 'arrived')) assert.ok(i >= 145 && i <= 155, `arrived at ${i}`);
	}
	assert.ok(Math.max(...fades) > 0.98);
	assert.equal(e.state.fade, 0);
	assert.deepEqual(types(evs), ['arrived', 'opened']);
	assert.equal(e.state.floor, 2);
	assert.equal(e.state.phase, 'idle');
	assert.ok(fades.every(f => f >= 0 && f <= 1));
	assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
	// 失敗したら、すぐ元の階のまま
	e.request(1, { upperRole: true });
	e.update(500);
	e.failed();
	assert.deepEqual(types(e.update(0)), ['failed', 'opened']);
	assert.equal(e.state.floor, 2);
	assert.equal(e.state.phase, 'idle');
});

test('the boot doors start closed and open on open()', () => {
	const e = createElevator({ floor: 2, closed: true });
	assert.deepEqual(e.state.layers, [1, 1, 1, 1]);
	assert.equal(e.state.lintel, 1);
	assert.equal(e.state.needle, 2);
	assert.equal(e.blocksInput, true);
	run(e, 20000);
	assert.deepEqual(e.state.layers, [1, 1, 1, 1], 'the boot doors wait for open()');
	assert.equal(e.state.slowNote, false, 'the boot screen has its own progress');
	assert.deepEqual(e.request(1, { upperRole: true }), { ok: false, reason: 'busy' });
	e.open();
	assert.equal(e.state.lamp, 2);
	const evs = run(e, 1200);
	assert.deepEqual(evs, [{ type: 'opened', floor: 2 }]);
	assert.equal(e.state.phase, 'idle');
	assert.deepEqual(e.state.layers, [0, 0, 0, 0]);
});

test('a whole minute in one update (tab in the background) still ends in a valid state', () => {
	const e = createElevator();
	e.request(2, { upperRole: true });
	let evs = e.update(60000);
	assert.deepEqual(types(evs), ['start']);
	assert.equal(e.state.phase, 'waiting');
	assert.equal(e.state.slowNote, true);
	assert.ok(Number.isFinite(e.state.needle) && e.state.needle >= 1.8 && e.state.needle <= 1.95);
	e.loaded();
	evs = e.update(60000);
	assert.deepEqual(types(evs), ['arrived', 'opened']);
	assert.equal(e.state.phase, 'idle');
	assert.equal(e.state.floor, 2);
	// 壊れた dt（負・NaN・無限）は進めない・壊さない
	for (const bad of [-50, NaN, Infinity]) {
		e.update(bad);
		assert.equal(e.state.phase, 'idle');
		assert.ok(e.state.layers.every(Number.isFinite));
	}
});

test('two layers on low settings close and open with the same timing', () => {
	const e = createElevator({ layers: 2 });
	e.request(2, { upperRole: true });
	e.update(150);
	assert.equal(e.state.layers.length, 2);
	assert.ok(e.state.layers[0] > 0 && e.state.layers[0] < 0.2);
	assert.equal(e.state.layers[1], 0);
	e.update(749); // 899ms
	assert.ok(e.state.layers[1] < 1);
	e.update(1); // 900ms：奥から 150ms ずらして 1 枚 750ms
	assert.deepEqual(e.state.layers, [1, 1]);
	assert.equal(e.state.phase, 'riding');
	e.loaded();
	const { t } = until(e, 'idle');
	assert.equal(t, 1400 + 300 + 300 + 900);
});

test.each([[4, 1400], [2, 1220]])('UI V の %i 枚扉は準備済みなら %i ms で開き切る', (layers, ms) => {
	const lift = createElevator({ layers, timing: FLOOR_RIDE_TIMING });
	assert.ok(lift.request(3).ok);
	lift.loaded();
	const events = lift.update(ms - 1);
	assert.deepEqual(events.filter(e => e.type === 'arrived'), [{ type: 'arrived', floor: 3 }]);
	assert.equal(lift.blocksInput, true);
	assert.deepEqual(lift.update(1), [{ type: 'opened', floor: 3 }]);
	assert.equal(lift.blocksInput, false);
});

test.each([true, false])('UI V の短い移動でも未準備の景色は出さない（動きの軽減 %s）', reduceMotion => {
	const lift = createElevator({ reduceMotion, timing: FLOOR_RIDE_TIMING });
	assert.ok(lift.request(3).ok);
	assert.deepEqual(lift.update(9000), [{ type: 'start', to: 3 }]);
	assert.equal(lift.state.floor, 1);
	assert.equal(lift.blocksInput, true);
	if (!reduceMotion) assert.deepEqual(lift.state.layers, [1, 1, 1, 1]);
	lift.loaded();
	assert.deepEqual(lift.update(reduceMotion ? 300 : 685), [{ type: 'arrived', floor: 3 }, { type: 'opened', floor: 3 }]);
	assert.equal(lift.blocksInput, false);
});
