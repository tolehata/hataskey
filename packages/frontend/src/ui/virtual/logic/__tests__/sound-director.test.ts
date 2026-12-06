/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 何をどの大きさで鳴らすか（設計書 6.2・6.3）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { MIX, UPPER, timeWeights, SoundDirector } from '../sound-director.js';
import { sunTimes } from '../time-of-day.js';
import { createRng } from '../rng.js';

const SLOTS = ['midnight', 'dawn', 'morning', 'day', 'night'];
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

function state(over = {}) {
	return {
		hour: 13, jumpTo: null, month: 12,
		weather: { kind: 'clear', intensity: 0, wind: { strength: 0.15 } },
		stoke: 0,
		ship: { active: false, progress: 0, x: 0 },
		...over,
	};
}

/** ms ぶん、step ms ずつ進めて、返った短い音を全部集める。 */
function run(director, ms, s, step = 100) {
	const shots = [];
	let last = null;
	for (let t = 0; t < ms; t += step) {
		last = director.update(step, typeof s === 'function' ? s(t) : s);
		shots.push(...last.shots);
	}
	return { shots, last };
}

test('the time-of-day weights always add up to one', () => {
	for (const month of [1, 6, 12]) {
		for (let h = 0; h < 24; h += 0.01) {
			const w = timeWeights(h, month);
			const sum = SLOTS.reduce((acc, k) => acc + w[k], 0);
			assert.ok(near(sum, 1), `month ${month} hour ${h} sum ${sum}`);
		}
	}
});

test('mid-afternoon is all day and two in the morning is all midnight', () => {
	assert.ok(near(timeWeights(13, 12).day, 1));
	assert.ok(near(timeWeights(2, 12).midnight, 1));
});

test('right on a boundary both sides weigh one half', () => {
	const { rise, set } = sunTimes(12);
	const atSet = timeWeights(set, 12);
	assert.ok(near(atSet.day, 0.5) && near(atSet.night, 0.5), JSON.stringify(atSet));
	const atDawn = timeWeights(rise - 1, 12);
	assert.ok(near(atDawn.midnight, 0.5) && near(atDawn.dawn, 0.5), JSON.stringify(atDawn));
	const atMidnight = timeWeights(0, 12);
	assert.ok(near(atMidnight.night, 0.5) && near(atMidnight.midnight, 0.5), JSON.stringify(atMidnight));
});

test('no weight jumps more than 0.02 for a 0.01-hour step', () => {
	for (const month of [1, 6, 12]) {
		let prev = timeWeights(0, month);
		for (let h = 0.01; h < 24.005; h += 0.01) {
			const w = timeWeights(h % 24, month);
			for (const k of SLOTS) assert.ok(Math.abs(w[k] - prev[k]) <= 0.02, `month ${month} hour ${h} ${k}`);
			prev = w;
		}
	}
});

test('the first update starts at the target loudness right away', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	const { loops } = d.update(16, state());
	assert.ok(near(loops['day-autumn'], MIX.day), `day-autumn ${loops['day-autumn']}`);
	assert.ok(near(loops.midnight, 0));
});

test('a jump from afternoon to 2 a.m. crosses over in 30 seconds without passing through night', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	d.update(16, state());
	let at15 = null;
	for (let t = 100; t <= 30000; t += 100) {
		// 移る間の表示の時刻は近い向き（13 時 → 朝 → 夜明け → 2 時）に戻っていくが、音は行き先だけを見る
		const shown = (13 - 11 * (t / 30000) + 24) % 24;
		const { loops } = d.update(100, state({ hour: shown, jumpTo: 2 }));
		assert.ok(near(loops.night, 0) && near(loops['night-crickets'], 0), `night at ${t} ms: ${loops.night}`);
		if (t === 15000) at15 = loops.midnight;
	}
	assert.ok(at15 < MIX.midnight * 0.6, `midnight at 15 s ${at15}`);
	const { loops } = d.update(100, state({ hour: 2 }));
	assert.ok(near(loops.midnight, MIX.midnight, 0.01), `midnight ${loops.midnight}`);
});

test('summer days use the spring birds and winter days use the park birds', () => {
	const june = new SoundDirector({ rng: createRng(1) }).update(16, state({ month: 6 })).loops;
	assert.ok(june['day-spring'] > 0 && near(june['day-autumn'], 0));
	const december = new SoundDirector({ rng: createRng(1) }).update(16, state({ month: 12 })).loops;
	assert.ok(december['day-autumn'] > 0 && near(december['day-spring'], 0));
});

