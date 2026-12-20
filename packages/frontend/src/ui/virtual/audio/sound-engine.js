/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 音を鳴らす仕組みの本体（設計書 6.4〜6.6）。sound-director.js が決めた大きさ・短い音を受け取って鳴らす。
// - 長いループは <audio> 2 本の重ね合わせ（loop-player.js）、短い音は AudioBuffer（shot-player.js）。
// - 音は端末に保存して使い回す（sound-cache.js）。
// - 鳴らすのは「音のボタンが出す・音量が 0 より大きい・タブが見えている」ときだけ（shouldRun）。
//   それ以外になったら 1 秒で下げてループを止め、AudioContext も止める。新しく落とすこともしない。
// - iPhone のマナーモードは、navigator.audioSession を ambient にして OS に任せる（ページからは消音スイッチを読めない）。
// Web Audio を使う部分は createSoundEngine の中だけ。ほかの関数は node でも読み込める（テストする）。
import { SOUNDS, SOUND_VERSION } from '../logic/sound-manifest.js';
import { gardenLoops, mixAt } from '../logic/hataria-sound.ts';
import { createSoundCache } from './sound-cache.js';
import { createLoopPlayer } from './loop-player.js';
import { createShotPlayer } from './shot-player.js';
import { LIFE_FILE } from '../logic/life-sounds.ts';
import { createLifePlayer } from './life-player.ts';
import { createGardenMix } from './hataria-mix.js';

const FADE_IN_SEC = 2;
const FADE_OUT_SEC = 1;
const APPLY_EVERY_MS = 100;
const RETRY_AFTER_MS = 10000;
/** 音量を変えたときに寄せる速さ（秒）。上げ始めの 2 秒の間なら、その残りの時間で寄せる。 */
const VOLUME_GLIDE_SEC = 0.1;
/** 操作の中で鳴らし始めたとき、AudioContext が動き出すのを待つ長さ。 */
const RESUME_WAIT_MS = 300;
/** 2F の窓越しの音：こもり具合を寄せる時間・素通しの周波数・山を立てない Q（フロアの設計 8） */
const MUFFLE_SEC = 0.6;
const OPEN_HZ = 20000;
const MUFFLE_Q = 0.7;
/**
 * ブラウザが「音を出してよい操作」に数えるもの。タッチの押し始め（pointerdown）は数えないので受けない。
 * マウスは押した時点で数えられ、離した後の pointerup・click でもまだ有効。Esc のキーは数えない。
 */
const GESTURE_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'];

const wait = ms => new Promise(r => setTimeout(r, ms));

/**
 * 先に落とす順：目標が 0 より大きいループ → 短い音 → 残りのループ。落とし済み（落とし中）は含めない。
 * @param {ReadonlyArray<{ id: string, kind: string }>} sounds
 * @param {Record<string, number>} loops
 * @param {Set<string>} loaded
 * @returns {string[]}
 */
export function loadOrder(sounds, loops, loaded) {
	const left = sounds.filter(s => !loaded.has(s.id));
	const needed = left.filter(s => s.kind === 'loop' && (loops[s.id] ?? 0) > 0);
	const shots = left.filter(s => s.kind === 'shot');
	const rest = left.filter(s => s.kind === 'loop' && !((loops[s.id] ?? 0) > 0));
	return [...needed, ...shots, ...rest].map(s => s.id);
}

/** 古い処理を捨てるための番号。next() のたびに前の番号は古くなる。 */
export class Generation {
	constructor() { this._n = 0; }
	next() { return ++this._n; }
	isCurrent(n) { return n === this._n; }
}

/** 鳴らしてよいか：音のボタンが「出す」で、音量が 0 より大きく、タブが見えている。 */
export function shouldRun({ enabled, volume, hidden }) {
	return Boolean(enabled) && volume > 0 && !hidden;
}

/**
 * 開いた後の最初の操作で音を鳴らし始めるための見張り。onGesture はその操作の中で呼ぶ。
 * onGesture が true（か true になる Promise）を返したら見張りをやめる。false なら次の操作でもう一度呼ぶ。
 * @param {EventTarget} target
 * @param {() => boolean | Promise<boolean>} onGesture
 * @returns {() => void} 見張りをやめる関数
 */
export function armFirstGesture(target, onGesture) {
	let busy = false;
	let done = false;
	const handler = async e => {
		if (done || busy) return;
		if (e.type === 'keydown' && e.key === 'Escape') return;
		busy = true;
		try {
			if (await onGesture()) disarm();
		} catch { /* 次の操作でもう一度 */ } finally {
			busy = false;
		}
	};
	function disarm() {
		done = true;
		for (const type of GESTURE_EVENTS) target.removeEventListener(type, handler, true);
	}
	for (const type of GESTURE_EVENTS) target.addEventListener(type, handler, true);
	return disarm;
}

