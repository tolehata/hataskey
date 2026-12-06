/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BOOT_TIMING, createBootSequence } from '../boot-sequence.js';

/** dt ずつ total まで進め、出たイベントの種類をまとめて返す */
function run(seq, total, dt = 50) {
	const out = [];
	for (let t = 0; t < total; t += dt) out.push(...seq.update(dt).map(e => e.type));
	return out;
}

test('the boot timing is 600 ms of light, a 400 ms numeral and the thin dial after 1.5 s', () => {
	assert.equal(BOOT_TIMING.light, 600);
	assert.equal(BOOT_TIMING.numeral, 400);
	assert.equal(BOOT_TIMING.fallbackAfter, 1500);
});

test('it stays dark until the renderer is ready, and shows the thin dial after 1.5 s of darkness', () => {
	const seq = createBootSequence();
	assert.equal(seq.state.phase, 'dark');
	assert.equal(seq.state.light, 0);
	assert.deepEqual(run(seq, 1450), []);
	assert.equal(seq.state.phase, 'dark');
	assert.equal(seq.state.fallbackDial, false);
	run(seq, 100);
	assert.equal(seq.state.phase, 'dark');
	assert.equal(seq.state.light, 0);
	assert.equal(seq.state.fallbackDial, true);
	// 描き手が立ち上がれば、細い線の階数計は 3D の扉に替わる
	seq.rendererReady();
	assert.equal(seq.state.phase, 'lighting');
	assert.equal(seq.state.fallbackDial, false);
});

test('the car light comes on over 600 ms before building starts', () => {
	const seq = createBootSequence();
	run(seq, 200);
	seq.rendererReady();
	assert.equal(seq.state.phase, 'lighting');
	assert.deepEqual(run(seq, 300), []);
	assert.ok(Math.abs(seq.state.light - 0.5) < 1e-9, `light ${seq.state.light}`);
	assert.equal(seq.state.phase, 'lighting');
	const ev = run(seq, 300);
	assert.equal(seq.state.light, 1);
	assert.deepEqual(ev, ['startBuilding']);
	assert.equal(seq.state.phase, 'building');
	assert.equal(seq.state.fallbackDial, false);
	assert.deepEqual(run(seq, 2000), []);
	assert.equal(seq.state.phase, 'building');
});

test('once built, the destination numeral lights for 400 ms, then the doors open', () => {
	const seq = createBootSequence();
	seq.rendererReady();
	run(seq, 600);
	assert.equal(seq.state.numeralLit, false);
	seq.built();
	assert.equal(seq.state.phase, 'numeral');
	assert.equal(seq.state.numeralLit, true);
	assert.deepEqual(run(seq, 350), []);
	assert.equal(seq.state.phase, 'numeral');
	assert.deepEqual(run(seq, 50), ['openDoors']);
	assert.equal(seq.state.phase, 'opening');
	assert.equal(seq.state.numeralLit, true);
	// 扉が開き始めたら、扉の下の字と進みの線を薄くして外す
	assert.deepEqual(run(seq, BOOT_TIMING.fade), ['done']);
	assert.equal(seq.state.phase, 'done');
	assert.equal(seq.state.fade, 1);
	assert.deepEqual(run(seq, 1000), []);
});

test('with reduced motion the doors never open; the screen fades out instead', () => {
	const seq = createBootSequence({ reduceMotion: true });
	seq.rendererReady();
	const lit = run(seq, 600);
	assert.deepEqual(lit, ['startBuilding']);
	assert.equal(seq.state.light, 1);
	seq.built();
	const ev = run(seq, 400);
	assert.equal(seq.state.phase, 'fading');
	assert.ok(!ev.includes('openDoors'));
	const half = run(seq, BOOT_TIMING.fade / 2);
	assert.equal(seq.state.phase, 'fading');
	assert.ok(Math.abs(seq.state.fade - 0.5) < 1e-9, `fade ${seq.state.fade}`);
	const rest = run(seq, BOOT_TIMING.fade / 2);
	assert.ok(![...ev, ...half, ...rest].includes('openDoors'));
	assert.deepEqual([...half, ...rest], ['done']);
	assert.equal(seq.state.phase, 'done');
});

test('a failure keeps the doors closed and shows the message', () => {
	const seq = createBootSequence();
	seq.rendererReady();
	run(seq, 600);
	seq.fail('景色を組めませんでした');
	assert.equal(seq.state.phase, 'failed');
	assert.equal(seq.state.message, '景色を組めませんでした');
	seq.built();
	assert.deepEqual(run(seq, 3000), []);
	assert.equal(seq.state.phase, 'failed');
	assert.equal(seq.state.numeralLit, false);
	// 描き手が立ち上がる前に失敗しても同じ
	const early = createBootSequence();
	early.fail('この端末では表示できませんでした');
	early.rendererReady();
	assert.deepEqual(run(early, 3000), []);
	assert.equal(early.state.phase, 'failed');
	assert.equal(early.state.message, 'この端末では表示できませんでした');
});

test('built before the light finishes still waits for the light', () => {
	const seq = createBootSequence();
	seq.rendererReady();
	run(seq, 200);
	seq.built();
	assert.equal(seq.state.phase, 'lighting');
	assert.equal(seq.state.numeralLit, false);
	assert.deepEqual(run(seq, 350), []);
	assert.equal(seq.state.phase, 'lighting');
	// 灯りが点き切ったら、もう組み終わっているので組み始めずに数字へ
	const ev = run(seq, 50);
	assert.deepEqual(ev, []);
	assert.equal(seq.state.light, 1);
	assert.equal(seq.state.phase, 'numeral');
	assert.equal(seq.state.numeralLit, true);
	assert.deepEqual(run(seq, 400), ['openDoors']);
});
