/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 1.5 分のループを鳴らす（設計書 6.4）。<audio> を 2 つ交互に鳴らし、loopSec に来たら
// もう 1 つを頭から鳴らし始めて、3 秒かけて入れ替える（音の強さが落ちない等パワーの重ね方）。
// <audio> は MediaElementAudioSourceNode で Web Audio につなぎ、大きさは GainNode で決める（iPhone は <audio> の音量を変えられない）。
// 外とは setSource・setGain・kick・stop・playing だけでつなぐ。iPhone などで <audio> がうまく鳴らないときは、
// このファイルだけを別のやり方（短いループを AudioBuffer で持つ、など）に替えられる。

const OVERLAP_SEC = 3;
/** 目標が 0 のまま、これだけ続いたら止める（秒）。 */
const IDLE_STOP_SEC = 30;
/** 鳴らし始めは、ゆっくり上げる（時定数・秒）。そのあとは景色に合わせて少し早めに寄せる。 */
const START_TAU = 1.5;
const FOLLOW_TAU = 0.5;
const START_WINDOW_SEC = 4;
/** 再生を断られたとき、やり直すまであける長さ（秒）。 */
const RETRY_PLAY_SEC = 1;

const CURVE_STEPS = 64;
const FADE_IN = new Float32Array(CURVE_STEPS).map((_, i) => Math.sin((Math.PI / 2) * (i / (CURVE_STEPS - 1))));
const FADE_OUT = new Float32Array(CURVE_STEPS).map((_, i) => Math.cos((Math.PI / 2) * (i / (CURVE_STEPS - 1))));

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} out
 * @param {[HTMLAudioElement, HTMLAudioElement]} els
 */
export function createLoopPlayer(ctx, out, els) {
	const level = ctx.createGain();
	level.gain.value = 0;
	level.connect(out);
	const voices = els.map(el => {
		const gain = ctx.createGain();
		gain.gain.value = 0;
		ctx.createMediaElementSource(el).connect(gain).connect(level);
		return { el, gain };
	});
	let loopSec = 0;
	let hasSource = false;
	let playing = false;
	let active = 0;
	let target = 0;
	let startedAt = 0;
	let zeroSince = null;
	let triedAt = -Infinity;

	function play(el) {
		triedAt = ctx.currentTime;
		el.play()?.catch(() => { /* 断られたら、1 秒あけて次の setGain か、次の操作（kick）でやり直す */ });
	}

	/** 鳴っているはずの方が止まっていたら鳴らし直す。 */
	function kick() {
		if (playing && voices[active].el.paused) play(voices[active].el);
	}

	function hold(param, value) {
		const t = ctx.currentTime;
		param.cancelScheduledValues(t);
		param.setValueAtTime(value, t);
	}

	/** 頭から、0 の大きさで鳴らし始める。 */
	function begin() {
		active = 0;
		for (const v of voices) {
			v.el.pause();
			hold(v.gain.gain, 0);
		}
		hold(voices[0].gain.gain, 1);
		hold(level.gain, 0);
		voices[0].el.currentTime = 0;
		play(voices[0].el);
		playing = true;
		startedAt = ctx.currentTime;
		zeroSince = null;
		level.gain.setTargetAtTime(target, ctx.currentTime, START_TAU);
	}

	/** 鳴っている方が loopSec に来たら、もう一方を頭から鳴らして 3 秒で入れ替える。 */
	function swap() {
		const from = voices[active];
		const to = voices[1 - active];
		const t = ctx.currentTime;
		to.el.currentTime = 0;
		play(to.el);
		from.gain.gain.cancelScheduledValues(t);
		to.gain.gain.cancelScheduledValues(t);
		from.gain.gain.setValueCurveAtTime(FADE_OUT, t, OVERLAP_SEC);
		to.gain.gain.setValueCurveAtTime(FADE_IN, t, OVERLAP_SEC);
		active = 1 - active;
	}

	function check() {
		if (!playing) return;
		if (voices[active].el.currentTime >= loopSec) swap();
	}

	for (const [i, v] of voices.entries()) {
		v.el.addEventListener('timeupdate', check);
		// 入れ替えが間に合わずに鳴っている方が終わったら、すぐにもう一方へ移る
		v.el.addEventListener('ended', () => { if (playing && i === active) swap(); });
	}

	return {
		/** ループの中身（Blob の URL など）と、入れ替えを始める秒。 */
		setSource(url, sec) {
			loopSec = sec;
			hasSource = true;
			for (const v of voices) {
				v.el.src = url;
				v.el.load();
			}
		},
		/** 目標の大きさ。0 より大きくなったら頭から 0 で鳴らし始め、0 のまま 30 秒続いたら止める。 */
		setGain(v) {
			const now = ctx.currentTime;
			const changed = Math.abs(v - target) > 0.0005;
			target = v;
			if (!hasSource) return;
			if (v > 0.0005) {
				zeroSince = null;
				if (!playing) { begin(); return; }
				if (ctx.currentTime - triedAt >= RETRY_PLAY_SEC) kick();
				check();
				if (changed) level.gain.setTargetAtTime(v, now, now - startedAt < START_WINDOW_SEC ? START_TAU : FOLLOW_TAU);
				return;
			}
			if (!playing) return;
			if (changed) level.gain.setTargetAtTime(0, now, FOLLOW_TAU);
			zeroSince ??= now;
			if (now - zeroSince >= IDLE_STOP_SEC) this.stop();
		},
		/** 利用者の操作の中で呼ぶ：断られて止まっているループを鳴らし直す。 */
		kick,
		/** すぐに止める（全体の大きさを下げ終えてから呼ぶ）。 */
		stop() {
			playing = false;
			zeroSince = null;
			for (const v of voices) {
				v.el.pause();
				hold(v.gain.gain, 0);
			}
			hold(level.gain, 0);
		},
		get playing() {
			return playing;
		},
		/** 確認用：今どちらの <audio> が鳴っているか（入れ替えの最中は 2 つ）。 */
		get sounding() {
			return voices.filter(v => !v.el.paused).length;
		},
	};
}