test('rain mixes by kind and strength, and other weather is dry', () => {
	const loopsFor = weather => new SoundDirector({ rng: createRng(1) }).update(16, state({ weather })).loops;
	const light = loopsFor({ kind: 'rainLight', intensity: 1, wind: { strength: 0.3 } });
	assert.ok(near(light['rain-light'], 0.5) && near(light['rain-heavy'], 0));
	const heavy = loopsFor({ kind: 'rainHeavy', intensity: 1, wind: { strength: 0.5 } });
	assert.ok(near(heavy['rain-heavy'], 0.45) && near(heavy['rain-light'], 0.25));
	for (const kind of ['snow', 'sakura', 'clear']) {
		const dry = loopsFor({ kind, intensity: kind === 'clear' ? 0 : 1, wind: { strength: 0.2 } });
		assert.ok(near(dry['rain-light'], 0) && near(dry['rain-heavy'], 0), kind);
	}
});

test('wind follows its strength from a fifth to full', () => {
	const loopsFor = strength => new SoundDirector({ rng: createRng(1) }).update(16, state({ weather: { kind: 'wind', intensity: 1, wind: { strength } } })).loops;
	assert.ok(near(loopsFor(0.15).wind, 0.35 * 0.2, 1e-6));
	assert.ok(near(loopsFor(0.7).wind, 0.35, 1e-6));
});

test('a stoked fire is 40% louder', () => {
	const { loops } = new SoundDirector({ rng: createRng(1) }).update(16, state({ stoke: 1 }));
	assert.ok(near(loops['fire-a'], 0.8 * 1.4) && near(loops['fire-b'], 0.8 * 1.4));
});

test('pops never repeat back to back and stay within their loudness range', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	d.update(16, state());
	const shots = [];
	for (let i = 0; i < 50; i++) {
		d.pop(0.6);
		shots.push(...d.update(100, state()).shots.filter(s => s.id.startsWith('pop-')));
	}
	assert.equal(shots.length, 50);
	for (let i = 1; i < shots.length; i++) assert.notEqual(shots[i].id, shots[i - 1].id, `repeat at ${i}`);
	for (const s of shots) {
		assert.ok(s.gain >= 0.55 * 0.4 - 1e-9 && s.gain <= 0.55 * 1.2 + 1e-9, `gain ${s.gain}`);
		assert.ok(Math.abs(s.pan) <= 0.15, `pan ${s.pan}`);
	}
});

test('a perched gull calls every 8 to 20 seconds and falls quiet after it leaves', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	d.update(16, state());
	d.gull('perch', 1);
	const perched = run(d, 10 * 60000, state()).shots.filter(s => s.id.startsWith('gull-'));
	assert.ok(perched.length >= 30 && perched.length <= 75, `calls ${perched.length}`);
	for (const s of perched) assert.ok(Math.abs(s.pan) <= 0.5, `pan ${s.pan}`);
	d.gull('leave', 12);
	const leaving = d.update(100, state()).shots.filter(s => s.id.startsWith('gull-'));
	assert.equal(leaving.length, 1);
	const after = run(d, 5 * 60000, state()).shots.filter(s => s.id.startsWith('gull-'));
	assert.equal(after.length, 0);
});

test('arriving gulls call once or twice from the side they come in', () => {
	let twice = 0;
	for (let seed = 1; seed <= 40; seed++) {
		const d = new SoundDirector({ rng: createRng(seed) });
		d.update(16, state());
		d.gull('arrive', -24);
		const calls = run(d, 3000, state()).shots.filter(s => s.id.startsWith('gull-'));
		assert.ok(calls.length === 1 || calls.length === 2, `seed ${seed}: ${calls.length}`);
		if (calls.length === 2) twice++;
		for (const s of calls) assert.ok(near(s.pan, -0.8), `pan ${s.pan}`);
	}
	assert.ok(twice > 5 && twice < 35, `twice ${twice}`);
});