/** メニューの音量（0〜1）から全体の大きさへ。耳に合わせて 2 乗にする。 */
const volumeCurve = v => v * v;

/** iPhone で <audio> を鳴らせるようにするための、0.1 秒の無音（8 kHz・8 bit の WAV）。 */
function silentWavUrl() {
	const n = 800;
	const bytes = new Uint8Array(44 + n);
	const view = new DataView(bytes.buffer);
	const text = (at, s) => [...s].forEach((c, i) => { bytes[at + i] = c.charCodeAt(0); });
	text(0, 'RIFF'); view.setUint32(4, 36 + n, true); text(8, 'WAVE'); text(12, 'fmt ');
	view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
	view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
	text(36, 'data'); view.setUint32(40, n, true);
	bytes.fill(128, 44);
	let bin = '';
	for (const b of bytes) bin += String.fromCharCode(b);
	return `data:audio/wav;base64,${btoa(bin)}`;
}

/**
 * @param {{ sounds?: typeof SOUNDS, version?: string, base?: string }} [options]
 */
export function createSoundEngine({ sounds = SOUNDS, version = SOUND_VERSION, base = '' } = {}) {
	const byId = new Map(sounds.map(s => [s.id, s]));
	const loopIds = sounds.filter(s => s.kind === 'loop').map(s => s.id);
	const cache = createSoundCache({ version });
	const gen = new Generation();
	const pool = new Map();
	const urls = new Set();
	let disposed = false;
	let life = null;
	const players = new Map();
	const loaded = new Set();
	const loading = new Map();
	const failedAt = new Map();
	let ctx = null;
	let master = null;
	let shots = null;
	/** @type {import('../logic/hataria-sound.ts').GardenAmbient | null} */
	let garden = null;
	let gardenMix = null;
	/** 2F の窓越しの音（フロアの設計 8）。屋外の音にだけかける低域通過フィルタ。null は素通し */
	let muffle = null;
	let muffleHz = null;
	let enabled = false;
	let volume = 1;
	let hidden = false;
	let running = false;
	let targets = {};
	let lastLoops = -Infinity;
	let stopTimer = null;
	const sizes = new Map();
	async function read(file) {
		const blob = await cache.get(base + file);
		// 再取得やデコードの再試行で同じ素材の容量を二重計上しない。
		if (!disposed) sizes.set(file, blob.size);
		return blob;
	}
	/** 鳴らし始めの上げ（2 秒）が終わる時刻（AudioContext の時計） */
	let fadeUntil = 0;
	/** まだ無音の WAV を持っている <audio>（ループの中身を渡す前）と、鳴らせるようにできたもの */
	const silentEls = new Set();
	const unlocked = new WeakSet();
	let silent = null;

	function ramp(param, value, sec) {
		const t = ctx.currentTime;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.linearRampToValueAtTime(value, t + sec);
	}

	/** 初めて「出す」にした時（利用者の操作の中）：AudioContext と、使い回す <audio> を作る。 */
	function setup() {
		ctx = new AudioContext();
		master = ctx.createGain();
		master.gain.value = 0;
		muffle = ctx.createBiquadFilter();
		muffle.type = 'lowpass';
		muffle.Q.value = MUFFLE_Q;
		// 作る前に決まっていた値は、寄せずにそのまま入れる（起動直後に 2F なら最初からこもっている）
		muffle.frequency.value = muffleHz ?? OPEN_HZ;
		muffle.connect(master);
		master.connect(ctx.destination);
		shots = createShotPlayer(ctx, muffle);
		silent = silentWavUrl();
		for (const id of loopIds) {
			const pair = [new Audio(), new Audio()];
			for (const el of pair) {
				el.preload = 'auto';
				el.src = silent;
				silentEls.add(el);
			}
			pool.set(id, pair);
		}
		cache.prune();
	}

	/**
	 * 操作の中で <audio> を一度鳴らして止めておく（iPhone は、こうしておかないと後から鳴らせない）。
	 * 断られたもの（操作の外だった、など）は、次に呼ばれた時にもう一度。鳴らしかけのループは、ここで鳴らし直す。
	 */
	function unlockPool() {
		const tries = [];
		for (const el of silentEls) {
			if (unlocked.has(el)) continue;
			tries.push(Promise.resolve(el.play()).then(() => {
				unlocked.add(el);
				if (silentEls.has(el)) el.pause();
			}, () => {}));
		}
		for (const p of players.values()) p.kick();
		return tries;
	}

	function load(id) {
		if (disposed || loaded.has(id)) return Promise.resolve();
		if (loading.has(id)) return loading.get(id);
		if (Date.now() - (failedAt.get(id) ?? -Infinity) < RETRY_AFTER_MS) return Promise.resolve();
		const s = byId.get(id);
		const p = (async () => {
			const blob = await read(s.file);
			if (disposed) return;
			if (s.kind === 'shot') {
				await shots.load(id, blob);
			} else {
				for (const el of pool.get(id)) silentEls.delete(el);
				const player = createLoopPlayer(ctx, muffle, pool.get(id));
				const url = URL.createObjectURL(blob);
				urls.add(url);
				player.setSource(url, s.loopSec);
				players.set(id, player);
				if (running) player.setGain(targets[id] ?? 0);
			}
			loaded.add(id);
		})().catch(err => {
			if (disposed) return;
			failedAt.set(id, Date.now());
			console.warn(`Could not prepare the sound (${id})`, err);
		}).finally(() => loading.delete(id));
		loading.set(id, p);
		return p;
	}

	/** 今要るループと短い音を先に落とす。別の季節・天候のループは必要になった時に apply から読む。 */
	async function pump(n) {
		const skip = new Set([...loaded, ...loading.keys()]);
		if (garden) {
			for (const s of sounds) {
				if (s.kind === 'shot' || s.id === 'fire-a' || s.id === 'fire-b') skip.add(s.id);
			}
		}
		const order = loadOrder(sounds, targets, skip);
		const now = order.filter(id => byId.get(id).kind === 'shot' || (targets[id] ?? 0) > 0);
		if (running && gen.isCurrent(n)) await Promise.all(now.map(load));
	}

	function start() {
		running = true;
		const n = gen.next();
		clearTimeout(stopTimer);
		stopTimer = null;
		ctx.resume().catch(() => {});
		fadeUntil = ctx.currentTime + FADE_IN_SEC;
		ramp(master.gain, volumeCurve(volume), FADE_IN_SEC);
		lastLoops = -Infinity;
		pump(n);
	}

	function stop() {
		running = false;
		life?.stop();
		shots?.stop();
		stopGarden();
		const n = gen.next();
		ramp(master.gain, 0, FADE_OUT_SEC);
		clearTimeout(stopTimer);
		stopTimer = setTimeout(() => {
			stopTimer = null;
			if (!gen.isCurrent(n)) return;
			for (const p of players.values()) p.stop();
			ctx.suspend().catch(() => {});
		}, FADE_OUT_SEC * 1000);
	}

	function stopGarden() {
		// 音声ノードは止め、約 500 KB の原音だけは次の入場に使い回す。
		gardenMix?.stop();
		if (disposed) gardenMix = null;
	}

	/** @param {import('../logic/hataria-sound.ts').GardenAmbient | null} ambient */
	function setGarden(ambient) {
		const changed = Boolean(ambient) !== Boolean(garden);
		garden = ambient;
		if (!changed) return;
		life?.stop();
		lastLoops = -Infinity;
		if (garden) {
			// 読み込み途中の炎も、あとから音を上げない。
			targets = gardenLoops(targets, mixAt(garden));
			players.get('fire-a')?.stop();
			players.get('fire-b')?.stop();
			shots?.stop();
		} else {
			stopGarden();
			if (running) pump(gen.next());
		}
	}

	/** こもり具合を寄せる（周波数は耳に合わせて指数で）。同じ値なら何もしない（毎コマ呼ばれるため） */
	function setMuffle(hz) {
		const next = Number.isFinite(hz) && hz > 0 ? Math.min(OPEN_HZ, hz) : null;
		if (next === muffleHz) return;
		muffleHz = next;
		if (!muffle) return;
		const t = ctx.currentTime;
		const f = muffle.frequency;
		f.cancelScheduledValues(t);
		f.setValueAtTime(f.value, t);
		f.exponentialRampToValueAtTime(next ?? OPEN_HZ, t + MUFFLE_SEC);
	}

	/** 「出す・音量・タブ」の 3 つから、鳴らすか止めるかを決める。 */
	function reconcile() {
		if (!ctx || disposed) return;
		const want = shouldRun({ enabled, volume, hidden });
		if (want && !running) start();
		else if (!want && running) stop();
		// 予約を消してから寄せる（足すだけだと、鳴らし始めの 2 秒の上げが後から上書きする）
		else if (want) ramp(master.gain, volumeCurve(volume), Math.max(VOLUME_GLIDE_SEC, fadeUntil - ctx.currentTime));
		else if (ctx.state === 'running' && !stopTimer) ctx.suspend().catch(() => {});
	}

	return {
		/**
		 * 音のボタンを「出す」にした時・前回「出す」のまま開いた後の操作で、その操作の中で呼ぶ。
		 * 鳴り始められたら true。音量 0 などで鳴らさないとき、操作の外で断られたときは false（次の操作でもう一度呼ぶ）。
		 */
		async enable() {
			if (disposed) return false;
			try {
				if (navigator.audioSession) navigator.audioSession.type = 'ambient';
			} catch { /* 選べないブラウザでは何もしない */ }
			if (!ctx) setup();
			enabled = true;
			const tries = unlockPool();
			reconcile();
			if (!shouldRun({ enabled, volume, hidden })) return false;
			// 前に操作の外で始めて止まったままなら、この操作の中で動かし直す
			if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), wait(RESUME_WAIT_MS)]);
			await Promise.race([Promise.all(tries), wait(RESUME_WAIT_MS)]);
			return !disposed && running && ctx.state === 'running' && [...silentEls].every(el => unlocked.has(el));
		},
		disable() {
			enabled = false;
			reconcile();
		},
		/** メニューの音量（0〜1）。0 のときは鳴らさない。 */
		setVolume(v) {
			volume = Math.max(0, Math.min(1, Number(v) || 0));
			reconcile();
		},
		setHidden(h) {
			hidden = Boolean(h);
			reconcile();
		},
		/** 2F の窓越しの音。hz（低域通過の周波数）へ 600ms で寄せる。null で素通し（20000Hz） */
		setMuffle,
		setGarden,
		/** 水面を押した画面上の左右位置（-1〜1） */
		waterDrop(pan) {
			if (!garden || !running || ctx?.state !== 'running') return;
			gardenMix ??= createGardenMix(ctx, muffle);
			if (!life?.splash(pan)) gardenMix.waterDrop(pan);
		},
		/** sound-director の結果。短い音は毎回鳴らし、ループの大きさは 100 ms に 1 回まで寄せる。 */
		apply(out, floor = 0, stoke = 0) {
			if (disposed) return;
			if ('muffle' in out) setMuffle(out.muffle?.hz ?? null);
			if (!garden) targets = out.loops;
			if (!ctx || !running) return;
			// 生活音は室内でめくる紙も含むので、窓のフィルタを通さず主音量につなぐ。
			if (floor && ctx.state === 'running') {
				life ??= createLifePlayer(ctx, master, () => read(LIFE_FILE), () => {
					sizes.delete(LIFE_FILE);
					cache.discard(base + LIFE_FILE);
				});
				life.update(floor, garden, stoke > 0.06);
			} else life?.stop();
			// 時計が止まっている間（操作の外で断られた、など）は短い音を鳴らさない。たまって、動いた時にまとめて鳴るため
			if (!garden && ctx.state === 'running') {
				for (const s of out.shots) {
					if (shots.has(s.id)) shots.play(s.id, s.gain, s.pan);
					else load(s.id);
				}
			}
			const now = performance.now();
			if (now - lastLoops < APPLY_EVERY_MS) return;
			lastLoops = now;
			if (garden) {
				const mix = mixAt(garden);
				targets = gardenLoops(out.loops, mix);
				if (ctx.state === 'running') {
					gardenMix ??= createGardenMix(ctx, muffle);
					gardenMix.update(mix);
				}
			}
			for (const id of loopIds) {
				const v = targets[id] ?? 0;
				const player = players.get(id);
				if (player) player.setGain(v);
				else if (v > 0) load(id);
			}
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			enabled = running = false;
			gen.next();
			clearTimeout(stopTimer);
			life?.dispose();
			shots?.stop();
			stopGarden();
			garden = null;
			for (const p of players.values()) p.stop();
			for (const pair of pool.values()) {
				for (const el of pair) {
					el.pause();
					el.removeAttribute('src');
					el.load();
				}
			}
			silentEls.clear();
			for (const url of urls) URL.revokeObjectURL(url);
			urls.clear();
			pool.clear();
			players.clear();
			ctx?.close().catch(() => {});
		},
		status() {
			return {
				enabled,
				state: ctx ? ctx.state : 'none',
				cachedBytes: [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0),
				playing: [...players].filter(([, p]) => p.playing).map(([id]) => id),
				sounding: Object.fromEntries([...players].map(([id, p]) => [id, p.sounding]).filter(([, n]) => n > 0)),
				master: master ? master.gain.value : 0,
			};
		},
	};
}
