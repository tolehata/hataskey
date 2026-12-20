/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// テスト用の偽の Web Audio と <audio>（node で鳴らす仕組みを確かめるため）。
// 「利用者の操作の中か」を env.activation で切り替える。操作の外では、ブラウザと同じく
// AudioContext は suspended のまま（resume は終わらない）、<audio> の play() は断られる。

/** 大きさなどの予約。予約がすべて終わったあとの値は、時刻がいちばん後ろの予約で決まる。 */
export class FakeParam {
	constructor(value = 0) {
		this.value = value;
		this.events = [];
	}
	setValueAtTime(v, t) { this.events.push({ v, t }); return this; }
	linearRampToValueAtTime(v, t) { this.events.push({ v, t }); return this; }
	exponentialRampToValueAtTime(v, t) { this.events.push({ v, t }); return this; }
	setTargetAtTime(v, t) { this.events.push({ v, t }); return this; }
	setValueCurveAtTime(curve, t, d) { this.events.push({ v: curve[curve.length - 1], t: t + d }); return this; }
	cancelScheduledValues(t) { this.events = this.events.filter(e => e.t < t); return this; }
	/** 予約がすべて終わったあとの値 */
	settled() {
		const last = [...this.events].sort((a, b) => a.t - b.t).at(-1);
		return last ? last.v : this.value;
	}
}

const node = extra => ({ connect: n => n, disconnect() {}, ...extra });

/**
 * globalThis に AudioContext・Audio を置く。戻り値で操作の中かどうかと、作られたものを見られる。
 * @returns {{ activation: boolean, contexts: object[], audios: object[], started: object[], restore(): void }}
 */
export function installFakeWebAudio() {
	const env = { activation: true, contexts: [], audios: [], started: [] };
	const saved = { AudioContext: globalThis.AudioContext, Audio: globalThis.Audio };

	class FakeAudioContext {
		constructor() {
			this.currentTime = 0;
			this.sampleRate = 48000;
			this.state = env.activation ? 'running' : 'suspended';
			this.destination = node();
			this.gains = [];
			this.panners = [];
			this.filters = [];
			env.contexts.push(this);
		}
		createGain() { const g = node({ gain: new FakeParam(1) }); this.gains.push(g); return g; }
		createStereoPanner() { const p = node({ pan: new FakeParam(0) }); this.panners.push(p); return p; }
		createBiquadFilter() { const f = node({ type: 'lowpass', frequency: new FakeParam(350), Q: new FakeParam(1) }); this.filters.push(f); return f; }
		createMediaElementSource() { return node(); }
		createBuffer(channels, length, sampleRate) {
			const data = Array.from({ length: channels }, () => new Float32Array(length));
			return { sampleRate, duration: length / sampleRate, getChannelData: i => data[i] };
		}
		createBufferSource() {
			return node({
				buffer: null, playbackRate: new FakeParam(1), onended: null, stopped: false,
				start() { env.started.push(this); },
				stop() { this.stopped = true; this.onended?.(); },
			});
		}
		async decodeAudioData() { return { duration: 0.2 }; }
		resume() {
			if (!env.activation) return new Promise(() => {});
			this.state = 'running';
			return Promise.resolve();
		}
		close() { this.state = 'closed'; return Promise.resolve(); }
		suspend() { this.state = 'suspended'; return Promise.resolve(); }
	}

	class FakeAudio {
		constructor() {
			this.src = '';
			this.paused = true;
			this.currentTime = 0;
			this.playCalls = 0;
			this.listeners = {};
			env.audios.push(this);
		}
		play() {
			this.playCalls++;
			if (!env.activation) return Promise.reject(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' }));
			this.paused = false;
			return Promise.resolve();
		}
		pause() { this.paused = true; }
		load() {}
		removeAttribute(name) { if (name === 'src') this.src = ''; }
		addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
	}

	globalThis.AudioContext = FakeAudioContext;
	globalThis.Audio = FakeAudio;
	env.FakeAudio = FakeAudio;
	env.restore = () => Object.assign(globalThis, saved);
	return env;
}

/** 待っている Promise をひととおり進める。 */
export const settle = (ms = 0) => new Promise(r => setTimeout(r, ms));