test('the horn sounds on about half of the crossings, once at most', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	d.update(16, state());
	let sounded = 0;
	for (let n = 0; n < 400; n++) {
		d.shipStart();
		let horns = 0;
		for (let p = 0; p <= 1.0001; p += 0.01) {
			const ship = { active: true, progress: p, x: -40 + 80 * p };
			horns += d.update(100, state({ ship })).shots.filter(s => s.id === 'horn').length;
		}
		d.update(100, state());
		assert.ok(horns <= 1, `crossing ${n}: ${horns}`);
		sounded += horns;
	}
	assert.ok(sounded >= 160 && sounded <= 240, `sounded ${sounded}`);
});

test('frogs call now and then at night and never in the afternoon', () => {
	const night = new SoundDirector({ rng: createRng(1) });
	const frogs = run(night, 60 * 60000, state({ hour: 22 }), 500).shots.filter(s => s.id === 'frog');
	assert.ok(frogs.length >= 12 && frogs.length <= 30, `frogs ${frogs.length}`);
	const day = new SoundDirector({ rng: createRng(1) });
	assert.equal(run(day, 60 * 60000, state({ hour: 13 }), 500).shots.filter(s => s.id === 'frog').length, 0);
});

test('insects call every 1 to 3 minutes in the middle of the night', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	const insects = run(d, 60 * 60000, state({ hour: 2 }), 500).shots.filter(s => s.id.startsWith('insect-'));
	assert.ok(insects.length >= 20 && insects.length <= 60, `insects ${insects.length}`);
	assert.equal(run(new SoundDirector({ rng: createRng(1) }), 30 * 60000, state({ hour: 13 }), 500).shots.filter(s => s.id.startsWith('insect-')).length, 0);
});

test('the horn sounds only in the morning and daytime (sunrise to sunset), never at night', () => {
	const horns = hour => {
		const d = new SoundDirector({ rng: createRng(7) });
		d.update(16, state({ hour }));
		let n = 0;
		for (let c = 0; c < 60; c++) {
			d.shipStart();
			for (let p = 0; p <= 1.0001; p += 0.02) n += d.update(100, state({ hour, ship: { active: true, progress: p, x: 0 } })).shots.filter(s => s.id === 'horn').length;
			d.update(100, state({ hour }));
		}
		return n;
	};
	// 12 月：日の出 6:45・日の入り 16:30
	const { rise, set } = sunTimes(12);
	for (const hour of [0, 3, rise - 0.1, set + 0.1, 20, 23.5]) assert.equal(horns(hour), 0, `hour ${hour}`);
	for (const hour of [rise + 0.1, 10, 13, set - 0.1]) assert.ok(horns(hour) > 0, `hour ${hour}`);
});

test('while time is jumping, the horn follows the hour being jumped to', () => {
	const d = new SoundDirector({ rng: createRng(3) });
	let n = 0;
	for (let c = 0; c < 60; c++) {
		d.shipStart();
		for (let p = 0; p <= 1.0001; p += 0.02) n += d.update(100, state({ hour: 13, jumpTo: 22, ship: { active: true, progress: p, x: 0 } })).shots.filter(s => s.id === 'horn').length;
	}
	assert.equal(n, 0);
});

test('the debug horn comes out on the next update', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	d.update(16, state());
	d.horn(0);
	const horns = d.update(16, state()).shots.filter(s => s.id === 'horn');
	assert.equal(horns.length, 1);
	assert.ok(near(horns[0].pan, 0));
});

test('the horn comes from where the ship is, seen from the balcony', () => {
	// 船は 1250 先の海を、横に ±1300 動く。進み 0.3〜0.7 なら、左右の振りは真ん中寄りになる
	const hornPan = x => {
		const d = new SoundDirector({ rng: createRng(1) });
		d.update(16, state());
		d.horn(x);
		return d.update(16, state()).shots.find(s => s.id === 'horn').pan;
	};
	assert.ok(Math.abs(hornPan(520) - 0.384) < 0.01, `pan ${hornPan(520)}`);
	assert.ok(Math.abs(hornPan(-520) + 0.384) < 0.01, `pan ${hornPan(-520)}`);
	assert.ok(near(hornPan(1300), 0.72, 0.01), `pan ${hornPan(1300)}`);
	assert.equal(hornPan(0), 0);
});

// ── 階ごとの音（フロアの設計 8）。2F の書斎には火がなく、外の音は窓越しに小さく、こもって聞こえる ──
const OUTDOOR = ['wave', 'wind', 'dawn', 'morning', 'day-spring', 'day-autumn', 'night', 'night-crickets', 'midnight'];
const FIRE = ['fire-a', 'fire-b'];

