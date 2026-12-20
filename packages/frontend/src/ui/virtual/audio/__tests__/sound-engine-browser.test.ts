/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 鳴らす仕組みのうち Web Audio・<audio> を使う部分を、偽の Web Audio（fake-web-audio.js）で確かめる。
// 最後の見直しで見つかったこと：音量の予約・操作の外で始めたときのやり直し・断られた再生のやり直し。
import { readFileSync } from 'node:fs';
import { test, onTestFinished } from 'vitest';
import assert from 'node:assert/strict';
import { installFakeWebAudio, settle } from './fake-web-audio.js';
import { createSoundEngine, armFirstGesture } from '../sound-engine.js';
import { SOUNDS } from '../../logic/sound-manifest.js';
import { LIFE_FILE } from '../../logic/life-sounds.js';
import { createLoopPlayer } from '../loop-player.js';
import { createLifePlayer } from '../life-player.js';

const masterOf = env => env.contexts.at(-1).gains[0];
const close = (a, b) => Math.abs(a - b) < 1e-9;

const garden = {
	frame: { district: 'garden', train: null, liner: null, events: [], shade: 0 },
	camera: { position: { x: 0, y: 1.55, z: 4 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } },
	ctx: { timeSec: 0, weather: { kind: 'clear', intensity: 0, wind: { strength: 0.2 } } },
};

test('庭園の音を初回操作まで作らず、タップの水音を左右に振り、退出時に全て止める', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const engine = createSoundEngine({ sounds: [], version: 't' });
	const out = { loops: {}, shots: [] };
	engine.setGarden(garden);
	engine.waterDrop(-0.4);
	engine.apply(out);
	assert.equal(env.contexts.length, 0);
	await engine.enable();
	engine.apply(out);
	const loops = env.started.length;
	assert.ok(loops > 0);
	engine.setGarden(garden);
	engine.apply(out);
	assert.equal(env.started.length, loops);
	engine.waterDrop(-0.4);
	assert.equal(env.started.length, loops + 1);
	assert.equal(env.contexts[0].panners.at(-1).pan.value, -0.4);
	engine.setGarden(null);
	engine.apply({ ...out, muffle: { hz: 900 } });
	engine.waterDrop(0.6);
	assert.equal(env.started.length, loops + 1);
	assert.ok(env.started.every(s => s.stopped));
	assert.equal(env.contexts[0].filters[0].frequency.settled(), 900);
});

test('庭園の休止・音量0・無効化で水音を止め、復帰時に過去の水滴を再生しない', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const engine = createSoundEngine({ sounds: [], version: 't' });
	engine.setGarden(garden);
	await engine.enable();
	const out = { loops: {}, shots: [] };
	engine.apply(out);
	const count = env.started.length;
	assert.ok(count > 0);
	for (const mute of [() => engine.setHidden(true), () => engine.setVolume(0), () => engine.disable()]) {
		mute();
		const before = env.started.length;
		engine.waterDrop(1);
		engine.apply(out);
		assert.equal(env.started.length, before);
		assert.ok(env.started.every(s => s.stopped));
		engine.setHidden(false);
		engine.setVolume(1);
		await engine.enable();
		engine.apply(out);
		assert.equal(env.started.length, before + count);
	}
	engine.setGarden(null);
});

test('焚き火から切り替えると炎と街にない短い音が止まり、戻ると再び鳴る', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	stubFetch(async () => new Response(new Blob(['x'])));
	const engine = createSoundEngine({ sounds: SOUNDS.filter(s => s.id === 'fire-a' || s.id === 'pop-01'), version: 't' });
	const out = { loops: { 'fire-a': 1 }, shots: [{ id: 'pop-01', gain: 1, pan: 0 }] };
	engine.apply(out);
	await engine.enable();
	await settle(20);
	engine.apply(out);
	assert.deepEqual(engine.status().playing, ['fire-a']);
	assert.equal(env.started.length, 1);
	engine.setGarden(garden);
	engine.apply(out);
	assert.deepEqual(engine.status().playing, []);
	assert.ok(env.started[0].stopped);
	assert.ok(env.started.slice(1).every(s => s.loop));
	engine.setGarden(null);
	engine.apply(out);
	assert.deepEqual(engine.status().playing, ['fire-a']);
	assert.equal(env.started.at(-1).buffer.duration, 0.2);
});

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
	const engine = createSoundEngine({ sounds: SOUNDS.filter(s => s.id === 'wave'), version: 't' });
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
	const engine = createSoundEngine({ sounds: SOUNDS.filter(s => s.id === 'pop-01'), version: 't' });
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
	const els: [HTMLAudioElement, HTMLAudioElement] = [new Audio(), new Audio()];
	const player = createLoopPlayer(ctx, ctx.destination, els);
	player.setSource('blob:loop', 90);
	env.activation = false;
	player.setGain(0.5);
	await settle();
	assert.equal(els[0].paused, true);
	env.activation = true;
	env.contexts[0].currentTime += 1.5;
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

