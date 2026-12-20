/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createRng } from '../logic/rng.js';

// 水滴の中で気泡が鳴る短い音。音程が上がりながら急速に減衰する。
const RATE = 24000;
function bubble(t) {
	return Math.sin(2 * Math.PI * (510 * t + 1320 * t * t)) * (1 - Math.exp(-980 * t)) * Math.exp(-35 * t);
}

// 定常的な高域のノイズを抑え、小さな気泡の減衰音をばらまく。短い共鳴は
// サンプルの漸化式で一度だけ作り、水面と滝で開始位置・再生速度をずらして使う。
function spray(data, rng) {
	let eddy = 0;
	for (let i = 0; i < data.length; i++) {
		eddy += 0.21 * (data[i] - eddy);
		data[i] = eddy * 0.36 + data[i] * 0.077;
	}
	for (let i = 0; i < 780; i++) {
		const start = Math.floor(rng() * data.length);
		const hz = 640 + rng() ** 1.6 * 4900;
		const w = 2 * Math.PI * hz / RATE;
		const a = 2 * Math.cos(w);
		const width = (0.0011 + 0.0042 * rng()) * RATE * (0.68 + 520 / hz);
		const damp = Math.exp(-1 / width);
		const peak = (0.13 + 0.36 * rng() ** 2) * (1.13 - hz * 0.000091);
		let prev = 0, cur = Math.sin(w), env = 1;
		for (let j = 0; j < width * 6; j++) {
			const n = start + j;
			data[n < data.length ? n : n - data.length] += peak * cur * env * (1 - env);
			const next = cur * a - prev;
			prev = cur;
			cur = next;
			env *= damp;
		}
	}
}

/** 既存の主音量につなぐ。利用者が音を有効にした庭園でだけ、モノラルの原音を合成する。 */
export function createGardenMix(ctx, master) {
	const rng = createRng(0x7a4a);
	const voices = new Map();
	const drops = new Set();
	const noise = ctx.createBuffer(1, RATE * 2, RATE);
	const rush = noise.getChannelData(0);
	for (let i = 0; i < rush.length; i++) rush[i] = rng() * 2 - 1;
	const hum = ctx.createBuffer(1, RATE * 2, RATE);
	const motor = hum.getChannelData(0);
	for (let i = 0; i < motor.length; i++) {
		// 2秒で整数周期。わずかな周波数差によるうなりを残す。
		const phase = 2 * Math.PI * i / RATE;
		motor[i] = rush[i] * 0.68 + 0.11 * Math.sin(phase * 66) + 0.09 * Math.sin(phase * 67.5) + 0.055 * Math.sin(phase * 131);
	}
	const drop = ctx.createBuffer(1, Math.round(RATE * 0.22), RATE);
	const plip = drop.getChannelData(0);
	for (let i = 0; i < plip.length; i++) {
		const t = i / RATE;
		plip[i] = bubble(t) * 0.65 + (t > 0.032 ? bubble((t - 0.032) * 1.57) * 0.29 : 0) + rush[i] * 0.22 * Math.exp(-80 * t);
	}
	// 遠くの車道に水音が混じらないよう、街には低域の揺らぎだけを残す。
	const road = ctx.createBuffer(1, RATE, RATE);
	const traffic = road.getChannelData(0);
	let low = 0;
	for (let i = 0; i < traffic.length; i++) {
		low += 0.12 * (rush[i] - low);
		traffic[i] = low * 0.36 + rush[i] * 0.034;
	}
	spray(rush, createRng(0xb12b));
	let nextDrop = ctx.currentTime + 1.3;

	// 画面との同期はエンジンの100msごとの更新。巡回中は同じ原音を保ち、方向と帯域を滑らかに動かす。
	function follow(id, target, buffer, speed) {
		let voice = voices.get(id);
		if (!voice) {
			if (target.gain < 0.0001) return;
			const src = ctx.createBufferSource();
			src.buffer = buffer;
			src.loop = true;
			src.playbackRate.value = speed;
			const filter = ctx.createBiquadFilter();
			filter.type = 'lowpass';
			filter.Q.value = 0.7;
			filter.frequency.value = target.hz;
			const gain = ctx.createGain();
			gain.gain.value = 0;
			const side = ctx.createStereoPanner();
			side.pan.value = target.pan;
			src.connect(filter).connect(gain).connect(side).connect(master);
			src.start(0, rng() * buffer.duration);
			voice = { src, filter, gain, side };
			voices.set(id, voice);
		}
		if (target.gain < 0.0001) {
			// 見送りの余韻が消えた車、遠ざかった水辺や船のループを止める。
			if (voice.quiet == null) {
				voice.quiet = ctx.currentTime;
				voice.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
			} else if (ctx.currentTime - voice.quiet >= 1.2) {
				voice.src.stop();
				voice.side.disconnect();
				voices.delete(id);
			}
			return;
		}
		voice.quiet = null;
		if (target.rate != null) voice.src.playbackRate.setTargetAtTime(target.rate, ctx.currentTime, 0.11);
		voice.filter.frequency.setTargetAtTime(target.hz, ctx.currentTime, 0.18);
		voice.gain.gain.setTargetAtTime(target.gain, ctx.currentTime, 0.18);
		voice.side.pan.setTargetAtTime(target.pan, ctx.currentTime, 0.09);
	}

	function waterDrop(pan, volume = 0.16, speed = 0.86 + 0.38 * rng()) {
		const src = ctx.createBufferSource();
		src.buffer = drop;
		src.playbackRate.value = speed;
		const gain = ctx.createGain();
		gain.gain.value = volume;
		const side = ctx.createStereoPanner();
		side.pan.value = Math.max(-1, Math.min(1, Number(pan) || 0));
		src.connect(gain).connect(side).connect(master);
		drops.add(src);
		src.onended = () => {
			side.disconnect();
			drops.delete(src);
		};
		src.start();
	}

	return {
		waterDrop,
		update(mix) {
			follow('water', mix.water, noise, 0.96);
			follow('stream', mix.stream, noise, 0.703);
			follow('city', mix.city, road, 0.73);
			follow('tire', mix.tire, road, mix.tire.rate);
			follow('rail', mix.rail, hum, 1.72);
			follow('port', mix.port, hum, 1.07);
			follow('ship', mix.ship, hum, 0.74);
			if (ctx.currentTime >= nextDrop) {
				// 復帰時も過去の分は埋めない。雨天は細かな水滴が増える。
				nextDrop = ctx.currentTime + (0.65 + rng() * 4) / (1 + 4 * mix.rain);
				if (mix.near > 0.12) waterDrop(mix.stream.pan + (rng() - 0.5) * 0.68, 0.024 * mix.near, 1.19 + rng() * 1.6);
			}
		},
		stop() {
			for (const { src, side } of voices.values()) {
				src.stop();
				side.disconnect();
			}
			voices.clear();
			for (const src of drops) src.stop();
			drops.clear();
		},
	};
}