test('on 2F there is no fire and no pops', () => {
	const d = new SoundDirector({ rng: createRng(1) });
	const calm = d.update(16, state({ floor: 2 }));
	for (const id of FIRE) assert.equal(calm.loops[id], 0, `${id} is silent upstairs`);
	// くべても大きくならない
	const stoked = d.update(16, state({ floor: 2, stoke: 1 }));
	for (const id of FIRE) assert.equal(stoked.loops[id], 0);
	d.pop(1);
	d.pop(0.5);
	const out = run(d, 1000, state({ floor: 2 }));
	assert.equal(out.shots.filter(s => s.id.startsWith('pop')).length, 0);
});

test('on 2F the outdoor sounds are quieter and muffled as if through the window', () => {
	for (const hour of [3, 6.5, 9, 14, 20]) {
		const s = { hour, month: 6, weather: { kind: 'clear', intensity: 0, wind: { strength: 0.5 } } };
		const down = new SoundDirector({ rng: createRng(7) });
		const up = new SoundDirector({ rng: createRng(7) });
		const a = down.update(16, state({ ...s, floor: 1 }));
		const b = up.update(16, state({ ...s, floor: 2 }));
		for (const id of OUTDOOR) assert.ok(near(b.loops[id], a.loops[id] * UPPER.outdoor), `${id} at ${hour}h: ${b.loops[id]} vs ${a.loops[id]}`);
		assert.deepEqual(b.muffle, { hz: UPPER.hz });
	}
	// カモメ（短い音）も同じ割合で小さい
	const down = new SoundDirector({ rng: createRng(3) });
	const up = new SoundDirector({ rng: createRng(3) });
	down.gull('arrive', 10);
	up.gull('arrive', 10);
	const a = run(down, 2000, state({ floor: 1 })).shots;
	const b = run(up, 2000, state({ floor: 2 })).shots;
	assert.ok(a.length > 0);
	assert.equal(b.length, a.length);
	b.forEach((shot, i) => assert.ok(near(shot.gain, a[i].gain * UPPER.outdoor)));
	assert.equal(UPPER.outdoor, 0.55);
	assert.equal(UPPER.hz, 900);
});

test('rain on the window is muffled less', () => {
	for (const kind of ['rainLight', 'rainHeavy']) {
		const s = { weather: { kind, intensity: 1, wind: { strength: 0.3 } } };
		const a = new SoundDirector({ rng: createRng(1) }).update(16, state({ ...s, floor: 1 }));
		const b = new SoundDirector({ rng: createRng(1) }).update(16, state({ ...s, floor: 2 }));
		for (const id of ['rain-light', 'rain-heavy']) assert.ok(near(b.loops[id], a.loops[id] * UPPER.rain), `${kind} ${id}`);
		assert.deepEqual(b.muffle, { hz: UPPER.rainHz });
	}
	// 降り始め（弱い雨）は、晴れの 900 と雨の 1800 の間
	const half = new SoundDirector({ rng: createRng(1) }).update(16, state({ floor: 2, weather: { kind: 'rainLight', intensity: 0.5, wind: { strength: 0.3 } } }));
	assert.deepEqual(half.muffle, { hz: 1350 });
	assert.equal(UPPER.rain, 0.75);
	assert.equal(UPPER.rainHz, 1800);
});

test('on 1F nothing changes and nothing is muffled', () => {
	const s = { hour: 20, month: 12, stoke: 0.6, weather: { kind: 'rainHeavy', intensity: 0.8, wind: { strength: 0.4 } } };
	const omitted = new SoundDirector({ rng: createRng(5) });
	const one = new SoundDirector({ rng: createRng(5) });
	omitted.pop(1);
	one.pop(1);
	const a = run(omitted, 500, state(s));
	const b = run(one, 500, state({ ...s, floor: 1 }));
	assert.deepEqual(b.last.loops, a.last.loops);
	assert.deepEqual(b.shots, a.shots);
	assert.ok(a.shots.some(x => x.id.startsWith('pop')));
	assert.equal(a.last.muffle, null);
	assert.equal(b.last.muffle, null);
	assert.ok(a.last.loops['fire-a'] > MIX.fire);
});
