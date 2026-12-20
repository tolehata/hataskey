/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gardenLoops, mixAt } from '../hataria-sound.js';
import type { GardenAmbient } from '../hataria-sound.js';

const seat = (): GardenAmbient => ({
	camera: {
		position: { x: 0, y: 1.55, z: 4 },
		matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
	},
	frame: { district: 'garden', train: { x: 100, y: 19, z: -31 }, liner: null, events: [], shade: 0 },
	ctx: { timeSec: 0, weather: { kind: 'rainLight', intensity: 0.5, wind: { strength: 0.4 } } },
});

test('水辺から駅へ近づくと水音より列車が前に出て、上空では街の音が遠くなる', () => {
	const scene = seat();
	const garden = mixAt(scene);
	assert.ok(garden.water.gain > garden.rail.gain);
	scene.frame.district = 'rail';
	scene.camera.position = { x: 105, y: 22, z: -33 };
	const station = mixAt(scene);
	assert.ok(station.rail.gain > station.water.gain);
	assert.ok(station.rail.hz > garden.rail.hz);
	assert.ok(station.city.gain > garden.city.gain);
	scene.camera.position.y = 830;
	assert.ok(mixAt(scene).city.gain < station.city.gain * 0.1);
});

test('滝は左手、振り向くと右後ろになり、背後と床越しでは高音が弱まる', () => {
	const scene = seat();
	const front = mixAt(scene).water;
	assert.ok(front.pan < 0);
	scene.camera.matrixWorld.elements = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
	const back = mixAt(scene).water;
	assert.ok(back.pan > 0 && back.hz < front.hz);
	scene.camera.position.y = -1;
	const below = mixAt(scene).water;
	assert.ok(below.hz < back.hz && below.gain < back.gain);
});

test('宇宙船の重低音は進行中の位置と影に追従し、通過後は消える', () => {
	const scene = seat();
	assert.equal(mixAt(scene).ship.gain, 0);
	scene.frame.liner = { x: -450, y: 118, z: -382 };
	scene.frame.events = [{ kind: 'liner', progress: 0.08 }];
	const entry = mixAt(scene).ship;
	assert.ok(entry.gain > 0 && entry.pan < 0);
	scene.frame.liner.x = 80;
	scene.frame.shade = 1;
	scene.frame.events = [{ kind: 'liner', progress: 0.57 }];
	const overhead = mixAt(scene).ship;
	assert.ok(overhead.gain > entry.gain && overhead.pan > 0);
	scene.frame.liner = null;
	assert.equal(mixAt(scene).ship.gain, 0);
});

test('元の音量を壊さず焚き火だけを除外して天候と野鳥の音を引き継ぐ', () => {
	const base = Object.freeze({ 'fire-a': 1, 'fire-b': 1, wind: 0.2, 'rain-light': 0.3, morning: 0.5 });
	const loops = gardenLoops(base, mixAt(seat()));
	assert.equal(loops['fire-a'], 0);
	assert.equal(loops['fire-b'], 0);
	assert.ok(loops.wind > 0 && loops.morning > 0 && loops['rain-light'] > 0);
});

test('路面の音は左右を通り過ぎ、離れると低くなる。遠方や退出後は消える', () => {
	const scene = seat();
	scene.camera.position = { x: 0, y: -68.6, z: 4 };
	scene.ctx.weather.kind = 'clear';
	const tire = { x: -6, y: -69.8, z: 0, speed: 9, yaw: 0 };
	scene.frame.tire = tire;
	const left = mixAt(scene).tire;
	tire.x = 6;
	const right = mixAt(scene).tire;
	assert.ok(left.pan < 0 && right.pan > 0);
	assert.ok(left.rate > right.rate);
	tire.x = 0;
	const close = mixAt(scene).tire;
	assert.ok(close.gain > right.gain);
	scene.ctx.weather.kind = 'rainHeavy';
	const wet = mixAt(scene).tire;
	assert.ok(wet.hz > close.hz && wet.gain > close.gain);
	tire.x = 20;
	assert.equal(mixAt(scene).tire.gain, 0);
	scene.frame.tire = null;
	assert.equal(mixAt(scene).tire.gain, 0);
});
