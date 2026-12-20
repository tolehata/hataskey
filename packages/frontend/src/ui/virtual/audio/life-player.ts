/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { GardenAmbient } from '../logic/hataria-sound.js';
import type { LifeCue } from '../logic/life-director.js';
import type { LifeSound } from '../logic/life-sounds.js';
import { createLifeDirector } from '../logic/life-director.js';
import { LIFE_CLIPS } from '../logic/life-sounds.js';

// 復号は音を有効にしたときの一度だけ。速度を変えても次の音が漏れないように
// サンプル単位で切り分け、長い元バッファは保持しない。
function unpack(ctx: BaseAudioContext, audio: AudioBuffer) {
	const clips = new Map<LifeSound, AudioBuffer>();
	const pcm = audio.getChannelData(0);
	const rate = audio.sampleRate;
	for (const id of Object.keys(LIFE_CLIPS) as LifeSound[]) {
		const { offset, duration } = LIFE_CLIPS[id];
		const from = Math.round(offset * rate);
		const to = Math.round((offset + duration) * rate);
		if (to > pcm.length) throw new Error('Incomplete UI V sound');
		const clip = ctx.createBuffer(1, to - from, rate);
		clip.getChannelData(0).set(pcm.subarray(from, to));
		clips.set(id, clip);
	}
	return clips;
}

export function createLifePlayer(ctx: BaseAudioContext, out: AudioNode, read: () => Promise<Blob>, discard?: () => void) {
	const active = new Set<AudioBufferSourceNode>();
	const director = createLifeDirector(play);
	let clips: Map<LifeSound, AudioBuffer> | null = null;
	let loading = false;
	let disposed = false;
	let retryAt = 0;
	let retriedDecode = false;
	let floor = 0;
	let lastDrop = -Infinity;

	async function prepare() {
		loading = true;
		let received = false;
		try {
			const blob = await read();
			received = true;
			const data = await blob.arrayBuffer();
			if (disposed || !floor) return;
			const audio = await ctx.decodeAudioData(data);
			if (!disposed) clips = unpack(ctx, audio);
		} catch {
			if (disposed) return;
			// 取得自体の失敗には間隔を空けて再試行する。復号・切り出しの失敗は生活音だけを取り直す。
			// 取り直しても読めない端末では、この再生器の間は従来の環境音だけを続ける。
			retryAt = ctx.currentTime + 30;
			if (received) {
				discard?.();
				if (retriedDecode) retryAt = Infinity;
				retriedDecode = true;
			}
		} finally {
			loading = false;
		}
	}

	function play({ id, gain, pan, hz, rate }: LifeCue) {
		const buffer = clips?.get(id);
		if (!buffer || active.size >= 4 || !floor) return;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.value = Math.min(hz, ctx.sampleRate * 0.48);
		filter.Q.value = 0.5;
		const level = ctx.createGain();
		level.gain.value = gain;
		const side = ctx.createStereoPanner();
		side.pan.value = Math.max(-1, Math.min(1, pan));
		source.connect(filter).connect(level).connect(side).connect(out);
		active.add(source);
		source.onended = () => {
			active.delete(source);
			source.disconnect();
			filter.disconnect();
			level.disconnect();
			side.disconnect();
		};
		source.start();
	}

	function stop() {
		if (!floor) return;
		floor = 0;
		lastDrop = -Infinity;
		director.reset();
		for (const source of active) source.stop();
		active.clear();
	}

	return {
		update(here: number, garden: GardenAmbient | null, stoking: boolean) {
			if (disposed) return;
			if (here !== floor) stop();
			floor = here;
			if (!floor) return;
			if (clips) director.update(ctx.currentTime, floor, garden, stoking);
			else if (!loading && ctx.currentTime >= retryAt) void prepare();
		},
		splash(pan: number) {
			if (floor !== 3 || !clips) return false;
			const now = ctx.currentTime;
			if (now - lastDrop > 0.16) {
				play({ id: 'splash', gain: 0.215, pan, hz: 9200, rate: 0.94 + Math.random() * 0.14 });
				lastDrop = now;
			}
			return true;
		},
		stop,
		dispose() {
			disposed = true;
			stop();
			clips = null;
		},
	};
}
