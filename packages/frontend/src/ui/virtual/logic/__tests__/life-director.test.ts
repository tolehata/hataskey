/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */


import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { GardenAmbient, WalkingSound } from '../hataria-sound.js';
import type { LifeCue } from '../life-director.js';
import { createLifeDirector } from '../life-director.js';

function scene() {
	const walker: WalkingSound = { id: 1, x: 1.5, y: 0.17, z: -2, beat: 0.82, moving: true, dog: null };
	const garden: GardenAmbient = {
		camera: { position: { x: 0, y: 1.5, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } },
		frame: { walkers: [walker], district: 'garden', train: null, liner: null, events: [], shade: 0 },
		ctx: { hour: 13, timeSec: 0, weather: { kind: 'clear', intensity: 0, wind: { strength: 0.2 } } },
	};
	const cues: LifeCue[] = [];
	const director = createLifeDirector(cue => cues.push(cue), () => 0);
	const tick = (t: number) => director.update(t, 3, garden, false);
	return { walker, garden, director, cues, tick };
}

test('同時に着地した最寄りの一人だけが鳴り、足の向き・床・距離で音が変わる', () => {
	const { walker, garden, tick, cues } = scene();
	const other = { ...walker, id: 2, x: -5 };
	garden.frame.walkers = [other, walker];
	tick(0);
	other.beat = walker.beat = 0.94;
	tick(0.1);
	tick(0.2);
	assert.equal(cues.length, 1);
	assert.ok(cues[0].pan > 0);
	walker.beat = 1.94;
	walker.x = -5;
	tick(0.63);
	assert.notEqual(cues[1].id, cues[0].id);
	assert.ok(cues[1].pan < 0 && cues[1].gain < cues[0].gain && cues[1].hz < cues[0].hz);
	walker.beat = 2.94;
	walker.z = 1;
	tick(1.04);
	assert.match(cues[2].id, /^board/);
});

test('立ち止まり・時間の飛び・経路のリセット・再入場で足音をまとめて鳴らさない', () => {
	const { walker, garden, director, tick, cues } = scene();
	tick(0);
	walker.moving = false;
	walker.beat = 0.97;
	tick(0.1);
	walker.moving = true;
	walker.beat = 1.93;
	tick(4);
	walker.beat = 0.8;
	tick(4.1);
	garden.frame.walkers = [];
	tick(4.2);
	garden.frame.passer = walker;
	walker.beat = 0.95;
	tick(4.3);
	director.reset();
	walker.beat += 1;
	tick(4.4);
	assert.equal(cues.length, 0);
	walker.beat += 1;
	tick(4.72);
	assert.equal(cues.length, 1);
});

test('飲食店と犬の近くで日中だけ声を聞き、夜間・雨天・遠方では抑える', () => {
	function hear(hour: number, kind: string, x: number) {
		const { walker, garden, tick, cues } = scene();
		garden.ctx.hour = hour;
		garden.ctx.weather.kind = kind;
		walker.dog = { x, z: 0 };
		garden.frame.cafe = { x, y: 0.9, z: -2 };
		for (let i = 0; i < 380; i++) {
			if (i === 60) walker.moving = false;
			tick(i / 10);
		}
		return cues.map(c => c.id);
	}
	const day = hear(12, 'clear', 2);
	assert.ok(day.includes('spoon') && day.includes('pant') && day.includes('laugh'));
	assert.equal(day.filter(id => id === 'bark').length, 1);
	assert.deepEqual(hear(2, 'clear', 2), ['pant']);
	assert.ok(hear(12, 'rainHeavy', 2).every(id => id === 'spoon' || id === 'pant'));
	assert.deepEqual(hear(12, 'clear', 86), []);
});

test('1F は薪をくべた時だけ、2F はしばらく滞在してから紙をめくる', () => {
	const { director, cues } = scene();
	director.update(0, 1, null, false);
	director.update(0.2, 1, null, true);
	director.update(0.4, 1, null, true);
	for (let i = 5; i < 155; i++) director.update(i / 10, 2, null, false);
	director.update(16, 1, null, true);
	assert.deepEqual(cues.map(c => c.id), ['rustle', 'page']);
});
