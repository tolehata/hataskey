// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cloneMold, makeMold } from './mold.js';
import { World } from './physics.js';
import { brush, prepareMold } from './image.js';
import {
	gradeExam,
	makeExam,
	gradeWater,
	gradeOrder,
	makeOrder,
	WATER,
	submittedPart,
	collect,
	draining,
} from './games.js';

function split(world, x) {
	const a = world.cols[world.at(0.1, 0.5)],
		b = world.cols[world.at(0.9, 0.5)];
	assert.ok(world.tearBetween(a, b, [(x - 0.5) * world.mold.sx, 0]));
}

test('半分は乾燥質量の45〜55%。分割前と二度裂いた後は不合格', () => {
	for (const dry of [44.99, 45, 50, 55, 55.01]) {
		const score = gradeExam(0, {
			pieces: () => [
				{ dry, water: 0 },
				{ dry: 100 - dry, water: 0 },
			],
		});
		assert.equal(score.pass, dry >= 45 && dry <= 55);
		assert.equal(score.ratio, Math.min(dry, 100 - dry));
	}
	const w = makeExam(0);
	assert.equal(gradeExam(0, w).pass, false);
	split(w, 0.5);
	assert.ok(gradeExam(0, w).pass);
	assert.ok(w.tearBetween(w.cols[w.at(0.1, 0.5)], w.cols[w.at(0.4, 0.5)]));
	assert.equal(gradeExam(0, w).pass, false);
});
test('同じ重さでも表面の花を裂いたら不合格。細い切れ端も素材座標で判定', () => {
	for (const x of [0.3, 0.7, 0.5]) {
		const w = makeExam(2);
		assert.ok(w.mold.tag.some(Boolean) && w.mold.pixels);
		split(w, x);
		const s = gradeExam(2, w);
		assert.equal(s.pass, x === 0.3);
		assert.equal(s.intact, x === 0.3);
	}
	const w = makeExam(2);
	assert.equal(w.totals().water, 0);
	const m = w.mold;
	m.tag.fill(0);
	m.tag[m.width * 120 + 108] = m.tag[m.width * 120 + 123] = 1;
	split(w, 0.3);
	assert.equal(gradeExam(2, w).intact, false);
});
test('残す水量は実測し、押し込みが緩むまで確定しない', () => {
	const w = makeExam(1);
	assert.equal(gradeExam(1, w).pass, false);
	w.press(1, w.at(0.5, 0.5), 1);
	for (let i = 0; i < 210 && w.totals().water > 38.1; i++) w.step(1 / 30);
	w.release(1);
	assert.ok(draining(w));
	w.tilt = [0.45, 0.1];
	for (let i = 0; i < 25; i++) w.step(1 / 30);
	assert.equal(draining(w), false);
	assert.ok(gradeExam(1, w).pass);
});
test('三つの型は未加工で不合格。指定の筆で作れる。加工元と注文は独立', () => {
	for (let i = 0; i < 3; i++) {
		const { source, target, holes, marks } = makeOrder(i);
		assert.equal(gradeOrder(target, source).pass, false);
		const draft = cloneMold(source);
		const dab = ({ u, v, size, taps }) =>
			brush(draft, {
				x: u * draft.width - 0.5,
				y: v * draft.height - 0.5,
				radius: (size * draft.width) / 200,
				tool: taps == null ? 'erase' : taps > 0 ? 'raise' : 'dent',
			});
		for (const h of holes) dab(h);
		if (marks.length) assert.equal(gradeOrder(target, draft).pass, false);
		for (const mark of marks) for (let n = 0; n < Math.abs(mark.taps); n++) dab(mark);
		const built = prepareMold(draft, { crop: false });
		assert.ok(gradeOrder(target, built).pass);
		assert.equal(new World(built).pieces().length, 1);
		assert.deepEqual(source, makeOrder(i).source);
		assert.notEqual(target.mask, draft.mask);
	}
});
test('穴や厚みが違う型、たくさん盛った逆向きの型は通らない', () => {
	const { source, target } = makeOrder(0);
	assert.ok(gradeOrder(target, source).outline < 0.9);
	const m = cloneMold(target);
	m.relief.fill(0.85);
	assert.equal(gradeOrder(target, m).pass, false);
	const moon = makeOrder(1).target;
	const reverse = cloneMold(moon);
	reverse.relief = moon.relief.map((v) => 2 - v);
	assert.equal(gradeOrder(moon, reverse).pass, false);
	assert.equal(gradeOrder(moon, makeMold()).pass, false);
});
test('提出は指定した片だけ。ちぎった場所が輪郭に入り、加工元を壊さない', () => {
	const w = new World(makeOrder(0).target),
		before = globalThis.structuredClone(w.mold);
	split(w, 0.5);
	const a = submittedPart(w, 0),
		b = submittedPart(w, 1);
	for (let i = 0; i < a.mask.length; i++) assert.equal(a.mask[i] + b.mask[i], before.mask[i]);
	assert.ok(!gradeOrder(w.mold, a).pass);
	assert.ok(!gradeOrder(w.mold, b).pass);
	assert.deepEqual(w.mold, before);
});
test('初級10mLと全ての器の過不足。余った分で不足を相殺しない', () => {
	assert.ok(gradeWater(0, [10]).pass);
	for (let level = 0; level < 3; level++) {
		const { bowls } = WATER[level];
		const amounts = bowls.map((b) => b.goal);
		assert.ok(gradeWater(level, amounts).pass);
		assert.equal(gradeWater(level, amounts.slice(1)).pass, false);
		for (const [i, b] of bowls.entries()) for (const sign of [-1, 1]) {
				const sample = amounts.slice();
				sample[i] += sign * b.tolerance;
				assert.ok(gradeWater(level, sample).pass);
				sample[i] += sign * 0.00001;
				const s = gradeWater(level, sample);
				assert.equal(s.pass, false);
				assert.equal(Math.sign(s.errors[i]), sign);
			}
	}
	assert.equal(gradeWater(1, [NaN, 8]).pass, false);
});
test('圧力が二点なら着水した二か所で計量。床も空中も二重に数えない', () => {
	const w = new World(makeMold(), { floor: 'catch', water: 50 });
	const bowls = [
		{ x: -1.5, y: 0, r: 0.82 },
		{ x: 1.5, y: 0, r: 0.82 },
	];
	const meter = { amounts: [0, 0], spilled: 0 };
	const step = (n) => {
		for (let i = 0; i < n; i++) {
			w.step(1 / 60);
			for (const event of w.events.splice(0)) collect(bowls, meter, event);
			const { air, water, floor } = w.totals();
			assert.ok(Math.abs(water + air + floor + meter.spilled + meter.amounts[0] + meter.amounts[1] - 50) < 1e-8);
		}
	};
	w.press(0, w.at(0.15, 0.5), 1);
	w.press(1, w.at(0.85, 0.5), 1);
	step(45);
	w.release(0);
	w.release(1);
	step(40);
	assert.ok(meter.amounts.every((v) => v > 1));
	assert.equal(meter.spilled, 0);
	w.press(2, w.at(0.5, 0.5), 1);
	step(30);
	w.release(2);
	assert.ok(draining(w));
	step(45);
	assert.ok(meter.spilled > 0);
	assert.equal(draining(w), false);
});
test('月の片側の凹凸だけ、肉球の最大のくぼみだけ、一か所だけの切欠きは不合格', () => {
	for (const level of [1, 2]) {
		const { target, marks, holes, source } = makeOrder(level);
		const submit = (items) => {
			const draft = cloneMold(source);
			for (const { u, v, size, taps } of items) for (let n = 0; n < Math.abs(taps ?? 1); n++) {
					brush(draft, {
						tool: taps == null ? 'erase' : taps > 0 ? 'raise' : 'dent',
						x: u * draft.width - 0.5,
						y: v * draft.height - 0.5,
						radius: (size * draft.width) / 200,
					});
				}
			const score = gradeOrder(target, draft);
			assert.equal(score.pass, false);
			assert.ok(score.missing?.length);
		};
		submit([...holes, marks.at(-1)]);
		for (const omit of [...holes, ...marks]) submit([...holes, ...marks].filter((p) => p !== omit));
	}
});

