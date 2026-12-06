/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 鳴らす仕組みのうち Web Audio・<audio> を使う部分を、偽の Web Audio（fake-web-audio.js）で確かめる。
// 最後の見直しで見つかったこと：音量の予約・操作の外で始めたときのやり直し・断られた再生のやり直し。
import { test, onTestFinished } from 'vitest';
import assert from 'node:assert/strict';
import { installFakeWebAudio, settle } from './fake-web-audio.js';
import { createSoundEngine, armFirstGesture } from '../sound-engine.js';
import { createLoopPlayer } from '../loop-player.js';

const masterOf = env => env.contexts.at(-1).gains[0];
const close = (a, b) => Math.abs(a - b) < 1e-9;

function stubFetch(fn) {
	const saved = globalThis.fetch;
	globalThis.fetch = fn;
	onTestFinished(() => { globalThis.fetch = saved; });
}

test('raising the volume from 0 in small steps settles at the last value', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const engine = createSoundEngine({ sounds: [], version: 't' });
	engine.setVolume(0);
	await engine.enable();
	const ctx = env.contexts[0];
	// つまみを 0 → 70% へ、50 ms ごとに 5% ずつ動かす
	for (let i = 1; i <= 14; i++) {
		ctx.currentTime += 0.05;
		engine.setVolume(i * 0.05);
	}
	const settled = masterOf(env).gain.settled();
	assert.ok(close(settled, 0.49), `master settles at ${settled}`);
});

test('changing the volume while the sound fades in ends at the new volume', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const engine = createSoundEngine({ sounds: [], version: 't' });
	engine.setVolume(0.7);
	await engine.enable();
	env.contexts[0].currentTime = 1;
	engine.setVolume(0.5);
	const settled = masterOf(env).gain.settled();
	assert.ok(close(settled, 0.25), `master settles at ${settled}`);
});

test('a start refused outside a user gesture is tried again by the next gesture', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	stubFetch(() => new Promise(() => {}));
	const engine = createSoundEngine({ sounds: [{ id: 'wave', kind: 'loop', file: 'audio/wave.m4a', loopSec: 90 }], version: 't' });
	engine.setVolume(0.7);
	env.activation = false;
	assert.equal(await engine.enable(), false);
	const ctx = env.contexts[0];
	assert.equal(ctx.state, 'suspended');
	env.activation = true;
	assert.equal(await engine.enable(), true);
	assert.equal(ctx.state, 'running');
	// 使い回す <audio> も、この操作の中で一度鳴らして止め直している（iPhone で後から鳴らせるように）
	assert.equal(env.audios.length, 2);
	for (const el of env.audios) {
		assert.equal(el.playCalls, 2);
		assert.equal(el.paused, true);
	}
	assert.equal(env.contexts.length, 1);
});

test('short sounds are not piled up while the audio clock is stopped', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	stubFetch(async () => new Response(new Blob(['x'])));
	const engine = createSoundEngine({ sounds: [{ id: 'pop-01', kind: 'shot', file: 'audio/pop-01.m4a' }], version: 't' });
	engine.setVolume(0.7);
	env.activation = false;
	await engine.enable();
	await settle(20);
	const pop = { loops: {}, shots: [{ id: 'pop-01', gain: 1, pan: 0 }] };
	engine.apply(pop);
	engine.apply(pop);
	assert.equal(env.started.length, 0);
	env.activation = true;
	await engine.enable();
	engine.apply(pop);
	assert.equal(env.started.length, 1);
});

test('a loop whose play was refused is started again on a later update', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const ctx = new AudioContext();
	const els = [new Audio(), new Audio()];
	const player = createLoopPlayer(ctx, ctx.destination, els);
	player.setSource('blob:loop', 90);
	env.activation = false;
	player.setGain(0.5);
	await settle();
	assert.equal(els[0].paused, true);
	env.activation = true;
	ctx.currentTime += 1.5;
	player.setGain(0.5);
	await settle();
	assert.equal(els[0].paused, false);
	assert.equal(player.sounding, 1);
});

test('the first-gesture listener skips touches that cannot start sound and stays until sound starts', async () => {
	const target = new EventTarget();
	let calls = 0;
	let answer = false;
	armFirstGesture(target, () => { calls++; return answer; });
	// タッチの押し始めと Esc は、ブラウザが音を出してよい操作に数えない
	target.dispatchEvent(new Event('pointerdown'));
	target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
	assert.equal(calls, 0);
	target.dispatchEvent(new Event('pointerup'));
	await settle();
	assert.equal(calls, 1);
	// 鳴らせなかったら、次の操作でもう一度
	answer = true;
	target.dispatchEvent(new Event('click'));
	await settle();
	assert.equal(calls, 2);
	// 鳴り始めたら、もう呼ばない
	target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'a' }));
	target.dispatchEvent(new Event('touchend'));
	await settle();
	assert.equal(calls, 2);
});

// 2F の窓越しの音（フロアの設計 8）：主音量と出口の間の低域通過フィルタを 600ms で寄せる
test('the engine eases its window filter in and out', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const engine = createSoundEngine({ sounds: [], version: 't' });
	// 鳴らす前に決めた値は、作ったときにそのまま入る（起動直後に 2F なら最初からこもっている）
	engine.setMuffle(900);
	engine.setVolume(0.7);
	await engine.enable();
	const ctx = env.contexts[0];
	const [filter] = ctx.filters;
	assert.ok(filter, 'a filter sits between the master and the speakers');
	assert.equal(filter.type, 'lowpass');
	assert.equal(filter.frequency.settled(), 900);
	ctx.currentTime = 2;
	engine.setMuffle(null);
	assert.equal(filter.frequency.settled(), 20000);
	const end = [...filter.frequency.events].sort((a, b) => a.t - b.t).at(-1);
	assert.ok(close(end.t, 2.6), `eases over 600ms, ends at ${end.t}`);
	ctx.currentTime = 4;
	engine.setMuffle(900);
	assert.equal(filter.frequency.settled(), 900);
	// 同じ値をもう一度渡しても、寄せ直さない（毎コマ呼ばれるため）
	const count = filter.frequency.events.length;
	ctx.currentTime = 4.1;
	engine.setMuffle(900);
	assert.equal(filter.frequency.events.length, count);
	// director の結果を渡すだけでも、こもり具合が伝わる
	ctx.currentTime = 6;
	engine.apply({ loops: {}, shots: [], muffle: null });
	assert.equal(filter.frequency.settled(), 20000);
});
