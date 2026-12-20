// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { shallowReactive } from 'vue';
import { clamp } from './mold.js';

const rad = Math.PI / 180;
const delta = (a, b) => Math.atan2(Math.sin(rad * (a - b)), Math.cos(rad * (a - b))) / rad;
export function gravity([beta, gamma], [b0, g0], angle, { yaw, pitch }) {
	const a = angle * rad,
		cos = Math.cos(a),
		sin = Math.sin(a);
	// 持ち方を基準に、端末座標→画面の右・奥→トレー座標の順に変換する。
	const b = delta(beta, b0),
		g = delta(gamma, g0);
	const gain = (d) => Math.sign(d) * clamp((Math.abs(d) - 2) / 33);
	const right = gain(g * cos + b * sin),
		away = gain(g * sin - b * cos) * (Math.sin(pitch) < 0 ? -1 : 1);
	return [right * Math.cos(yaw) - away * Math.sin(yaw), right * Math.sin(yaw) + away * Math.cos(yaw)];
}

export function vibration(event, mass = 20) {
	if (event.type === 'rip') return [18, 34, 26];
	if (event.type !== 'impact' || event.speed < 4.6) return null;
	return Math.round(clamp(4 + 0.97 * event.speed + 0.58 * Math.sqrt(mass * 5) + 9 * event.wet, 8, 38));
}

// 短い摩擦音と泡が弾ける音。音源は最初に操作した時だけ端末内で作る。
function foley() {
	let ctx,
		air,
		output,
		pendingPress = false;
	const last = new Map();

	function unlock(release = false) {
		if (!globalThis.AudioContext) return;
		if (!release) pendingPress = false;
		if (!ctx) {
			ctx = new globalThis.AudioContext();
			air = ctx.createBuffer(1, Math.round(0.45 * ctx.sampleRate), ctx.sampleRate);
			const samples = air.getChannelData(0);
			for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
			output = ctx.createGain();
			output.gain.value = 0.48;
			output.connect(ctx.destination);
		}
		// タッチを離すまで再生できない環境がある。現在の押し音だけを一度再生する。
		const current = ctx;
		const ready = () => {
			if (ctx === current && pendingPress && ctx.state === 'running') play('press');
		};
		if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().then(ready, () => {});
		else ready();
	}

	function grain(start, len, volume, freq, end, filter = 'bandpass', width = 1) {
		const source = ctx.createBufferSource(),
			f = ctx.createBiquadFilter(),
			envelope = ctx.createGain();
		source.buffer = air;
		f.type = filter;
		f.Q.value = width;
		f.frequency.setValueAtTime(freq, start);
		f.frequency.exponentialRampToValueAtTime(end, start + len);
		envelope.gain.setValueAtTime(0.0001, start);
		envelope.gain.linearRampToValueAtTime(volume, start + len * 0.16);
		envelope.gain.exponentialRampToValueAtTime(0.0001, start + len);
		source.connect(f).connect(envelope).connect(output);
		source.start(start, Math.random() * 0.08);
		source.stop(start + len);
	}

	function bubble(t, intensity) {
		const wave = ctx.createOscillator(),
			env = ctx.createGain(),
			freq = 325 + Math.random() * 640;
		wave.frequency.setValueAtTime(freq, t);
		wave.frequency.exponentialRampToValueAtTime(freq * 1.7, t + 0.044);
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(0.055 * intensity, t + 0.003);
		env.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
		wave.connect(env).connect(output);
		wave.start(t);
		wave.stop(t + 0.054);
	}

	function play(type, gain = 1) {
		if (type === 'press') pendingPress = ctx?.state === 'suspended';
		if (ctx?.state !== 'running') return;
		const t = ctx.currentTime;
		if (t - (last.get(type) ?? -1) < (type === 'drop' ? 0.116 : 0.074)) return;
		last.set(type, t);
		const loud = clamp(gain, 0.18, 1.4);
		if (type === 'rip') {
			for (let i = 0; i < 12; i++) {
				const d = Math.random();
				grain(t + 0.012 * i, 0.038 + d * 0.056, 0.16 + d * 0.26, 1500 + d * 4700, 600 + d * 1460, 'bandpass', 2.4);
			}
			grain(t + 0.064, 0.18, 0.55, 520, 128, 'lowpass');
		} else if (type === 'impact') {
			grain(t, 0.18, 0.62 * loud, 415, 76, 'lowpass', 1.6);
			grain(t, 0.12, 0.14 * loud, 1200, 2500);
		} else if (type === 'drop' || type === 'wet') {
			grain(t, 0.15, 0.17 * loud, 2600, 1280);
			bubble(t + 0.013, loud);
			if (type === 'wet') bubble(t + 0.043, loud * 0.7);
		} else {
			const start = type === 'press' ? 1700 : 560 + Math.random() * 580;
			grain(t, 0.19, 0.18 * loud, start, start * 0.32);
			grain(t + 0.006, 0.128, 0.08 * loud, start * 3.2, 1350);
		}
	}

	function hush() {
		if (!ctx) return;
		ctx.close().catch(() => {});
		ctx = air = output = null;
		pendingPress = false;
		last.clear();
	}

	return { unlock, play, hush };
}