test('器ごとに実測の過不足を伝える。上級Cの3.404と3.4は小数第2位まで同じでも判定が違う', () => {
	for (const [ml, label] of [
		[3.404, 'over'],
		[3.4, ''],
		[2.6, ''],
		[2.596, 'under'],
	]) {
		const { pass, status } = gradeWater(2, [4, 6, ml]);
		assert.equal(pass, !label);
		assert.deepEqual(status, ['', '', label]);
	}
	assert.deepEqual(gradeWater(2, [4.604, 5.496, 3.4]).status, ['over', 'under', '']);
});
test('検定でも表示上は許容範囲に丸まる実測値の過不足を伝える', () => {
	for (const [ml, label] of [
		[39.004, 'over'],
		[36.996, 'under'],
		[37, ''],
		[39, ''],
	]) {
		assert.equal(gradeExam(1, { totals: () => ({ water: ml }) }).status, label);
	}
	const pieces = (dry) => ({ pieces: () => [{ dry }, { dry: 100 - dry }] });
	assert.equal(gradeExam(0, pieces(44.996)).status, 'under');
	assert.equal(gradeExam(0, pieces(45)).status, '');
	const flower = { mold: { tag: [1], width: 1, height: 1 }, partAt: () => 0 };
	for (const [ratio, label] of [
		[26.996, 'under'],
		[27, ''],
		[33, ''],
		[33.004, 'over'],
	]) {
		assert.equal(gradeExam(2, { ...pieces(ratio), ...flower }).status, label);
	}
});