test('生活音は聞こえる時だけ一度読み、階の移動・非表示・終了で即座に止まる', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const calls: string[] = [];
	stubFetch(async url => {
		calls.push(url);
		return new Response(new Blob(['data']));
	});
	const engine = createSoundEngine({ sounds: [], base: '/ui/', version: 't' });
	const out = { loops: {}, shots: [] };
	engine.apply(out, 1);
	engine.setVolume(0);
	await engine.enable();
	const ctx = env.contexts[0];
	ctx.decodeAudioData = async () => ctx.createBuffer(1, 11 * 24000, 24000);
	engine.apply(out, 1);
	engine.setHidden(true);
	engine.setVolume(0.7);
	engine.apply(out, 1);
	assert.equal(calls.length, 0);
	engine.setHidden(false);
	engine.apply(out, 1);
	engine.apply(out, 1);
	await settle();
	engine.apply(out, 1);
	ctx.currentTime = 0.1;
	engine.apply(out, 1, 1);
	assert.equal(calls.length, 1);
	assert.match(calls[0], /^\/ui\/life-[0-9a-f]{8}\.m4a$/);
	assert.equal(env.started.length, 1);
	assert.equal(env.started[0].buffer.duration, 0.371);
	engine.apply(out, 0);
	assert.ok(env.started[0].stopped);
	engine.setGarden(garden);
	engine.apply(out, 3);
	engine.waterDrop(-0.6);
	const splash = env.started.at(-1);
	assert.equal(splash.buffer.duration, 1.332);
	assert.equal(ctx.panners.at(-1).pan.value, -0.6);
	engine.waterDrop(0.5);
	assert.equal(env.started.at(-1), splash);
	engine.setHidden(true);
	assert.ok(splash.stopped);
	engine.setHidden(false);
	engine.apply(out, 3);
	assert.equal(calls.length, 1);
	engine.dispose();
	engine.dispose();
	assert.ok(env.started.every(s => s.stopped));
	assert.equal(ctx.state, 'closed');
	assert.equal(await engine.enable(), false);
});

test('未使用の天候ループは受信せず、終了後に届いた音源を再生しない', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const calls: string[] = [];
	let release: () => void;
	const pending = new Promise<void>(resolve => { release = resolve; });
	stubFetch(async url => {
		calls.push(url);
		if (calls.length > 1) await pending;
		return new Response(new Blob(['data']));
	});
	const engine = createSoundEngine({ sounds: SOUNDS.filter(s => s.kind === 'loop'), version: 't' });
	engine.apply({ loops: { wave: 0.5 }, shots: [] });
	await engine.enable();
	await settle();
	assert.equal(calls.length, 1);
	assert.ok(env.audios.some(a => a.src.startsWith('blob:')));
	engine.apply({ loops: { wave: 0.25, 'rain-light': 0.5 }, shots: [] });
	engine.dispose();
	release!();
	await settle();
	assert.equal(calls.length, 2);
	assert.ok(env.audios.every(a => a.paused && a.src === ''));
	assert.deepEqual(engine.status().playing, []);
});

test('生活音の破損時には間隔を空けて再試行し、キャッシュの容量を重複計上しない', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	stubFetch(async () => new Response(new Blob(['data'])));
	const engine = createSoundEngine({ sounds: [], base: '/ui/', version: 't' });
	onTestFinished(() => engine.dispose());
	const out = { loops: {}, shots: [] };
	await engine.enable();
	const ctx = env.contexts[0];
	let attempts = 0;
	ctx.decodeAudioData = async () => ctx.createBuffer(1, (++attempts === 1 ? 2 : 11) * 24000, 24000);
	engine.apply(out, 1);
	await settle();
	ctx.currentTime = 29.9;
	engine.apply(out, 1);
	await settle();
	assert.equal(attempts, 1);
	ctx.currentTime = 31;
	engine.apply(out, 1);
	await settle();
	assert.equal(attempts, 2);
	engine.apply(out, 1);
	ctx.currentTime += 0.12;
	engine.apply(out, 1, 1);
	assert.equal(env.started.length, 1);
	assert.equal(engine.status().cachedBytes, 4);
});