export function makeFeedback(app) {
	const audio = foley();
	let touched = false;
	const { copy, signal } = app;
	const feedback = shallowReactive({
		sound: !!globalThis.AudioContext,
		soundAvailable: !!globalThis.AudioContext,
		buzz: false,
		buzzAvailable: typeof globalThis.navigator.vibrate === 'function',
		buzzStatus: '',
		tilt: false,
		tiltAvailable: !!globalThis.DeviceOrientationEvent,
		tiltStatus: '',
		ready: false,
		toggleTilt,
		toggleSound,
		toggleBuzz,
		zero,
		step,
		emit,
		pause,
		play,
		unlock,
	});
	const orientation = () => globalThis.screen.orientation?.angle ?? globalThis.orientation ?? 0;
	let sample = null,
		baseline = null,
		epoch = 0,
		timer,
		latest = -Infinity,
		lastRip = -Infinity,
		filtered = [0, 0];
	const draw = () => {
		if (app.controls.play) app.requestRender();
	};
	// World.advance と同じ閾値を、重力と再描画の両方に使う。
	const active = ([x, y]) => Math.abs(x) + Math.abs(y) > 0.035;

	function calibrating() {
		baseline = null;
		sample = null;
		filtered = [0, 0];
		app.world.tilt = [0, 0];
		feedback.ready = false;
		feedback.tiltStatus = copy.measuring;
		globalThis.clearTimeout(timer);
		timer = globalThis.setTimeout(() => stopTilt(copy.tiltTimeout), 2700);
		draw();
	}

	function measure({ beta, gamma }) {
		if (!feedback.tilt) return;
		if (!Number.isFinite(beta) || !Number.isFinite(gamma)) {
			if (baseline) stopTilt(copy.tiltLost);
			return;
		}
		sample = [beta, gamma];
		if (!baseline) zero();
		const target = gravity(sample, baseline, orientation(), app.scene.view);
		if (active(target) || active(filtered)) draw();
	}

	function zero() {
		if (!sample) return;
		baseline = sample;
		filtered = [0, 0];
		app.world.tilt = [0, 0];
		globalThis.clearTimeout(timer);
		feedback.ready = true;
		feedback.tiltStatus = copy.tiltReady;
		draw();
	}

	function step(dt) {
		if (!baseline || !sample || !app.controls.play) return false;
		const target = gravity(sample, baseline, orientation(), app.scene.view);
		// 内部値は丸めず、閾値を越えた分だけ物理に渡す。目標のごく近くでは
		// 目標値にそろえ、閾値そのものに漸近したまま再描画を続けないようにする。
		const blend = 1 - Math.exp(-dt * 16);
		filtered = filtered.map((v, i) => (Math.abs(v - target[i]) < 0.0001 ? target[i] : v + (target[i] - v) * blend));
		const pushing = active(filtered);
		app.world.tilt = pushing ? filtered : [0, 0];
		if (pushing && app.world.sleeping) app.world.awake();
		// 力が届くまでは描画側で予約し、届いた後の予約は動いている World に任せる。
		return !pushing && active(target);
	}

	function stopTilt(message = '') {
		++epoch;
		globalThis.clearTimeout(timer);
		globalThis.removeEventListener('deviceorientation', measure);
		feedback.tilt = false;
		baseline = null;
		sample = null;
		feedback.ready = false;
		feedback.tiltStatus = message;
		app.world.tilt = [0, 0];
		filtered = [0, 0];
		draw();
	}

	async function toggleTilt(enable) {
		if (!app.active || !feedback.tiltAvailable) return;
		feedback.tilt = enable;
		if (!feedback.tilt) {
			stopTilt();
			return;
		}
		const token = ++epoch;
		const deny = () => stopTilt(copy.tiltDenied);
		try {
			const sensor = globalThis.DeviceOrientationEvent;
			if (typeof sensor.requestPermission === 'function') {
				const answer = await sensor.requestPermission();
				if (epoch !== token) return;
				if (answer !== 'granted') {
					deny();
					return;
				}
			}
			calibrating();
			globalThis.addEventListener('deviceorientation', measure);
		} catch {
			if (token === epoch) deny();
		}
	}

	function rotate() {
		if (feedback.tilt && baseline) calibrating();
	}

	if (globalThis.screen.orientation) globalThis.screen.orientation.addEventListener?.('change', rotate, { signal });
	else globalThis.addEventListener('orientationchange', rotate, { signal });
	if (!feedback.tiltAvailable) feedback.tiltStatus = copy.noTilt;
	if (!feedback.buzzAvailable) feedback.buzzStatus = copy.noBuzz;

	function toggleBuzz(enable) {
		feedback.buzz = enable && feedback.buzzAvailable;
		if (!feedback.buzz) globalThis.navigator.vibrate?.(0);
	}

	function toggleSound(enable) {
		feedback.sound = enable && feedback.soundAvailable;
		if (feedback.sound) unlock();
		else audio.hush();
	}

	function unlock(release) {
		if (!app.active) return;
		touched = true;
		if (!feedback.sound) return;
		try {
			audio.unlock(release);
		} catch {
			audio.hush();
			feedback.sound = false;
			feedback.soundAvailable = false;
		}
	}

	function play(type, gain) {
		if (feedback.sound && app.active) audio.play(type, gain);
	}

	function emit(event) {
		if (event.type === 'impact') {
			play('impact', event.speed / 12);
			if (event.wet > 0.18) play('wet', event.wet);
		} else if (event.type === 'drop') play('drop', 0.28 + event.amount * 2.5);
		else if (event.type === 'rip' || event.type === 'wet') play(event.type);
		if (!touched || !feedback.buzz || !app.active || !globalThis.navigator.vibrate) return;
		const now = globalThis.performance.now();
		// 着地直後の破断は伝え、二連振動の途中で次の着地が割り込まないようにする。
		const rip = event.type === 'rip';
		if (rip ? now - lastRip < 110 : now - latest < 255) return;
		const pulse = vibration(event, event.mass);
		if (pulse) {
			if (rip) lastRip = now;
			latest = now;
			if (!globalThis.navigator.vibrate(pulse)) {
				feedback.buzz = false;
				feedback.buzzStatus = copy.buzzFailed;
			}
		}
	}

	function pause() {
		if (touched && feedback.buzz) globalThis.navigator.vibrate?.(0);
		touched = false;
		audio.hush();
		if (feedback.tilt) stopTilt();
	}

	return feedback;
}