test.each(['短い音', '復号エラー', '非対応', '正常', '503'])('生活音の保存と再取得（%s）', async mode => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const files = new Map<string, Response>();
	const bucket = {
		async match(url: string) { return files.get(url)?.clone(); },
		async put(url: string, response: Response) { files.set(url, response); },
		async delete(url: string) { return files.delete(url); },
	};
	const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
	Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => bucket, keys: async () => [] } });
	onTestFinished(() => {
		if (original) Object.defineProperty(globalThis, 'caches', original);
		else Reflect.deleteProperty(globalThis, 'caches');
	});
	const path = '/ui/' + LIFE_FILE;
	const healthy = readFileSync('assets/ui-v/sounds/' + LIFE_FILE);
	const requests: Array<RequestCache | undefined> = [];
	const sizes: number[] = [];
	stubFetch(async (url: string, options?: RequestInit) => {
		assert.equal(url, path);
		requests.push(options?.cache);
		if (requests.length === 1 && mode === '503') return new Response(null, { status: 503 });
		const broken = requests.length === 1 && (mode === '短い音' || mode === '復号エラー');
		return new Response(new Blob([new Uint8Array(broken ? healthy.subarray(0, 128) : healthy)]));
	});
	const out = { loops: {}, shots: [] };
	const engine = createSoundEngine({ sounds: [], base: '/ui/', version: 't' });
	onTestFinished(() => engine.dispose());
	await engine.enable();
	const ctx = env.contexts[0];
	ctx.decodeAudioData = async (data: ArrayBuffer) => {
		sizes.push(data.byteLength);
		if (mode === '非対応' || (mode === '復号エラー' && data.byteLength !== healthy.length)) throw new Error('decode failed');
		return ctx.createBuffer(1, (data.byteLength < healthy.length ? 2 : 11) * 24000, 24000);
	};
	for (const now of [0, 29.9, 31, 62, 124, 600]) {
		ctx.currentTime = now;
		engine.apply(out, 1);
		await settle(25);
		if (now < 30) assert.equal(requests.length, 1);
	}
	assert.equal(requests.length, mode === '正常' ? 1 : 2);
	if (mode === '非対応') {
		assert.deepEqual(sizes, [healthy.length, healthy.length]);
		assert.equal(engine.status().cachedBytes, 0);
		assert.equal(files.has(path), false);
		return;
	}
	if (mode === '短い音' || mode === '復号エラー') {
		assert.deepEqual(sizes, [128, healthy.length]);
		assert.equal(requests[1], 'reload');
	}
	assert.equal(engine.status().cachedBytes, healthy.length);
	assert.equal((await files.get(path)?.clone().blob())?.size, healthy.length);
	engine.apply(out, 1);
	ctx.currentTime += 0.12;
	engine.apply(out, 1, 1);
	assert.equal(env.started.length, 1);
});

test('水音は同時に4音まで。再生終了で枠を戻し、移動後や破棄後は鳴らさない', async () => {
	const env = installFakeWebAudio();
	onTestFinished(env.restore);
	const audio = new AudioContext();
	const ctx = env.contexts[0];
	ctx.decodeAudioData = async () => ctx.createBuffer(1, 11 * 32000, 32000);
	const player = createLifePlayer(audio, audio.destination, async () => new Blob(['data']));
	player.update(3, null, false);
	await settle();
	for (let i = 0; i < 7; i++) {
		ctx.currentTime += 0.3;
		player.splash(0.5);
		player.splash(0.5);
	}
	assert.equal(env.started.length, 4);
	env.started[0].stop();
	ctx.currentTime += 0.3;
	player.splash(-1);
	assert.equal(env.started.length, 5);
	player.update(2, null, false);
	assert.ok(env.started.every(s => s.stopped));
	assert.equal(player.splash(0), false);
	player.dispose();
	player.update(3, null, false);
	assert.equal(player.splash(0), false);
	await audio.close();
});
