/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色を組んで回す（設計 6.3。モック main.js の移し）。描き手・景色・カメラ・後処理・時間・天気・出来事・音・画質の監督、
// 席・カプセルの軌道・ガラスの板・扉と階の読み込み・お知らせの欠片・読みやすさ・なぞりを、ここに置く。DOM の部品は持たない。
// Vue とは world-types.ts の窓口だけで話す。Vue は VWorld の関数を呼び、景色は events に知らせを出す。景色の側から Vue を呼ばない。
//   - モックで部品を呼んでいた所は events.emit に、部品から呼ばれていた所は窓口の関数にした。
//   - 起動画面の順番（モック ui/boot-screen.js の中の logic/boot-sequence.js と logic/boot-progress.js）は、扉を描くこちらで回し、
//     描くための様子を bootFrame で知らせる（字・進みの線・細い線の階数計を描くのは Vue）。
//   - カプセルの軌道（モック ui/capsules-ui.js の位置の計算）はこちらが持ち、Vue が描いた [data-capsule-id] の要素の
//     transform・opacity・z-index・visibility だけを毎コマ書く。
//   - お知らせのダイアログ（モック ui/announcements.js）は、こちらが CSS3D の入れ物を 3D に置き、Vue がその中に描く。欠片はこちら。
// 数値・順番・時間は main.js のまま。作り物（作った人・投稿・通知・お知らせ・オンラインの数・写し）と、
// 調べる板（?debug=1 と URL の確かめ）の配線は移さない。調べる板（VDebug）には internals を出す。

import * as THREE from 'three/webgpu';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { backdropCap, clampDelta, FramePacer, RestPacer } from './logic/loop.js';
import { QualityGovernor } from './logic/governor.js';
import { frameStats } from './logic/frame-stats.js';
import { ShadowSchedule } from './logic/shadow-schedule.js';
import { createBufferSizer, renderPixelRatio, scenePixelBudget } from './logic/resolution.js';
import { createCameraRig, withArrivalView } from './scene/camera-rig.js';
import { createCompileQueue } from './logic/quiet-compile.js';
import { compileInBatches, compileView } from './scene/compile-view.js';
import { TimeController } from './logic/time-of-day.js';
import { applyOvercast } from './logic/overcast.js';
import { WeatherDirector, PICK_RAMP_MS } from './logic/weather.js';
import { FireStoke, EventScheduler } from './logic/events.js';
import { createVirtualClock } from './logic/virtual-clock.js';
import { isTap } from './logic/gesture.js';
import { createRng } from './logic/rng.js';
import { SoundDirector } from './logic/sound-director.js';
import { SOUND_BASE } from './logic/sound-manifest.js';
import { createSoundEngine, armFirstGesture } from './audio/sound-engine.js';
import { TIER_PRESETS, recommendTier, loadQuality, saveQuality, qualityFor } from './logic/quality.js';
import { createLowSpecWatch, isLowest, saveLowSpec, forgetLowSpec } from './logic/low-spec.js';
import { createSky } from './scene/sky.js';
import { createSunbeams } from './scene/sunbeams.js';
import { createGreenery } from './scene/greenery.js';
import { createCity } from './scene/city.js';
import { createCityTraffic } from './scene/city-traffic.js';
import { createMountains } from './scene/mountains.js';
import { createClouds } from './scene/clouds.js';
import { cloudShadeAt } from './scene/cloud-field.js';
import { createSea } from './scene/sea.js';
import { createBalcony } from './scene/balcony.js';
import { createFire, FIRE_POS } from './scene/fire.js';
import { createPlants } from './scene/plants.js';
import { createRoomVisibility } from './scene/room-visibility.js';
import { createWeatherFx } from './scene/weather-fx.js';
import { createShip } from './scene/ship.js';
import { createGulls } from './scene/gulls.js';
import { createSkyEvents } from './scene/sky-events.js';
import { createPost } from './scene/post.js';
import { createBackdropProbe } from './scene/backdrop-probe.js';
import { estimateBackdrop } from './logic/backdrop-estimate.js';
import { createReadability } from './world/readability.js';
import { createRooftop } from './world/rooftop.ts';
import { createArrivalWaves } from './logic/hataria-capsules.ts';
import { createRenderGuard } from './world/render-guard.ts';
import { createPartQualities, syncPartQualities } from './world/part-quality.ts';
import { applySunShadowSize, refreshShadowReceivers } from './world/sun-shadow.ts';
import { createRunGate } from './world/run-gate.ts';
import { createDeviceLostGate } from './world/device-lost.ts';
import { createTapGate } from './world/tap-gate.ts';
import { createStringLights } from './scene/string-lights.js';
import { createPresence } from './scene/presence.js';
import { createMascotChair } from './scene/mascot-chair.js';
import { createHatakyuSeat } from './scene/hatakyu-seat.js';
import { PresenceRoom, Throttle } from './logic/presence.js';
import { createElevator, FLOOR_RIDE_TIMING } from './logic/elevator.js';
import { isBrowserKey } from './logic/trip-keys.js';
import { startFloor } from './logic/floors.js';
import { loadGarden, loadStudy, preloadFloor } from './logic/floor-modules.js';
import { createElevatorDoors } from './scene/elevator-doors.js';
import { createFloorLoader } from './logic/floor-loader.js';
import { createDissolveFx } from './scene/dissolve-fx.js';
import { drawAnnounceTexture } from './world/ann-texture.js';
import { fitDialogWidth } from './logic/dialog-fit.js';
import { Pager, ringDistance } from './logic/pager.js';
import { createGlassPages } from './scene/glass-pages.js';
import { normalizeRing, ringYawStep, pageName, openTemp, closeTemp, savedRing, ringAnchor } from './logic/page-ring.js';
import { createBootProgress } from './logic/boot-progress.js';
import { createBootSequence } from './logic/boot-sequence.js';
import { rendererOptions } from './logic/renderer-options.js';
import { isLightTap } from './logic/tap-hide.js';
import { createLeaveWatch } from './logic/page-leave.js';
import { CapsuleQueue } from './logic/capsules.js';
import { CAPSULE_PACE, CAPSULE_MAX_VISIBLE } from './logic/capsule-timeline.js';
import { capsulePose, CAPSULE_LIFE_MS } from './logic/capsule-path.js';
import { keepInView, easeZoom } from './logic/capsule-hover.js';
import { createEmitter } from './world-events.ts';
import { createPageNearGate } from './page-near.ts';
import { attachSwipeTracked } from './swipe-tracked.ts';
import { diffPeople, applyPeopleDiff } from './people-diff.ts';
import { createCapsuleIntake } from './capsule-intake.ts';

/** @typedef {import('./world-types').VWorld} VWorld */
/** @typedef {import('./world-types').VWorldEvents} VWorldEvents */

// 写しのあった種類（モック main.js の SNAP_FILES のキー）。本物の画面を入れた重い板として、写しの板と同じに扱う
// （遠くても消さずに透かし、押せるかどうかは止まっている間だけ切り替える。glass-pages.js の snap の枝）
const SNAP_KINDS = new Set(['home', 'cal', 'todo', 'mood', 'meal', 'flowers', 'hatady', 'hatafeed', 'notifications']);
const FIRE_PAGE = 0;
// 1F と同じく、ガラスのページは目の高さ（書斎の目は 4.45m）より 0.1m 下
const STUDY_PAGE_Y = 4.35;
/** 書斎を組む段の数（studyStep が呼ばれる回数。測った値） */
const STUDY_BOOT_STEPS = 33;
const STUDY_SLICE_MS = 22;
// 臨時のページ（設計 4.9）
const TEMP_GROW_MS = 500; // 間隔が詰まる・戻る長さ
const TEMP_FADE_MS = 350; // 板が縮みながら薄れる長さ
// お知らせのダイアログ（モック ui/announcements.js）
const DIALOG_POS = new THREE.Vector3(0, 1.62, -3.0);
const DIALOG_DIST = 7;
const GLOW_NIGHT = new THREE.Color('#ffb070');
const GLOW_DAY = new THREE.Color('#cfefff');
// 日・月の光がこれより弱い間は、日の影を描き直さない（月の光は最大 0.25、空の明かりは 0.25 以上あるので、この強さの影は見えない）
const SUN_SHADOW_MIN_INTENSITY = 0.005;
// カプセル（モック ui/capsules-ui.js）。カプセルを見る距離の目安。火の上（約 4.6m）で等倍、沖へ遠ざかるほど小さくなる
const NEAR = 4.6;
const LEAVE_MS = 1200;
const ABORT = Symbol('world disposed');

const yieldFrame = () => new Promise(r => {
	// 先に来た側で相方を外す。復帰した一コマ目にタイムアウト済みの予約を持ち込まない。
	const frame = requestAnimationFrame(() => { clearTimeout(timer); r(); });
	const timer = setTimeout(() => { cancelAnimationFrame(frame); r(); }, 100);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** start に保存先が渡されなかったとき：この画面の中だけで覚える（モックの鍵を localStorage から読まないように） */
function memoryStorage() {
	const m = new Map();
	return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
/** 端末の保存。使えない環境（プライベートウィンドウなど）でも止まらない（モック main.js の safeStorage） */
function safeStorageOf(storage) {
	return {
		getItem(k) { try { return storage.getItem(k); } catch { return null; } },
		setItem(k, v) { try { storage.setItem(k, v); } catch { /* 保存できない環境では、この画面の中だけで動く */ } },
		removeItem(k) { try { storage.removeItem(k); } catch { /* 同上 */ } },
	};
}
const copyRing = r => r.map(e => ({ ...e, ...(Array.isArray(e.cards) ? { cards: [...e.cards] } : {}) }));
const copyPrefs = p => ({
	...p,
	time: { ...p.time },
	favorites: p.favorites ? [...p.favorites] : null,
	pages: p.pages ? copyRing(p.pages) : null,
	pagesUpper: p.pagesUpper ? copyRing(p.pagesUpper) : null,
});

/**
 * 調べる板（モック ui/debug.js）の代わり。景色が書く値を覚え、ボタンは名前と動きの組として控える（VDebug が internals から描く）
 */
function createDebugSink() {
	const state = { backend: '', tier: '', fps: 0, perf: '', governor: '', extra: '', clock: '' };
	const buttons = new Map();
	return {
		state,
		buttons,
		visible: false,
		setBackend(v) { state.backend = v; },
		setTier(v) { state.tier = v; },
		setFps(v) { state.fps = v; },
		setPerf(v) { state.perf = v; },
		setGovernor(v) { state.governor = v; },
		setExtra(v) { state.extra = v; },
		button(label, fn) { buttons.set(label, fn); return null; },
	};
}

/**
 * 起動画面の順番（モック ui/boot-screen.js から DOM を除いたもの）。順番は logic/boot-sequence.js、進みは logic/boot-progress.js。
 * 毎コマ（裏のタブで rAF が来なくても 100ms ごと）順番を進め、描くための様子を onFrame に渡す。
 * main が呼んでいた setDial・rendererReady・finish・setFloor・fail と、on('openDoors'・'veiled'・'done') を持つ。
 */
function createBootRunner({ reduceMotion, floor, onFrame, onProgress }) {
	const progress = createBootProgress({ finishMs: 140 });
	const seq = createBootSequence({ reduceMotion, timing: { light: 250, numeral: 150, fade: 280 } });
	/** @type {Map<string, Array<() => void>>} */
	const listeners = new Map();
	const emit = type => { for (const fn of listeners.get(type) ?? []) fn(); };
	let lastT = performance.now();
	let finishing = null;
	let resolveDone = null;
	let builtSent = false;
	let veiled = false;
	let dial = null;
	let curFloor = floor;
	let stopped = false;

	const frameOf = shown => {
		const st = seq.state;
		return { phase: st.phase, light: st.light, fade: st.fade, fallbackDial: st.fallbackDial, numeralLit: st.numeralLit, shown, dial, floor: curFloor };
	};
	function loop() {
		if (stopped) return;
		const now = performance.now();
		const dt = Math.min(100, Math.max(0, now - lastT));
		lastT = now;
		const shown = progress.step(dt);
		const events = seq.update(dt);
		// 進みが満ちたら組み終わったと渡す（このコマの dt は前の段の分なので、数字の点灯時間は次のコマから数える）
		if (finishing && !builtSent && progress.complete) {
			builtSent = true;
			seq.built();
		}
		const st = seq.state;
		if (st.phase === 'fading' && !veiled && st.fade >= 0.5) {
			veiled = true;
			emit('veiled');
		}
		for (const e of events) {
			if (e.type === 'done' && !veiled) emit('veiled');
			emit(e.type);
			if (e.type === 'done') resolveDone?.();
		}
		onFrame(frameOf(shown));
		if (st.phase === 'done' || st.phase === 'failed') return;
		schedule();
	}
	function schedule() {
		let fired = false;
		const go = () => {
			if (fired) return;
			fired = true;
			loop();
		};
		requestAnimationFrame(go);
		setTimeout(go, 100);
	}

	return {
		progress: {
			set(stage, value) {
				progress.set(stage, value);
				onProgress(stage, value);
			},
		},
		begin() { schedule(); },
		stop() { stopped = true; },
		/** 3D の階数計の画面の位置（{ x, y, r }。r は文字盤の半径）。描き手が立ち上がったあと、毎コマ渡す */
		setDial(g) {
			if (g && Number.isFinite(g.x) && Number.isFinite(g.y) && g.r > 0) dial = { x: g.x, y: g.y, r: g.r };
		},
		/** 扉とかごを描けた（暗い所に扉が描いてある）。ここから灯りが点く */
		rendererReady() { seq.rendererReady(); },
		/** 景色を組み終えた。進みを満たしてから、行き先の数字を灯して扉を開ける。'done' で解決する */
		finish() {
			if (finishing) return finishing;
			progress.finish();
			finishing = new Promise(resolve => { resolveDone = resolve; });
			return finishing;
		},
		/** 最後にいた階を替える（2F を組めず 1F で始めるとき） */
		setFloor(n) { curFloor = n; },
		/** 止まる。扉が描けていれば扉は閉じたまま、その前に理由を出す（overDoors）。返り値は知らせたか（起動が済んでいたら知らせない） */
		fail(message) {
			const phase = seq.state.phase;
			if (phase === 'done' || phase === 'failed') return null;
			const overDoors = phase !== 'dark';
			seq.fail(message);
			onFrame(frameOf(progress.shown));
			return { overDoors };
		},
		/** @param {'openDoors'|'veiled'|'done'} type */
		on(type, fn) {
			if (!listeners.has(type)) listeners.set(type, []);
			listeners.get(type).push(fn);
		},
		get state() { return seq.state; },
	};
}

/**
 * @returns {VWorld}
 */
export function createWorld() {
	/** @type {import('./world-types').VEmitter<VWorldEvents>} */
	const events = createEmitter();
	let disposed = false;
	let started = false;
	let internals = null;
	/** 片付け（作った順に積み、逆の順に外す） */
	const cleanups = [];
	const ac = new AbortController();
	const listen = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
	const alive = () => { if (disposed) throw ABORT; };

	// ── 組み終わる前にも受け取る値（組んだら当てる）と、先に作っておける決まりごと ──
	/** メニューの選択（start で渡したもの。setPrefs で入れ替える） */
	let prefs = null;
	/** 輪の保存（setRing だけが変える。setPrefs は見ない）。階に着いたときの輪はここから作る */
	const ringPrefs = { pages: null, pagesUpper: null, favorites: null };
	let upperRole = null;
	let dim = 0;
	let pageRoom = null;
	/** 景色の物の押しを止めるか（Vue が渡す。押した瞬間の「閉じるだけ」の判断） */
	const tapGate = createTapGate();
	/** 窓口で渡された人（来た順）。席は PresenceRoom で決める */
	const peopleOf = { 1: [], 2: [] };
	const roofRoom = new PresenceRoom({ seats: 6 });
	const room = new PresenceRoom({ seats: 6 });
	const studyRoom = new PresenceRoom({ seats: 8 });
	const seatById = new Map();
	const studySeatById = new Map();
	/** 座っている人の id と、当ててあるミュート（階ごと。people-diff.ts の diffPeople に渡す） */
	const seatedMutedOf = { 1: new Map(), 2: new Map() };
	const muted = new Set();
	// 火から立ちのぼる投稿の待ちの列（モック main.js の capsuleQueue。作り物の投稿の代わりに emitCapsule が入れる）
	const capsuleQueue = new CapsuleQueue({ maxVisible: CAPSULE_MAX_VISIBLE });
	/** 出ているカプセル（start で軌道を回す） */
	const caps = [];
	const arrivals = createArrivalWaves();
	// 待っている・出ている id は入れない（同じ要素を二つのカプセルが取り合わないように。capsule-intake.ts）
	const capsuleIntake = createCapsuleIntake(capsuleQueue, { isShown: id => caps.some(c => c.id === id) });
	let capsuleTimelineId = null;
	let mascotArt; // undefined は「まだ渡されていない」
	let pendingMotion;
	let pendingQuality; // undefined は「選ばれていない」（null は推奨を選んだ）
	let annHost = null;
	let annPose = null;
	/** いまいる階（フロアの設計 5.8）。2F から開くときも、書斎を組み終えるまでは 1F（終わりのほうで切り替える） */
	let floor = 1;
	/** start の中で組んだもの。窓口の関数は、組む前はここが null なので静かに何もしない */
	let live = null;
	/** 扉の段取りのキーの受け手を外す（起動が失敗したとき、アプリのキーを食べ続けないように。run が入れる） */
	let dropDoorKeys = null;

	function getAnnHost() {
		if (!annHost) {
			annHost = document.createElement('div');
			annHost.className = 'v-ann-host';
		}
		return annHost;
	}

	async function run(o) {
		const { canvas, css3d, capsuleLayer } = o;
		const safeStorage = safeStorageOf(o.storage ?? memoryStorage());
		// 動きを減らす設定（モックは ?debug=1&reduce=1 でも同じにしていた。確かめの口は start の reduceMotion）
		let reduceMotion = pendingMotion ?? o.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
		prefs = copyPrefs(prefs ?? o.prefs);
		if (!ringPrefs.pages) ringPrefs.pages = prefs.pages;
		if (!ringPrefs.pagesUpper) ringPrefs.pagesUpper = prefs.pagesUpper;
		ringPrefs.favorites = prefs.favorites;
		upperRole ??= o.upperAllowed ?? o.floor === 2;
		// 開いたときの階（フロアの設計 5.8）。2F の書斎は 1F の景色のあとに組んでから切り替える
		const bootFloor = startFloor(o.floor, { upperRole });
		// 選択中の階のコードだけ GPU の初期化と並行で読み始める。失敗の処理は実際の load 側で行う。
		preloadFloor(bootFloor);

		// 起動画面の進み。景色を組む途中で 1 コマ譲り、線が止まって見えないようにする
		const bootScreen = createBootRunner({
			reduceMotion,
			floor: bootFloor,
			onFrame: f => events.emit('bootFrame', f),
			onProgress: (stage, value) => events.emit('bootProgress', { stage, value }),
		});
		cleanups.push(() => bootScreen.stop());
		live = { fail: msg => bootScreen.fail(msg) };
		const bootProgress = bootScreen.progress;
		// 階を移る間（扉が動いている間）は、キーをアプリに渡さない。Esc だけ受けて動きを飛ばす（フロアの設計 5.3。配線は下の階を移るところ）。
		// ブラウザのショートカット（Cmd/Ctrl/Alt との組み合わせと F キー）は既定の動きを止めない（起動が遅いときも読み込み直せるように）。
		// ほかのキーの受け手より先に受けるため、ここで付ける
		let elevatorKeys = null;
		const doorKeysAc = new AbortController();
		dropDoorKeys = () => doorKeysAc.abort();
		window.addEventListener('keydown', e => {
			if (!elevatorKeys?.busy()) return;
			e.stopImmediatePropagation();
			if (isBrowserKey(e)) return;
			e.preventDefault();
			if (e.key === 'Escape') elevatorKeys.skip();
		}, { capture: true, signal: AbortSignal.any([ac.signal, doorKeysAc.signal]) });
		bootScreen.begin();
		bootProgress.set('code', 1);
		document.fonts?.ready.then(() => { if (!disposed) bootProgress.set('fonts', 1); });

		// 描き手の装置を失った印（眠りからの戻り・GPU の切り替えなど）。立てたら、コマと音を止めて二度と動かさない
		let deviceLostFlag = false;
		/** 音を消す（音の部品を作ったあとに入れる。装置を失うのが起動の途中でも落ちないように） */
		let muteSound = null;
		// WebGL2 になると分かっているとき（navigator.gpu がない）は、canvas を MSAA なしで作る（logic/renderer-options.js）
		const mobile = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 900);
		const rendererOpts = rendererOptions(!!navigator.gpu, mobile);
		const renderer = new THREE.WebGPURenderer({ canvas, antialias: rendererOpts.antialias, forceWebGL: false });
		// three r180 は、装置を失うと onDeviceLost を呼ぶだけ（既定は console.error と内部の印）で、景色は止まるか黒いままになる。
		// 既定の受け手も残したうえで、Vue に知らせて窓を出す（自分で片付けたときの 'destroyed'・片付けのあとは知らせない）
		const defaultOnLost = renderer.onDeviceLost;
		const deviceLostGate = createDeviceLostGate({
			isDisposed: () => disposed,
			notify: lost => {
				deviceLostFlag = true;
				setRunning(false);
				muteSound?.();
				dropDoorKeys?.(); // 台帳 808 行の直し：扉の間に装置を失っても、扉のキーの受け手（Tab などを止める）を残さない
				events.emit('deviceLost', lost);
			},
		});
		renderer.onDeviceLost = info => {
			defaultOnLost?.call(renderer, info);
			deviceLostGate(info);
		};
		cleanups.push(() => {
			renderer.setAnimationLoop(null);
			renderer.dispose();
		});
		await renderer.init();
		alive();
		// 内側の描き先（トーンマッピングの前に景色を描く所・後処理の pass）の MSAA は、canvas と別に戻す。最初に描く前に
		if (rendererOpts.samplesAfterInit != null) renderer.samples = rendererOpts.samplesAfterInit;
		// 描き込みが 1 度失敗しても、描き先などを戻して景色が黒いままにならないようにする
		// ガードは呼ぶ所ごとに分ける（1 つを使い回すと、別の所の成功で「失敗が続いている」が戻り、warn が毎コマ出る）
		const makeGuard = where => createRenderGuard(renderer, e => console.warn(`Draw failed, the frame was dropped (${where})`, e));
		const setBufferSize = createBufferSizer(renderer);
		const bootGuard = makeGuard('boot light');
		const postGuard = makeGuard('lower floors');
		const probeGuard = makeGuard('brightness readout');
		const overlayGuard = makeGuard('dissolving particles');
		// コマを回すのは、起動の最後を過ぎてから（起動の間に表へ戻っても回し始めない）
		const runGate = createRunGate(setRunning);
		bootProgress.set('renderer', 1);
		const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
		// 色は HDR で作り、最後に映画のようなトーンマッピングで画面の色にする
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.05;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFSoftShadowMap;

		const scene = new THREE.Scene();
		scene.background = new THREE.Color('#05080f');
		const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 8000);
		const rig = createCameraRig(camera);

		const debug = createDebugSink();
		debug.setBackend(backend);

		// 画質（仕様 7.9）。保存がなければ端末の情報から推奨の段階を決める（モックの ?tier= の固定は調べる板とともに外した）
		const TIER_NAME = { low: '低', medium: '中', high: '高' };
		const screenPx = screen.width * screen.height * Math.min(devicePixelRatio, 2) ** 2;
		const recommended = recommendTier({ backend, isMobile: mobile, memoryGb: navigator.deviceMemory ?? null, screenPx });
		const savedQuality = loadQuality(safeStorage);
		let qualityState = qualityFor(savedQuality, recommended, { reduceMotion });
		const quality = { ...qualityState.q };
		// 量（particles）は部品の受け持ちごとに分けて持つ（天気・火の粉と煙・植物と木の飾り・光の筋のほこり）。
		// 部品は作るときに渡された入れ物を持ち続けるので、部品ごとに 1 つずつ作って渡し、画質が変わるたびに中身を書き換える
		const partQ = createPartQualities(quality);
		/** 部品 → その部品に渡す画質の入れ物（なければ共有の quality） */
		const qualityOf = new Map();
		const withQuality = (part, q) => {
			qualityOf.set(part, q);
			return part;
		};
		const tierText = st => (st.label === '推奨' ? `推奨（${TIER_NAME[st.tier]}）` : st.label);
		debug.setTier(tierText(qualityState));
		// すりガラスのにじみの切り替え（モックは html の no-blur）は、Vue が qualityChanged の q.glassBlur で当てる
		events.emit('qualityChanged', { state: qualityState });
		let fpsCap = quality.fpsCap;
		let pixelRatioScale = quality.pixelRatio;
		// 描いている間ずっとコマの時間を見張り、苦しいときは描き方を軽くする（仕様 5.5）。要素や効果は切らない。
		// 段階（推奨・低・中・高）の中で動かす。利用者が解像度を決めたとき（カスタム）は、解像度だけ動かさない
		const governor = new QualityGovernor({ targetMs: 1000 / (fpsCap || 60) });
		const pinnedRes = st => st.custom != null && st.custom.pixelRatio !== TIER_PRESETS[st.tier].pixelRatio;
		governor.pinRes(pinnedRes(qualityState));
		governor.hold(3000); // 開いた直後は、素材の準備でコマが乱れるので数えない
		// いちばん軽い設定でも 5 fps 以下の端末には、低スペックの警告を出す（設計 4.8。読み込みのあとの 15 秒は数えない猶予）
		// 前に警告を出した端末も、猶予のあとで見直す（速く動けば覚えを消し、まだ遅ければ警告する。最後の読み手の I1）
		const lowSpec = createLowSpecWatch({ recheck: !!o.lowSpecRecheck });

		// 時間・天気・火の勢い
		const rng = createRng(Date.now() >>> 0);
		const clock = createVirtualClock();
		const time = new TimeController({ now: clock.now });
		const weather = new WeatherDirector({ month: clock.now().getMonth() + 1, rng });
		const stoke = new FireStoke();
		const shipSched = new EventScheduler({ minMs: 3 * 60000, maxMs: 8 * 60000, rng });
		const gullSched = new EventScheduler({ minMs: 2 * 60000, maxMs: 6 * 60000, rng });

		// ── 起動（フロアの設計 5.5）：景色より先に、最後にいた階の扉とかごだけを組み、かごの灯りを点けてから景色を組む ──
		// 扉（3D）。カメラの子として景色の中に置く。層の数は画質から（すりガラスのにじみがなければ格子とブロンズの 2 重）
		const doors = createElevatorDoors(scene, camera, quality, { renderer });
		cleanups.push(() => doors.dispose());
		// 扉の段取り。起動は閉じた扉から（行き先の数字は、組み終わってから起動画面の順番で灯す）
		const elevatorAt = (floor, closed = false) => createElevator({
			floor, layers: doors.layers, reduceMotion, closed, timing: FLOOR_RIDE_TIMING,
		});
		let elevator = elevatorAt(bootFloor, true);
		const post = createPost(renderer, scene, camera, quality, mobile);
		const drawPost = () => post.render();
		function drawLower() {
			if (!deviceLostFlag) postGuard.run(drawPost);
		}
		/** 起動画面が終わるまで（'done'） */
		let booting = true;
		/** 起動の間、行き先の数字を灯す（起動画面の numeralLit。扉の段取りの数字は、開け始めるまで消えている） */
		const withBootLamp = st => (booting && bootScreen.state.numeralLit && st.lamp == null ? { ...st, lamp: st.floor } : st);
		/**
		 * 起動の灯り：扉とかごだけを描き（景色はまだない）、かごの天井の灯りを点ける。点き切ったら（起動画面の 'startBuilding'）戻る。
		 * 扉の素材は先に裏でコンパイルしておき、灯りが点く間にコマを止めない
		 */
		async function lightUpDoors() {
			const dpr = Math.min(devicePixelRatio, 2);
			const ratio = renderPixelRatio({ cssW: innerWidth, cssH: innerHeight, dpr, budgetPx: scenePixelBudget(mobile, qualityState.auto), scale: pixelRatioScale });
			setBufferSize(innerWidth, innerHeight, ratio);
			post.setPixelScale(ratio / (dpr * pixelRatioScale));
			rig.setAspect(innerWidth / innerHeight);
			rig.update(1e4);
			doors.setAspect(innerWidth / innerHeight);
			// ピントは扉に（すぐに合わせる）。にじみの強さは今の時間の空から
			post.focusOn(doors.focusDistance);
			post.update(1e4, innerWidth / innerHeight, 1 - applyOvercast(time.state, weather.state).capsuleDay * 0.8);
			// 火の陽炎は扉の上にかけない（ふだんは毎コマ火の位置から入れるが、起動の灯りの間はまだ回していない）
			post.setHaze(0.5, 0.5, 0, 0, false);
			doors.setLight(0);
			doors.apply(elevator.state, 0);
			// 起動時は閉じた表面しか見えない。金属・木・数字をまとめて同期コンパイルすると
			// 端末によっては長く固まるため、扉の表面だけを小分けにしてから点灯する。
			const front = createCompileQueue();
			let last = performance.now();
			await compileInBatches(
				select => compileView(scene, camera, () => post.compileScene(), select),
				front,
				async progress => {
					if (progress < 1 && performance.now() - last >= 17) {
						await yieldFrame();
						last = performance.now();
					}
					alive();
				},
				mobile ? 4 : 7,
			);
			await front.finish();
			alive();
			const draw = dt => {
				// 灯りは、はじめゆっくり、終わりもなめらかに点く
				const k = bootScreen.state.light;
				doors.setLight(k * k * (3 - 2 * k));
				doors.apply(withBootLamp(elevator.state), dt);
				bootGuard.run(() => post.render());
				bootScreen.setDial(doors.dialScreen);
			};
			draw(0);
			bootScreen.rendererReady();
			// 奥の格子・ガラスは点灯中に準備し、表面を再送しない。開く前に完了を待つ。
			const inner = createCompileQueue();
			inner.add(doors.prewarm(() => post.compileScene(), true));
			let t = performance.now();
			while (bootScreen.state.phase === 'lighting') {
				await yieldFrame();
				alive();
				const now = performance.now();
				draw(Math.min(100, now - t));
				t = now;
			}
			await inner.finish();
			alive();
		}
		await lightUpDoors();

		// 起動の画面の下の段に、いま組んでいるものを出す（bootStep）。字を描かせてから組み始めるよう、知らせたら 1 コマ譲る
		const bootStep = step => events.emit('bootStep', { step });
		bootStep(bootFloor === 1 ? 'balcony' : 'city');
		await yieldFrame();
		alive();

		// 景色の部品
		// 組む途中で 1 コマずつ譲り、読み込みの進みと、次に組むものを渡す（2F から開くときは、景色で半分、書斎で残りの半分）
		const sceneStep = async (k, next) => {
			bootProgress.set('scene', (k / 5) * (bootFloor === 2 ? 0.5 : 1));
			bootStep(next);
			await yieldFrame();
			alive();
		};
		const sky = createSky(scene, quality);
		// 1F だけの部品（バルコニーの家具・火・人・マスコット・ハタキュ・植物・陽の筋・灯りの紐）は lounge にまとめ、2F の書斎にいる間は隠す
		// （フロアの設計 5.6）。明かりだけは景色の直下に残す（明かりを隠すと景色の明かりの数が変わり、景色じゅうの素材が組み直されて固まる。
		// 2F では強さを 0 にする）。部品を作る前後で景色の子を比べ、新しく足された物を lounge へ移す
		const loungeRoot = new THREE.Group();
		loungeRoot.name = 'lounge';
		scene.add(loungeRoot);
		const loungeLights = [];
		const loungeParts = new Set();
		const coastView = mobile ? createRoomVisibility() : null;
		const loungeView = mobile ? createRoomVisibility() : null;
		const studyView = mobile ? createRoomVisibility() : null;
		const lounge = make => {
			const before = new Set(scene.children);
			const out = make();
			loungeParts.add(out);
			for (const obj of [...scene.children]) {
				if (before.has(obj) || obj === loungeRoot) continue;
				if (obj.isLight) loungeLights.push(obj);
				else loungeRoot.attach(obj);
			}
			return out;
		};
		// 影の作り置き：描き直すコマだけ needsUpdate を立てる。
		// 植物を揺らす設定がオフでも葉は少し（0.15）揺れるので、揺れのための描き直しはいつも行う
		const shadowSchedule = new ShadowSchedule();
		shadowSchedule.setSway(true);
		const sunShadowDir = new THREE.Vector3();

		// 屋上は独立した景色。下の階が必要になるまで家具、火、椅子、船や鳥、専用の画像を作らない。
		// 街と光源の構成は 1F・2F 共通。家具、座席、植栽とアバターの画像は 1F への初回移動で揃える。
		const parts = [sky];
		let balcony, fire, ship, gulls, skyEvents, presence, mascotChair, hatakyuSeat, weatherFx;
		function ensureBalcony() {
			if (balcony) return;
			balcony = withQuality(lounge(() => createBalcony(scene, partQ.plants, { now: clock.now, visibility: loungeView })), partQ.plants);
			loungeParts.add(balcony.facade);
			parts.push(balcony, balcony.facade);
			balcony.olive.setMode(prefs.olive);
		}
		function buildCity() {
			parts.splice(1, 0, createCity(scene, quality, { cloudShade: cloudShadeAt }), createCityTraffic(scene, quality),
				createMountains(scene, quality, { cloudShade: cloudShadeAt, visibility: coastView }), withQuality(createClouds(scene, partQ.weather), partQ.weather), createSea(scene, quality));
		}
		function buildFireAndSky() {
			fire = withQuality(lounge(() => createFire(scene, partQ.fire)), partQ.fire);
			ship = createShip(scene, quality);
			gulls = createGulls(scene, quality);
			skyEvents = createSkyEvents(scene, quality);
			fire.onPop = strength => { if (floor === 1) soundDirector.pop(strength); };
			gulls.onEvent = (event, x) => soundDirector.gull(event, x);
		}
		function buildSeats() {
			presence = lounge(() => createPresence(scene, { fixedChairs: balcony.fixedChairs }));
			// マスコット専用の椅子（マスコットを設定しているときだけ、椅子ごと出す）
			mascotChair = lounge(() => createMascotChair(scene, { fireLight: fire.shadowLight }));
			// 画像を読む（ハタキュの絵）
			const loadImage = src => new Promise((resolve, reject) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => reject(new Error(`Could not load the image: ${src}`));
				img.src = src;
			});
			// いつも火のそばにいるハタキュ（マスコットとは別。既定はいる。メニューで外せる）
			hatakyuSeat = lounge(() => createHatakyuSeat(scene, { fireLight: fire.shadowLight, loadImage }));
			if (prefs.hatakyu) hatakyuSeat.show(true, { instant: true }).catch(() => {});
			if (mascotArt) applyMascot(mascotArt, { instant: true });
		}
		function buildLights() {
			weatherFx = withQuality(createWeatherFx(scene, partQ.weather), partQ.weather);
			parts.push(fire, withQuality(lounge(() => createSunbeams(scene, partQ.motes)), partQ.motes), lounge(() => createStringLights(scene, quality, loungeView)), weatherFx, ship, gulls, skyEvents);
			if (bootFloor === 1) ensureLounge();
			// 1F の部品の中にある明かり（火の明かり）も、景色の直下へ移す（位置はそのまま）
			scene.updateMatrixWorld(true);
			const nested = [];
			loungeRoot.traverse(obj => { if (obj.isLight) nested.push(obj); });
			for (const l of nested) {
				scene.attach(l);
				loungeLights.push(l);
			}
			// 火の光を後から移した分だけ並べ直し、影の初回描画前後で光源の順序を揃える。
			loungeLights.sort((a, b) => a.id - b.id);
			for (const light of loungeLights) scene.add(light);
		}
		// ここで足す 1F 専用の部品は光源を増やさない。書斎のパイプラインは再利用できる。
		let loungeBuilt = false;
		function ensureLounge() {
			if (loungeBuilt) return;
			ensureBalcony();
			buildSeats();
			parts.push(presence);
			parts.splice(parts.indexOf(weatherFx), 0, lounge(() => createPlants(scene, quality, loungeView)),
				withQuality(lounge(() => createGreenery(scene, partQ.plants, loungeView)), partQ.plants));
			loungeBuilt = true;
		}

		// 起動も屋上からの移動も、同じ部品を一度だけ組む。途中で屋上の描画が失敗した場合は
		// 残りを同期的に組んで 1F に戻せるよう、完了した段階を共有する。
		const lowerStages = [buildCity, buildFireAndSky, buildLights];
		let lowerStage = 0;
		function nextLowerStage() {
			lowerStages[lowerStage]();
			lowerStage++;
		}
		async function prepareLower(step) {
			while (lowerStage < lowerStages.length) {
				nextLowerStage();
				await step(lowerStage);
			}
		}
		if (bootFloor !== 3) {
			if (bootFloor === 1) {
				ensureBalcony();
				await sceneStep(1, 'city');
			}
			const nextSteps = ['fire', 'lights', 'brightness'];
			await prepareLower(k => sceneStep(k + 1, nextSteps[k - 1]));
		}
		// 画面の明るさ（ガラスの読みやすさの調整に使う）。後処理のない段では測らない
		const probe = createBackdropProbe(renderer, post, mobile ? { w: 128, h: 72 } : undefined);
		cleanups.push(() => probe.dispose());
		if (bootFloor !== 3) await sceneStep(5, 'materials');
		const hazeAt = new THREE.Vector3();
		const hazeEdge = new THREE.Vector3();
		const hazeTop = new THREE.Vector3();
		const fireTip = new THREE.Vector3();
		const fireRim = new THREE.Vector3();
		const fireRimX = new THREE.Vector3();
		const fireRimZ = new THREE.Vector3();
		const ctx = { reduceMotion, sky: time.state, weather: weather.state, timeSec: 0, stoke: 0, hour: time.shownHour, month: clock.now().getMonth() + 1, celestial: sky.celestial, camera };

		// ── 一緒に火を囲む人（本物はストリームの集まり。来た順の人を Vue が setPeople で渡す。設計 6.7.2） ──
		/** 2F に着いてから最初に渡された書斎の人は、もう座っている（instant）。フロアの設計 5.7 */
		let studyFresh = false;
		/** その階の集まりを、渡された人の並びにそろえる。帰った人を先に外し、来た人を来た順に空いている前の席へ（差分は people-diff.ts） */
		function syncPeople(n) {
			const isStudy = n === 2;
			if (isStudy ? !study || floor !== 2 : !presence) return;
			const r = isStudy ? studyRoom : room;
			const seats = isStudy ? studySeatById : seatById;
			const seatedMuted = seatedMutedOf[n];
			const people = isStudy ? study.people : presence;
			const instant = isStudy && studyFresh;
			if (isStudy) studyFresh = false;
			let changed = false;
			applyPeopleDiff(diffPeople(seatedMuted, peopleOf[n]), {
				leave(id) {
					const seat = seats.get(id);
					r.leave(id);
					seats.delete(id);
					seatedMuted.delete(id);
					if (seat != null) people.leave(seat);
					changed = true;
				},
				mute(id, on) {
					seatedMuted.set(id, on);
					const seat = seats.get(id);
					if (seat != null) people.setMuted(seat, on);
				},
				join(p) {
					// 満員なら座らない（別の火に入る）。次にそろえるとき、空いていれば座る
					const seat = r.join(p);
					if (seat == null) return;
					seats.set(p.id, seat);
					seatedMuted.set(p.id, !!p.muted);
					if (isStudy) people.join(p, seat, { instant });
					else people.join(p, seat);
					if (p.muted) people.setMuted(seat, true);
					changed = true;
				},
			});
			// 座ったあとで本物のアバターの絵が届いた人は、顔だけ描き直す（1F の presence も 2F の書斎も refresh を持つ）
			for (const p of peopleOf[n]) {
				const seat = seats.get(p.id);
				if (seat != null && p.image && people.personAt(seat)?.image !== p.image) people.refresh(seat, p);
			}
			muted.clear();
			for (const k of [1, 2]) for (const p of peopleOf[k]) if (p.muted) muted.add(p.id);
			if (changed) shadowSchedule.markDirty();
		}
		/** 今の階でその人が座っている席の頭の上（画面の位置）。モック main.js の seatAnchor・studyAnchor */
		const anchorV = new THREE.Vector3();
		function seatAnchor(userId) {
			const up = floor === 2;
			const seat = floor === 3 ? roofRoom.seatOf(userId) : (up ? studySeatById : seatById).get(userId);
			const people = up ? study?.people : presence;
			// 2F の書斎にいる間は、1F の人は見えない
			const garden = !up && roof.active;
			if (seat == null || (!garden && !people?.isVisible(seat))) return null;
			(garden || people).anchor(seat, anchorV).project(camera);
			return { x: (anchorV.x + 1) / 2 * innerWidth, y: (1 - anchorV.y) / 2 * innerHeight, visible: anchorV.z < 1 && Math.abs(anchorV.x) < 1.1 };
		}
		/** 2F を離れた：書斎の集まりから抜ける（誰もいない部屋に戻す） */
		function leaveStudy() {
			for (const m of studyRoom.members) studyRoom.leave(m.user.id);
			studySeatById.clear();
			seatedMutedOf[2].clear();
			peopleOf[2] = [];
			study?.people.clear();
		}

		// ── 景色の薄暗さとお知らせの欠片 ──
		// 読んだお知らせが粒になって霧散する。描き方の準備は起動のときに済ませる（消える瞬間に止まらないように）
		const dissolveFx = createDissolveFx(renderer, camera);
		dissolveFx.prepare().catch(e => console.warn('Failed to prepare the dissolve effect', e));
		// お知らせのダイアログの入れ物（モック ui/announcements.js の CSS3D。中身と時間の流れは Vue。こちらは置く所と欠片）
		const annCss = new CSS3DRenderer();
		annCss.domElement.style.pointerEvents = 'none';
		annCss.domElement.className = 'css3d-root';
		css3d.appendChild(annCss.domElement);
		cleanups.push(() => {
			annCss.domElement.remove();
			// 片付けたら、待っている霧散も済ませる（帯を消してよい）
			const done = annBurstDone;
			annBurstDone = null;
			done?.();
		});
		const annScene = new THREE.Scene();
		const annObj = new CSS3DObject(getAnnHost());
		annObj.visible = false;
		annScene.add(annObj);
		const fwd = new THREE.Vector3();
		const dialogAt = new THREE.Vector3();
		const annUp = new THREE.Vector3();
		let annPxPerM = 1;
		/** 欠片に入れ替えた（1）・帯を消した（2） */
		let annBurst = 0;
		let annBurstDone = null;
		let annW = 0;
		let annH = 0;
		/** 欠片の光の色を決める昼の度合い（毎コマ updateAnnouncement が覚える） */
		let annDay = 0;

		// ── 音（設計書 2026-12-04-hatabonfire-sound）。何をどの大きさで鳴らすかは director、鳴らすのは engine ──
		// マナーモード（iPhone）は engine が OS に任せ、音量 0 のときは鳴らさない。それ以外は鳴らす
		const stillShip = { active: false, progress: 0, x: 0 };
		const soundEngine = createSoundEngine({ base: SOUND_BASE });
		const soundDirector = new SoundDirector({ rng: createRng((Date.now() >>> 0) ^ 0x50da) });
		soundEngine.setVolume(prefs.volume);
		soundEngine.setHidden(document.hidden || deviceLostFlag);
		muteSound = () => soundEngine.setHidden(true);
		cleanups.push(soundEngine.dispose);
		// 同じ描画装置・カメラを引き継ぐ。扉もカメラの子なので、切り替えても移動を続けられる。
		const gardenGuard = makeGuard('HATARIA');
		let viewMs = null;
		let returning = false;
		function leaveView(capture = false) {
			if (viewMs == null) return;
			viewMs = null;
			returning = false;
			events.emit('viewingChanged', { active: false, capture });
		}
		function setViewing(active) {
			if (!active) {
				returning = viewMs != null;
			} else if (roof.active && viewMs == null && !booting && !elevatorBusy() && !pager.moving && !pager.dragging && pager.targetPage === FIRE_PAGE) {
				viewMs = 0;
				events.emit('viewingChanged', { active: true });
			}
		}
		let roofQualityChanged = false;
		let lastRoofStep = -Infinity;
		let roofStepName;
		async function roofStep(signal, progress) {
			if (booting) {
				bootProgress.set('scene', progress);
				const next = progress >= 0.56 ? 'materials' : progress >= 0.36 ? 'fire' : 'city';
				if (next !== roofStepName) {
					roofStepName = next;
					bootStep(next);
				}
			}
			if (performance.now() - lastRoofStep >= 28) {
				await yieldFrame();
				lastRoofStep = performance.now();
			}
			if (signal.aborted) throw ABORT;
			alive();
		}
		const roof = createRooftop(async signal => {
			const { buildHataria } = await loadGarden();
			alive();
			lastRoofStep = -Infinity;
			const step = progress => roofStep(signal, progress);
			await step(0.2);
			roofQualityChanged = false;
			return buildHataria({ renderer, camera, quality: qualityState.q, tier: qualityState.tier, reduceMotion, mobile, serverTime: o.serverTime }, step);
		}, async (garden, signal) => {
			const step = progress => roofStep(signal, progress);
			await step(0.56);
			await garden.prepare({ ...ctx, sky: applyOvercast(time.state, weather.state), weather: weather.state, hour: time.shownHour }, roofRoom.seats, step);
			if (booting && !signal.aborted) bootProgress.set('scene', 1);
		});
		cleanups.push(() => {
			if (roof.active) scene.add(camera);
			roof.leave();
		});
		const setSoundOn = on => (on ? soundEngine.enable() : soundEngine.disable());
		// ブラウザは操作の前に音を出させないので、ボタンが「出す」なら、開いた後の最初の操作（押して離す・キー）で鳴らし始める。
		// 鳴り始められなかったら（音量 0 など）、次の操作でもう一度。途中で「消す」にしたら見張りをやめる
		if (prefs.sound) cleanups.push(armFirstGesture(document, () => (prefs.sound ? soundEngine.enable() : true)));

		// ── ページの輪（第 2 弾 A）：焚き火が 0 番で、右へ順に並び、最後のページが焚き火の左どなり ──
		// 1・2F 共通の街と 1F の家具は、それぞれ初めて必要になった時だけ組む。
		// 起動時は最初の描画まで待てるので、閉じた扉も到着階の光源で準備する。
		// 移動中は現在描いている扉を除き、未完成のパイプラインが使われないようにする。
		let cityPrepared = false;
		let loungePrepared = false;
		async function compileLower(n) {
			if (n === 1 ? loungePrepared : cityPrepared) return;
			let last = -Infinity;
			const step = async () => {
				if (!mobile || performance.now() - last >= 17) {
					await yieldFrame();
					last = performance.now();
				}
				alive();
			};
			if (!booting) await step();
			if (n === 1 && !balcony) {
				ensureBalcony();
				await step();
			}
			if (lowerStage < lowerStages.length) await prepareLower(step);
			if (n === 1 && !loungeBuilt) {
				await step();
				ensureLounge();
			}
			try {
				const pending = createCompileQueue();
				const compile = select => withArrivalView(camera, n, () => {
					const wasVisible = loungeRoot.visible;
					const hidden = scene.children.filter(obj => obj.visible && !obj.isLight && obj !== loungeRoot &&
						(cityPrepared || (!booting && obj === camera) || obj === study?.group));
					for (const obj of hidden) obj.visible = false;
					loungeRoot.visible = n === 1;
					try {
						return compileView(scene, camera, () => post.compileScene(), select);
					} finally {
						loungeRoot.visible = wasVisible;
						for (const obj of hidden) obj.visible = true;
					}
				});
				// モバイルと書斎への移動中は街の準備を小さく区切る。
				await compileInBatches(compile, pending, step, n === 2 && !booting ? 3 : mobile ? 5 : undefined);
				await pending.finish();
				cityPrepared = true;
				if (n === 1) loungePrepared = true;
			} catch (err) {
				if (err === ABORT) throw err;
				console.warn('Failed to compile the scene', err);
			}
		}
		let study = null;
		const sceneCompiled = bootFloor === 3 ? null : compileLower(bootFloor).catch(err => {
			if (err !== ABORT) console.warn('Failed to prepare the lower floors', err);
		});
		// 確かめ用の「試しに乗る」：本物の階は変えずに、扉だけを動かす別の段取り（調べる板の「扉：…」）
		let trial = null;
		/** 画質で扉の層の数が変わったら、止まっている間に段取りを作り直す */
		function syncElevatorLayers() {
			if (trial || elevator.blocksInput || elevator.state.layers.length === doors.layers) return;
			elevator = elevatorAt(elevator.state.floor);
		}
		/**
		 * 書斎の部品を 1 つずつコンパイルする（buildStudy の step）。組んだ部品が見える状態でコンパイルし（隠れた物はコンパイルされない）、
		 * 前のコマの視野の外でも組むよう、その間だけ視野での間引きを外す。経過時間を見ながら 1 コマ譲る（読み込みの間も扉を止めない）
		 * 書斎のほかの物（景色・扉など。光は除く）はその間だけ隠す。compileAsync は見えている物を全部集めるので、移動の始めに
		 * 見え始めた扉などがここで先に組まれると、出来上がる前の設定（パイプライン）がふだんのコマと共有され、扉を描くコマが
		 * setPipeline の TypeError で落ちる。光は隠さない（光の組み合わせが変わると、組んだ素材がふだんのコマで使えなくなる）
		 */
		/** 確かめ用：部品ごとのコンパイルの時間（同期の部分と、待ちを含めた全体。ms） */
		const studyTimings = [];
		/** 2F から開くときに数えた段（それ以外は -1） */
		let bootStudySteps = bootFloor === 2 ? 0 : -1;
		let lastStudyStep = -Infinity;
		async function studyStep(part, pending) {
			alive();
			const t0 = performance.now();
			const culled = [];
			part.traverse(obj => {
				if (obj.frustumCulled) {
					obj.frustumCulled = false;
					culled.push(obj);
				}
			});
			const g = part.parent;
			const was = g.visible;
			g.visible = true;
			// 以前の部品は処理済み。部屋全体を何度も列挙せず、今回加わったグループだけ渡す。
			const others = scene.children.filter(obj => obj !== g && !obj.isLight && obj.visible);
			for (const sibling of g.children) {
				if (sibling !== part && sibling.visible) others.push(sibling);
			}
			for (const obj of others) obj.visible = false;
			let job;
			try {
				job = post.compileScene();
			} finally {
				for (const obj of others) obj.visible = true;
				g.visible = was;
				for (const obj of culled) obj.frustumCulled = true;
			}
			const sync = performance.now() - t0;
			// 送信済みの GPU の作業中に次の家具を組む。最後に全グループの完了を待つ。
			const timing = { part: part.name, sync: Math.round(sync), total: 0 };
			studyTimings.push(timing);
			pending.add(job.then(() => { timing.total = Math.round(performance.now() - t0); }));
			// 軽い部品は続けて組み、机や壁の素材が重なるときは扉を描く時間を挟む。
			if (performance.now() - lastStudyStep >= STUDY_SLICE_MS) {
				await yieldFrame();
				lastStudyStep = performance.now();
			}
			alive();
			// 2F から開くときは、書斎の部品ごとに起動画面の進みを伸ばす
			if (bootStudySteps >= 0) bootProgress.set('scene', 0.5 + 0.5 * Math.min(1, ++bootStudySteps / STUDY_BOOT_STEPS));
		}
		/** 階を読み込む（取り置き。フロアの設計 5.4）。1F はいつもある。2F は書斎を組む（1 度だけ）。
		 * モックはここで輪の両どなりの写しも先に読んでいた。本物の板は Vue が描くので、読むものはない */
		const floorLoader = createFloorLoader({
			async build(n) {
				if (n === 3) return roof.prepare();
				if (n === 1) return compileLower(n);
				if (!study) {
					// 書斎の素材を組み始める前に、下の階で共有する光源をすべて揃える。
					const [{ buildStudy }] = await Promise.all([loadStudy(), prepareLower(async () => {
						await yieldFrame();
						alive();
					})]);
					alive();
					const group = new THREE.Group();
					const pending = createCompileQueue();
					pending.add(booting ? sceneCompiled : compileLower(n));
					try {
						const step = part => studyStep(part, pending);
						const room = await buildStudy(scene, quality, { group, step, lights: [sky.shadowLight, sky.hemiLight], visibility: studyView });
						await pending.finish();
						alive();
						study = room;
					} catch (err) {
						// 並行して作った街や戻ってきたカメラには触れず、途中の書斎だけを外す。
						group.removeFromParent();
						throw err;
					}
					parts.push(study);
				}
			},
		});
		// 調べる板：「読み込みを 5 秒遅らせる」（押すたびに 5 秒足す。次の移動の 1 回だけ）・「読み込みを失敗させる」（次の 1 回だけ）
		let debugDelayMs = 0;
		let debugFailNext = false;
		let tripSeq = 0;
		const elevatorBusy = () => elevator.blocksInput || !!trial?.blocksInput;
		const skipElevator = () => (trial ?? elevator).skip();
		elevatorKeys = { busy: elevatorBusy, skip: skipElevator };
		/**
		 * 扉が閉まり始めた：開いている板・カード・投稿欄を閉じ、景色に貼り付いたものを扉の奥に隠す（Vue。rideStarted）。
		 * 景色の側では、広げていたカプセルを閉じる
		 */
		function hideForRide(to) {
			collapseCapsules();
			events.emit('rideStarted', { to, boot: false });
		}
		/** 扉が開き切った：隠していたものを戻し、扉が閉まる前の所へ焦点を戻す（Vue。rideEnded。フロアの設計 5.9） */
		function showAfterRide() {
			events.emit('rideEnded', {});
		}
		/** 扉が閉まり始めた：隠して、行き先を読み込む */
		function beginTrip(to) {
			const trip = ++tripSeq;
			hideForRide(to);
			const delay = debugDelayMs;
			const fail = debugFailNext;
			debugDelayMs = 0;
			debugFailNext = false;
			const job = fail ? sleep(700).then(() => { throw new Error('Forced failure for testing'); }) : floorLoader.load(to);
			Promise.all([job, sleep(delay)]).then(
				() => { if (!disposed && trip === tripSeq) elevator.loaded(); },
				err => {
					if (disposed || trip !== tripSeq) return;
					console.warn('Failed to load the floor', err);
					elevator.failed();
				},
			);
		}
		/** 扉が開き切った：隠していたものを戻す。読み込めずに戻ったときの知らせは、Vue が floorFailed で覚えておいて出す */
		function endTrip() {
			governor.hold(350);
			// 試しの扉がまだ閉じていれば、隠したままにする（確かめ用の重なり）
			if (!trial?.blocksInput) showAfterRide();
		}
		function onElevatorEvent(e) {
			if (e.type === 'start') beginTrip(e.to);
			else if (e.type === 'arrived') applyFloor(e.floor);
			else if (e.type === 'failed') events.emit('floorFailed', { floor: e.to, from: e.from });
			else if (e.type === 'roleLost') events.emit('roleLost', {});
			else if (e.type === 'opened') {
				endTrip();
				syncElevatorLayers();
			}
		}
		// 起動画面の順番に合わせて扉を開ける。動きを減らす設定では開けずに、地が濃くなりきった所で扉を外す
		bootScreen.on('openDoors', () => elevator.open());
		bootScreen.on('veiled', () => {
			if (reduceMotion && elevator.blocksInput && !trial) elevator = elevatorAt(elevator.state.floor);
		});
		bootScreen.on('done', () => {
			booting = false;
			// 扉がまだ開いている途中なら、開き終わるまで景色に貼り付いたものを扉の奥に隠し、押すか Esc で飛ばす（ふだんの着いたときと同じ）
			if (elevator.blocksInput) events.emit('rideStarted', { to: elevator.state.floor, boot: true });
		});
		/** その階のページの輪（保存した並び。なければ既定） */
		const ringFor = n => normalizeRing(n === 2 ? ringPrefs.pagesUpper : ringPrefs.pages, { legacyFavorites: n === 2 ? null : ringPrefs.favorites, floor: n });
		let ring = ringFor(1);
		// モックはここで焚き火の両どなりの写しとガラスの層を先に読み、読めた分だけ起動画面の進みを伸ばしていた。
		// 本物の板は Vue が描くので先に読むものはなく、写しの段はここで満たす（モックの「読むものがないとき」と同じ）
		bootProgress.set('snaps', 1);
		const bootSnaps = Promise.resolve();
		// 動きを減らす設定では、景色を回さずにページをその場で切り替え、うすい幕でふわっと溶かす（仕様 7.9・7.11）
		const pager = new Pager({ pageCount: ring.length, wrap: true, yawStep: ringYawStep(ring.length), initialPage: FIRE_PAGE, instant: reduceMotion });
		const entryOf = uid => ring.find(e => e.uid === uid) ?? null;
		const pagerYawOf = i => pager.yawOf(i);
		const currentUid = () => ring[pager.contentPage]?.uid ?? ringAnchor(floor);
		const dissolvePage = () => events.emit('pageDissolve', {});
		// ページの中身の入れ物は uid ごとに 1 度だけ作って覚えておく（隠して戻したときに、中身を組み直さない）
		const pageCache = new Map();
		// 臨時のページは、開くたびに uid が変わるので、種類（写しのないアプリはアプリの名前）で覚える（開き直しても組み直さない）
		const pageKey = e => (e.temp ? `temp:${e.kind}:${e.app ?? ''}` : e.uid);
		/** 本物の画面を入れた板を、glass-pages.js の写しの板と同じに扱うための口（組むのは Vue なので、景色の側の仕事はない） */
		const realPage = el => ({ el, setLayout() {}, setNear() {}, setSettled() {}, get ready() { return true; }, get waiting() { return false; } });
		function pageFor(entry) {
			let page = pageCache.get(pageKey(entry));
			if (page) return page;
			const { kind } = entry;
			const host = () => {
				const el = document.createElement('div');
				el.className = 'v-page-host';
				el.dataset.vPage = kind;
				return el;
			};
			if (kind === 'fire' || kind === 'study') page = { content: null }; // 先頭の固定のページは何も重ねず景色を見せる
			else if (kind === 'app') page = { content: host() }; // 臨時のページ（モックは名前だけの板。本物は Vue が道筋の画面を描く）
			else if (kind === 'timeline') page = { content: host(), keepContent: true };
			else if (kind === 'favorites' || SNAP_KINDS.has(kind)) {
				const el = host();
				page = { content: el, snap: realPage(el) };
			} else page = { content: null };
			pageCache.set(pageKey(entry), page);
			return page;
		}
		// 板を初めて近づいたときに描き始める知らせ（page-near.ts）。近づいたら一度だけ、止まっている間は両どなりを前もって
		const nearGate = createPageNearGate();
		const glassPages = createGlassPages({
			container: css3d,
			camera,
			glassBlur: true,
			clear: () => pageRoom,
			onNear: uid => { if (nearGate.near(uid)) events.emit('pageNear', { uid, near: true }); },
			// 臨時のページの × の名前。本物の画面は言語ファイルの字を start の labels で渡す（省くと日本語）
			...(o.labels?.closePage ? { closeLabel: o.labels.closePage } : {}),
			...(o.labels?.maximizePage ? { maximizeLabel: o.labels.maximizePage } : {}),
			...(o.labels?.restorePage ? { restoreLabel: o.labels.restorePage } : {}),
			...(o.labels?.pageControls ? { controlsLabel: o.labels.pageControls } : {}),
			// 臨時のページの板を大きくした・戻した（板の外のカプセルでも）。上のナビの段のカプセルの絵を合わせるのは Vue
			onMaxChange: (uid, maxed) => events.emit('tempMaxChanged', { uid, maxed }),
		});
		cleanups.push(() => css3d.querySelector(':scope > .glass-pages')?.remove());
		let shownPage = -1;
		let shownTarget = -1;
		/**
		 * 輪を変える：板と点を組み直す（保存は Vue）。uid の並びが変わったときだけ、ページ送りを新しい輪へ移す（keepUid のページ、なければ焚き火）
		 * @param {object[]} next
		 * @param {{ keepUid?: string }} [opts]
		 */
		function applyRing(next, { keepUid } = {}) {
			const before = ring.map(e => e.uid).join(',');
			const keep = keepUid ?? currentUid();
			setRingLive(next);
			if (ring.map(e => e.uid).join(',') !== before) {
				pager.setRing(ring.length, ringYawStep(ring.length), Math.max(0, ring.findIndex(e => e.uid === keep)));
			}
			events.emit('ringChanged', { floor, ring: copyRing(ring), index: pager.contentPage });
		}
		// 板の大きさの決め方は、写しのないアプリの臨時のページも、ほかのページと同じ板
		const panelList = () => ring.map(e => ({ uid: e.uid, name: (o.labels?.pageName ?? pageName)(e), layoutPage: e.kind === 'app' ? 'home' : e.kind, ...pageFor(e), ...(e.temp ? { onClose: () => closeTempPage(e.uid) } : {}) }));
		/** 輪を差し替え、板を組み直す（ページ送りはしない。臨時のページの出し入れは、ページ送りの側で間隔を動かす） */
		function setRingLive(next) {
			ring = next;
			glassPages.setRing(panelList());
			nearGate.retain(ring.map(e => e.uid));
			shownPage = -1;
			shownTarget = -1;
		}
		const emitRing = () => events.emit('ringChanged', { floor, ring: copyRing(ring), index: pager.contentPage });
		// ── 臨時のページ（設計 4.9）：輪にないアプリを開くと、今のページのすぐ右に足して回る。× か Esc で閉じると、元のページへ回って消える ──
		let tempSeq = 0;
		const closingTemps = new Set();
		/** 臨時のページを開く（同じアプリがあればそこへ回るだけ）。4 枚目なら、いちばん古いものを同じ動きで閉じる */
		function openTempPage({ kind, app = null, name = null }, after = currentUid()) {
			const res = openTemp(ring, { kind, app, name, after, seq: ++tempSeq });
			const k = res.ring.findIndex(e => e.uid === res.uid);
			if (res.ring.length === ring.length) {
				// 閉じている途中の同じアプリは、消えきるまで開き直さない
				if (closingTemps.has(res.uid)) return null;
				pager.goTo(k);
				return res.uid;
			}
			const ms = reduceMotion ? 0 : TEMP_GROW_MS;
			setRingLive(res.ring);
			pager.insertPage(k, { animateMs: ms });
			glassPages.appear(res.uid, ms);
			// 動きを減らす設定では、間隔を動かさず、うすい幕でふわっと切り替える
			if (reduceMotion) dissolvePage();
			pager.goTo(k);
			emitRing();
			// 押し出した古いページへは回らない（いま開いたページを見せたまま。最後の読み手の I2）
			if (res.closed) closeTempPage(res.closed, { follow: false });
			return res.uid;
		}
		/**
		 * 臨時のページを閉じる：見ていれば元のページへ回り（元がなければ焚き火）、板が縮んで薄れ、そのあと間隔が戻ってから輪から抜く。
		 * follow: false なら回らない（4 枚目を開いて押し出すとき。回る先は開いたページ）
		 */
		function closeTempPage(uid, { follow = true } = {}) {
			const e = entryOf(uid);
			if (!e?.temp || closingTemps.has(uid)) return;
			closingTemps.add(uid);
			const k = ring.indexOf(e);
			if (follow && (pager.targetPage === k || pager.contentPage === k)) {
				const back = ring.findIndex(x => x.uid === e.from && !closingTemps.has(x.uid));
				pager.goTo(back >= 0 ? back : FIRE_PAGE);
			}
			if (reduceMotion) dissolvePage();
			glassPages.vanish(uid, reduceMotion ? 0 : TEMP_FADE_MS, () => {
				const at = ring.findIndex(x => x.uid === uid);
				if (at < 0) return closingTemps.delete(uid);
				pager.removePage(at, {
					animateMs: reduceMotion ? 0 : TEMP_GROW_MS,
					onDone: () => {
						closingTemps.delete(uid);
						setRingLive(closeTemp(ring, uid));
						emitRing();
					},
				});
			});
		}
		glassPages.setRing(panelList());
		// 階を移る間（起動の扉・試しの扉も）は、なぞってもページを回さない。片付けのあとは何もしない
		const swipePager = {
			get pageCount() { return pager.pageCount; },
			get targetPage() { return pager.targetPage; },
			dragStart: x => { if (!disposed) pager.dragStart(x); },
			dragMove: x => { if (!disposed) pager.dragMove(x); },
			dragEnd: v => { if (!disposed) pager.dragEnd(v); },
			step: d => { if (!disposed) pager.step(d); },
		};
		const swipe = attachSwipeTracked({ pager: swipePager, onPage: () => { if (!disposed) events.emit('pageSwiped', {}); }, blocked: () => disposed || booting || elevatorBusy() || viewMs != null });
		cleanups.push(swipe.detach);
		// ページを移ったときに閉じるもの（カード・一覧・メニューなど）は Vue が pageLeave で閉じる。景色の側は広げたカプセルを閉じる
		const leaveWatch = createLeaveWatch(FIRE_PAGE);
		let settledUid = null;
		/**
		 * 階を切り替える（扉が閉じている間に着いたとき。動きを減らす設定では幕の真ん中）。フロアの設計 5.3・5.6・5.7・5.8。
		 * 1F の家具・火・人・マスコット・ハタキュ・投稿のカプセルは 2F で隠し、カメラ・ガラスのページの高さ・天気の粒・日の影の箱を書斎へ。
		 * 輪はその階の並びに作り直して先頭（焚き火・書斎）へ。人の集まりもその階のものに。札・一覧・保存する階・読み上げは Vue（floorArrived）。
		 * quiet：読み上げない（開いたとき）
		 */
		function applyFloor(n, { quiet = false, failedBootFloor = undefined } = {}) {
			floor = n === 3 && roof.ready ? 3 : n === 2 && study ? 2 : 1;
			const up = floor === 2;
			// 読み込みに失敗して 1F へ退避した時にも、下の階の部品を揃える。
			if (floor !== 3) {
				while (lowerStage < lowerStages.length) nextLowerStage();
			}
			if (floor === 1) ensureLounge();
			leaveView();
			if (floor === 3) {
				roof.enter();
				roof.active.scene.add(camera);
				// 建設・到着の間に変更された設定も、扉が開く前に渡す。
				roof.active.setQuality(qualityState.q, qualityState.tier);
			} else if (roof.ready) {
				scene.add(camera);
				// 連続した階移動用の取り置き。音、在室情報、時刻同期はここで切る。
				// 描画失敗時は壊れた景色を再利用しない。低メモリ端末は保持時間も短くする。
				const compact = quality.pixelRatio < 0.7 || navigator.deviceMemory <= 4 || mobile;
				const keep = compact ? 20_000 : 60_000;
				roof.park(quiet || roofQualityChanged || document.hidden ? 0 : keep);
				floorLoader.forget(3);
				roofRoom.syncMembers([]);
			}
			soundEngine.setGarden(null);
			arrivals.clear();
			loungeRoot.visible = floor === 1;
			study?.setVisible(up);
			rig.setFloor(floor);
			glassPages.setBaseY(up ? STUDY_PAGE_Y : 1.45);
			weatherFx?.setFloor(floor);
			if (up) sky.setShadowCenter(0, 4.6, 0.8);
			else sky.setShadowCenter(0, 1.3, 1.6);
			shadowSchedule.markDirty();
			collapseCapsules();
			// 輪：保存した並び（臨時のページは持ち越さない）
			setRingLive(ringFor(floor));
			pager.setRing(ring.length, ringYawStep(ring.length), FIRE_PAGE);
			// 人：2F に着いたら書斎の集まりに入る（もう座っている人は、座ったまま）。1F に戻ったら抜ける
			if (up) {
				studyFresh = true;
				if (peopleOf[2].length) syncPeople(2);
			} else {
				leaveStudy();
				if (floor === 1 && peopleOf[1].length) syncPeople(1);
			}
			emitRing();
			events.emit('floorArrived', { floor, quiet, failedBootFloor });
		}
		function fallbackFromRoof() {
			tripSeq++;
			elevator = elevatorAt(1);
			bootScreen.setFloor(1);
			applyFloor(1, { quiet: true });
			events.emit('floorFailed', { floor: 3, from: 1 });
			endTrip();
		}
		// ── 火から立ちのぼる投稿のカプセル（モック ui/capsules-ui.js の軌道。要素は Vue が描く） ──
		let openCapId = null;
		// 流れの速さ（1 でふつう、0 で止まる）。どれかを広げて読んでいる間は、ほかのカプセルもそろってなめらかに止まる
		// （1 つだけ止めると、後ろのカプセルが追いついて重なったまま昇ってしまうため）
		let flow = 1;
		const capV = new THREE.Vector3();
		const camPos = new THREE.Vector3();
		let capsPaused = false;
		let lastDay = -1;
		// 種は黄金比で回す。続けて出たカプセルが左右に振り分けられ、同じところに重ならない
		let born = 0;
		const nextSeed = () => (0.13 + 0.618034 * born++) % 1;
		const capsuleViews = () => caps.map(c => ({ id: c.id, text: c.text, mine: c.own, arrival: c.arrival }));
		const emitCapsules = () => events.emit('capsulesChanged', { capsules: capsuleViews(), openId: openCapId });
		const capEl = c => {
			if (c.el?.isConnected) return c.el;
			c.el = capsuleLayer.querySelector(`[data-capsule-id="${CSS.escape(c.id)}"]`);
			return c.el;
		};
		function spawnCapsule(note, { own = false } = {}) {
			const seed = nextSeed();
			const arrival = roof.active ? arrivals.take(note.id) : undefined;
			if (viewMs == null) roof.active?.arrival(seed, arrival);
			caps.push({ id: note.id, text: note.text, own, el: null, age: 0, seed, arrival, leave: 1, leaving: capsPaused, hidden: false, zoom: 0, size: null, pin: null });
			emitCapsules();
		}
		/** 広げているカプセルを閉じる（ほかを開いた・ページを移った・止めた）。Vue は capsulesChanged の openId: null で閉じる */
		function collapseCapsules() {
			if (openCapId == null) return;
			openCapId = null;
			emitCapsules();
		}
		/** タイムラインのページでは止める。出ているカプセルは 1.2 秒でそっと消す */
		function setCapsulesPaused(on) {
			if (on === capsPaused) return;
			capsPaused = on;
			if (!on) return;
			collapseCapsules();
			for (const c of caps) c.leaving = true;
		}
		/** タイムラインを切り替えたとき：出ているカプセルを 1.2 秒でそっと消す（止めはしない） */
		function releaseCapsules() {
			if (roof.active) {
				caps.length = 0;
				openCapId = null;
				emitCapsules();
				return;
			}
			collapseCapsules();
			for (const c of caps) c.leaving = true;
		}
		function updateCapsules(dtMs, capsuleDay) {
			if (Math.abs(capsuleDay - lastDay) > 0.004) {
				lastDay = capsuleDay;
				capsuleLayer.style.setProperty('--day', capsuleDay.toFixed(3));
			}
			camera.getWorldPosition(camPos);
			flow = reduceMotion ? (openCapId != null ? 0 : 1) : easeZoom(flow, openCapId != null ? 0 : 1, dtMs, 160);
			const view = { w: innerWidth, h: innerHeight };
			let removed = false;
			for (let i = caps.length - 1; i >= 0; i--) {
				const c = caps[i];
				const opened = c.id === openCapId;
				c.zoom = reduceMotion ? (opened ? 1 : 0) : easeZoom(c.zoom, opened ? 1 : 0, dtMs);
				// 広げたものも含め、みな同じ速さで進む（間合いが変わらない）
				c.age += dtMs * flow;
				const held = opened || c.zoom > 0;
				if (c.leaving && !held) c.leave = Math.max(0, c.leave - dtMs / LEAVE_MS);
				const p = capsulePose(c.age, c.seed, { sway: reduceMotion ? 0 : 1 });
				const el = capEl(c);
				if (p.done || c.leave <= 0) {
					if (openCapId === c.id) openCapId = null;
					if (el) el.style.opacity = '0';
					caps.splice(i, 1);
					removed = true;
					continue;
				}
				if (!el) continue;
				if (roof.active) {
					const t = c.age / CAPSULE_LIFE_MS;
					const sway = reduceMotion ? 0 : Math.sin(c.age * 0.001 + c.seed * 6.28) * 0.13;
					capV.set(((c.seed - 0.5) * 0.8 + sway * t) * (innerWidth <= 520 ? 0.25 : 1), 0.15 + t * 3.55, -1.85 - t * 1.1);
				} else capV.set(p.x, p.y, p.z);
				const dist = capV.distanceTo(camPos);
				capV.project(camera);
				const visible = capV.z < 1 && Math.abs(capV.x) < 1.25 && Math.abs(capV.y) < 1.25;
				if (visible === c.hidden) {
					c.hidden = !visible;
					el.style.visibility = visible ? '' : 'hidden';
				}
				if (!visible) continue;
				let sx = ((capV.x + 1) / 2) * innerWidth;
				let sy = ((1 - capV.y) / 2) * innerHeight;
				// 炎から生まれるときは少し小さく、遠ざかるほど小さく（読める大きさを保つため、遠近より控えめに縮める）。広げると等倍へ
				const s0 = Math.min(1.05, Math.max(0.45, (NEAR / dist) ** 0.6)) * (0.72 + 0.28 * Math.min(1, c.age / 900));
				const s = s0 + (1 - s0) * c.zoom;
				if (c.zoom === 0) c.pin = null;
				let opacity = p.opacity * c.leave;
				if (c.zoom > 0) {
					// 広げている間は、カメラがゆれても画面の同じ所にとどめ（読む・押す的が動かないように）、画面の内に収める
					c.pin ??= { x: sx, y: sy };
					sx += (c.pin.x - sx) * c.zoom;
					sy += (c.pin.y - sy) * c.zoom;
					if (c.size) {
						const k = keepInView({ x: sx, y: sy, w: c.size.w, h: c.size.h }, view);
						sx += k.dx * c.zoom;
						sy += k.dy * c.zoom;
					}
					opacity += (1 - opacity) * c.zoom;
				}
				el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${s.toFixed(3)})`;
				el.style.opacity = opacity.toFixed(3);
				el.style.zIndex = c.zoom > 0 ? '5000' : String(Math.round(1000 - dist * 10));
			}
			if (removed) emitCapsules();
		}
		// カプセルの本体を押したら（なぞってページを送った指は除く）、Vue にカードを開いてもらう（モック capsules-ui.js の main の click と openCard）。
		// 本体は [data-capsule-main]（なければカプセル全体）。広げた中のリアクションなどのボタンは見ない
		const capMainOf = target => {
			const cap = target instanceof Element ? target.closest('[data-capsule-id]') : null;
			if (!cap || !capsuleLayer.contains(cap)) return null;
			const main = cap.querySelector('[data-capsule-main]');
			if (main && !main.contains(target)) return null;
			return cap.getAttribute('data-capsule-id');
		};
		let capDown = null;
		listen(capsuleLayer, 'pointerdown', e => {
			const id = capMainOf(e.target);
			capDown = id ? { id, x: e.clientX, y: e.clientY, t: performance.now() } : null;
		});
		listen(capsuleLayer, 'click', e => {
			const id = capMainOf(e.target);
			const down = capDown;
			capDown = null;
			if (!id) return;
			const wasTap = !down || down.id !== id || isTap(down, { x: e.clientX, y: e.clientY, t: performance.now() });
			if (!wasTap || booting) return;
			// カードで開くので、広げていたら閉じる（モックの shut）
			if (openCapId === id) collapseCapsules();
			events.emit('capsuleTap', { noteId: id });
		});
		// 挨拶の投稿で起こす空の出来事は、続いても 45 秒に 1 回まで（出来事が多すぎて落ち着かない、を避ける）
		const greetGate = new Throttle(45000);
		let capsuleClock = 0;
		// 火から湧くタイムラインの間合い（選んだものは prefs.capsuleTimeline。切り替えは setCapsuleTimeline）
		if (capsuleTimelineId == null) capsuleQueue.minIntervalMs = (CAPSULE_PACE[prefs.capsuleTimeline] ?? CAPSULE_PACE.local).riseMs;

		// 押せるもの：とまっているカモメ・マスコット・ハタキュ・人・火。なぞる操作と区別するため、短く押して離したときだけ
		const raycaster = new THREE.Raycaster();
		const ndc = new THREE.Vector2();
		let down = null;
		listen(canvas, 'pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
		listen(canvas, 'pointerup', e => {
			if (!down) return;
			const upAt = { x: e.clientX, y: e.clientY, t: performance.now() };
			const wasTap = isTap(down, upAt);
			const tapDown = down;
			down = null;
			if (!wasTap) return;
			const light = isLightTap({ downAt: tapDown.t, upAt: upAt.t, dx: upAt.x - tapDown.x, dy: upAt.y - tapDown.y });
			// 投稿欄・入力欄・カード・板を閉じるための押し（押した瞬間に決まる）は、景色の物を動かさない。sceneTap だけを流す
			if (tapGate.closes()) {
				events.emit('sceneTap', { light });
				return;
			}
			ndc.set((upAt.x / innerWidth) * 2 - 1, -(upAt.y / innerHeight) * 2 + 1);
			raycaster.setFromCamera(ndc, camera);
			// 2F の書斎では、1F の物（カモメのとまり木・マスコット・ハタキュ・人・火）は押せない（隠れていても当たるため）。書斎の人のアイコンだけ
			if (floor === 2) {
				const hit = study ? raycaster.intersectObjects(study.people.pickTargets, false)[0] : null;
				const person = hit ? study.people.personAt(hit.object.userData.seatIndex) : null;
				if (person) return events.emit('seatTap', { userId: person.id, floor: 2, x: upAt.x, y: upAt.y });
				events.emit('sceneTap', { light });
				return;
			}
			if (roof.active) {
				if (booting || elevatorBusy() || pager.dragging || pager.moving || viewMs != null) return;
				if (pager.targetPage === FIRE_PAGE && roof.active.tap(raycaster.ray)) {
					soundEngine.waterDrop(ndc.x);
					events.emit('fireTap', {});
				} else events.emit('sceneTap', { light });
				return;
			}
			if (!gulls || !presence) return;
			if (raycaster.intersectObjects(gulls.pickTargets, false).length) {
				gulls.scare();
				return;
			}
			// マスコットを押すと、手を振る
			if (raycaster.intersectObjects(mascotChair.pickTargets, false).length) {
				mascotChair.wave();
				return;
			}
			if (raycaster.intersectObjects(hatakyuSeat.pickTargets, false).length) {
				hatakyuSeat.wave();
				return;
			}
			const hitPerson = raycaster.intersectObjects(presence.pickTargets, false)[0];
			if (hitPerson) {
				const person = presence.personAt(hitPerson.object.userData.seatIndex);
				if (person) events.emit('seatTap', { userId: person.id, floor: 1, x: upAt.x, y: upAt.y });
				return;
			}
			if (raycaster.intersectObject(fire.pickTarget, false).length) {
				// 焚き火を押すたびに、火から湧く投稿のタイムラインを次へ（決めるのと選び板は Vue）。火がはぜて応える
				stoke.stoke();
				events.emit('fireTap', {});
				return;
			}
			// 景色の空いた所の押し：選び板が開いていれば閉じる。軽い押しなら、まわりを隠す（押した瞬間に何か開いていたら閉じるだけ。Vue）
			events.emit('sceneTap', { light });
		});
		const startShip = () => {
			if (!ship || ship.active) return;
			ship.start(rng() < 0.5);
			soundDirector.shipStart();
		};
		const startGulls = () => gulls?.arrive(1 + Math.floor(rng() * 3));

		// 確認用（調べる板）：時刻・天気・出来事
		const fmt = h => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
		debug.button('時計に戻す', () => time.setMode('clock'));
		for (const v of [1, 60, 600]) debug.button(`×${v}`, () => { clock.setSpeed(v); time.setMode('clock'); });
		const weatherNames = { auto: '天気:自動', clear: '晴れ', wind: '風', rainLight: '小雨', rainHeavy: '大雨', snow: '雪', sakura: '桜', leaves: '落ち葉' };
		for (const [k, label] of Object.entries(weatherNames)) debug.button(label, () => weather.setFixed(k === 'auto' ? null : k, { rampMs: PICK_RAMP_MS }));
		debug.button('船', startShip);
		debug.button('カモメ', startGulls);
		debug.button('流れ星', () => skyEvents?.shootingStar());
		// ガラスの読みやすさ（後ろの明るさに合わせて、板ごとに照り・薄い文字・暗い層・文字の影を調整する）
		const readabilityUI = createReadability({
			probe,
			isLow: () => !!roof.active || !post.enabled,
			// 後処理のない段では測らずに、景色の状態から推し量る
			estimate: () => estimateBackdrop({
				day: ctx.sky.capsuleDay ?? 0,
				overcast: ctx.sky.overcast ?? 0,
				snow: ctx.weather.kind === 'snow' && ctx.weather.intensity > 0.5,
				exposure: renderer.toneMappingExposure,
			}),
			debug,
		});
		// 確認用：5 秒のあいだ、1コマの時間と描画の CPU の時間を集めて出す
		debug.button('計測（5秒）', () => {
			frameLog.length = 0;
			cpuLog.length = 0;
			debug.setPerf('計測中…');
			setTimeout(() => {
				const f = frameStats(frameLog), c = frameStats(cpuLog);
				const cv = renderer.domElement;
				debug.setPerf(`1コマ 中央値 ${f.p50.toFixed(1)}ms / 95% ${f.p95.toFixed(1)}ms（${f.fps.toFixed(0)} fps）・CPU 中央値 ${c.p50.toFixed(1)}ms・解像度 ${cv.width}×${cv.height}`);
			}, 5000);
		});
		debug.button('はぜる', () => fire?.pop(1));
		debug.button('汽笛', () => soundDirector.horn(0));
		// 2F に入れるロール（画面の側の見え方だけ。本当に入れるかはサーバーで決まる。2F にいるときに「なし」にすると 1F へ下りる）
		debug.button('2F に入れるロール', () => setUpper(!upperRole));
		// 階を移る確かめ：操作盤を通さずに移る・次の移動の読み込みを遅らせる（押すたびに 5 秒）・失敗させる
		const goFloorNow = to => {
			if (trial) return { ok: false, reason: 'busy' };
			return elevator.request(to, { upperRole });
		};
		debug.button('3F へ', () => goFloorNow(3));
		debug.button('2F へ', () => goFloorNow(2));
		debug.button('1F へ', () => goFloorNow(1));
		debug.button('読み込みを 5 秒遅らせる', () => { debugDelayMs += 5000; });
		debug.button('読み込みを失敗させる', () => { debugFailNext = true; });
		// 扉の確かめ：閉める（上がって行き先の手前で待つ）・開ける（元の階へ戻って開く）・試しに乗る（同じ階のまま一巡り）
		const trialTo = () => (elevator.state.floor === 1 ? 2 : 1);
		const startTrial = () => {
			if (trial || elevator.blocksInput) return null;
			trial = elevatorAt(elevator.state.floor);
			trial.request(trialTo(), { force: true });
			return trial;
		};
		debug.button('扉：閉める', () => startTrial());
		debug.button('扉：開ける', () => trial?.failed());
		debug.button('扉：試しに乗る（同じ階）', () => startTrial()?.loaded());
		debug.button('薪をくべる', () => stoke.stoke());
		debug.button('空が白む', () => skyEvents?.dawnGlow());

		// マスコット：本物では設定画面で決めた立ち絵を使う（Vue が読んで setMascot で渡す）。起動の間に渡されたら、その場で出す
		function applyMascot(art, { instant = false } = {}) {
			if (!mascotChair) return;
			if (art == null) {
				mascotChair.show(false);
				return;
			}
			mascotChair.show(false, { instant: true });
			mascotChair.setArt([...art]);
			mascotChair.show(true, { instant });
		}

		// 確認用：木の季節の装い
		for (const [id, label] of [[undefined, '装い:日付'], ['christmas', 'クリスマス'], ['newYear', 'お正月'], ['valentine', 'バレンタイン'], ['tanabata', '七夕'], ['halloween', 'ハロウィン'], [null, '飾らない']]) debug.button(label, () => balcony?.olive.setDress(id));

		// 画質を変えたら、すべての部品に伝える
		function applyQuality(next) {
			roof.releaseIdle();
			if (roof.ready) roofQualityChanged = true;
			qualityState = next;
			Object.assign(quality, next.q);
			roof.active?.setQuality(next.q, next.tier);
			// 量は新しい画質の値から決める（推奨に戻って新しい鍵が消えたとき、前の値を引きずらない）
			syncPartQualities(partQ, next.q);
			// 日の光の影の細かさは作るときに 1 度だけ入れていたので、ここで替える（描き直しの印は applySunShadowSize が立て、下の markDirty でも描き直す）
			// 細かさが替わったら、影を受ける物の bindings も更新させる（しないと、壊れた古いテクスチャを指したままの物が毎コマ提出を無効にする。理由は world/sun-shadow.ts）
			if (applySunShadowSize(sky.shadowLight, quality.sunShadow)) refreshShadowReceivers(scene);
			for (const part of parts) part.setQuality?.(qualityOf.get(part) ?? quality);
			shadowSchedule.markDirty();
			// 後処理は裏で組んでコンパイルしてから入れ替える（それまでは今の画質で描き続ける）
			post.setQuality(quality);
			doors.setQuality(quality);
			syncElevatorLayers();
			glassPages.setGlassBlur(quality.glassBlur);
			fpsCap = quality.fpsCap;
			pixelRatioScale = quality.pixelRatio;
			governor.setTarget(1000 / (fpsCap || 60));
			governor.pinRes(pinnedRes(next));
			governor.hold();
			lowSpec.hold(); // 画質を変えた直後のコマは乱れるので、警告もしばらく数えない
			// 段階の解像度が変わったかもしれないので、解像度は必ず計算し直す
			applyGovernor(true);
			debug.setTier(tierText(next));
			events.emit('qualityChanged', { state: qualityState });
		}
		const chooseQuality = saved => {
			saveQuality(safeStorage, saved);
			applyQuality(qualityFor(saved, recommended, { reduceMotion }));
		};

		// メニューの選択を、開いたときに戻す
		if (prefs.time.mode !== 'clock') time.setMode(prefs.time.mode, prefs.time.hour, { instant: true });
		if (prefs.weather) weather.setFixed(prefs.weather);
		/** メニューの選択が変わった（モック menu.js の actions の、景色に届く分） */
		function applyPrefs(next) {
			const was = prefs;
			prefs = copyPrefs(next);
			if (next.time.mode !== was.time.mode || next.time.hour !== was.time.hour) time.setMode(next.time.mode, next.time.hour);
			if (next.weather !== was.weather) weather.setFixed(next.weather, { rampMs: PICK_RAMP_MS });
			if (next.hatakyu !== was.hatakyu) hatakyuSeat?.show(next.hatakyu).catch(() => {});
			if (next.olive !== was.olive) balcony?.olive.setMode(next.olive);
			if (next.sound !== was.sound) setSoundOn(next.sound);
			if (next.volume !== was.volume) soundEngine.setVolume(next.volume);
		}

		// 自動調整（Task 6）が動かす、解像度の割合（上限に対する。1 が上限いっぱい）
		let dynScale = 1;
		let resizePending = false;
		function requestResize() {
			resizePending = true;
		}
		function resize() {
			// 3D の画素の数は上限まで。段階・利用者の解像度と自動調整は、その上限に対する割合
			const nativeRatio = Math.min(devicePixelRatio, 2) * pixelRatioScale;
			const ratio = renderPixelRatio({ cssW: innerWidth, cssH: innerHeight, dpr: Math.min(devicePixelRatio, 2), budgetPx: scenePixelBudget(mobile, qualityState.auto), scale: pixelRatioScale * dynScale });
			if (!setBufferSize(innerWidth, innerHeight, ratio)) return;
			resizePending = false;
			// 粗く描いた分、後処理の広がりを縮める（画面の上での見た目を、上限を設ける前と同じに保つ）
			post.setPixelScale(ratio / nativeRatio);
			rig.setAspect(innerWidth / innerHeight);
			doors.setAspect(innerWidth / innerHeight);
			pager.setViewportWidth(innerWidth);
		}
		listen(window, 'resize', requestResize);
		applyGovernor(true);

		let last = performance.now();
		const pacer = new FramePacer();
		const rest = new RestPacer();
		for (const type of ['pointerdown', 'pointermove', 'wheel']) listen(window, type, () => rest.touch(performance.now()), { capture: true, passive: true });
		// 確認用の計測：直近のコマの間隔と、描画の呼び出しにかかった CPU の時間（ms、最大 600 件）
		const frameLog = [], cpuLog = [];
		const pushLog = (log, ms) => { log.push(ms); if (log.length > 600) log.splice(0, log.length - 600); };
		let frames = 0;
		let fpsWindow = last;

		let frozen = false;
		let lowSpecOpen = false; // 低スペックの警告が出ている間は景色を止める
		let lowSpecResume = null;
		let bootFrames = 0;
		function frame(now) {
			if (disposed || frozen || lowSpecOpen) return;
			const reading = mobile && !booting && !elevatorBusy() && !pager.moving && pager.targetPage !== FIRE_PAGE &&
				shownPage === pager.targetPage && !annPose && !annBurst && !dim;
			// 推奨の画質で屋上やラウンジを眺めている間。街の周回・扉・ページの移動・開いたカードの間は抑えない
			const still = mobile && qualityState.auto && !booting && !reading && !elevatorBusy() && !pager.moving && !pager.dragging &&
				viewMs == null && !annPose && !annBurst && openCapId == null;
			const cap = rest.cap(now, fpsCap, still);
			if (!pacer.shouldRender(now, reading ? backdropCap(fpsCap) : cap)) return;
			pushLog(frameLog, now - last);
			// 自動調整の段は、描く前に当てる（描いたあとに解像度を変えると、canvas が作り直されて 1 コマ空になる）
			// 起動・移動中のシェーダー生成時間で、到着後の解像度や影の更新頻度を下げない。
			const preparing = booting || elevator.blocksInput;
			const measured = preparing || reading ? null : rest.measured(now - last, fpsCap);
			if (measured != null && governor.frame(measured)) applyGovernor();
			// 低スペックの警告：自動の画質なら先にいちばん軽い設定（低・自動の解像度を下限）を試し（保存はしない）、
			// 低なら自動の解像度を下限へ下げ、それでも 5 fps 以下なら出す。覚えた端末で見直して速ければ、覚えを消す
			const ls = preparing ? null : lowSpec.frame({ dtMs: now - last, lowest: isLowest({ tier: qualityState.tier, pixelRatio: pixelRatioScale, dynScale }), auto: qualityState.auto, low: qualityState.tier === 'low' && !pinnedRes(qualityState) });
			if (ls === 'probe' || ls === 'floor') {
				if (ls === 'probe') applyQuality(qualityFor({ tier: 'low', auto: true }, 'low', { reduceMotion }));
				governor.toFloor();
				applyGovernor();
			} else if (ls === 'forget') forgetLowSpec(safeStorage);
			else if (ls === 'warn') {
				showLowSpec({ remember: true });
				return;
			}
			// 画面の向きやソフトキーボードで何度も resize が届く。実際に描く
			// フレームまで直前の絵を保ち、その時点の表示領域だけを反映する。
			if (resizePending) {
				resize();
				if (resizePending) {
					last = now;
					return;
				}
			}
			const dt = clampDelta(now - last);
			last = now;
			tick(dt);
			frames++;
			// 描けたコマが 2 つになったら、先に読む写しを待って（4 秒まで）、起動画面に組み終わったと渡す
			// （進みの線を満たし、行き先の数字を灯してから扉を開ける）
			if (bootFrames < 2 && ++bootFrames === 2) {
				bootProgress.set('frame', 1);
				bootSnaps.then(() => bootScreen.finish());
			}
			if (now - fpsWindow >= 500) {
				debug.setFps(frames * 1000 / (now - fpsWindow));
				frames = 0;
				fpsWindow = now;
			}
		}

		/**
		 * 自動調整の段を、解像度・後処理の細かさ・火の影の描き直しの回数に反映する。
		 * 解像度は変わったときだけ当て直す（後処理や影の段では canvas を作り直さない）。forceResize は画質を変えたときと開いたとき
		 */
		function applyGovernor(forceResize = false) {
			const st = governor.state;
			const resChanged = st.res !== dynScale;
			dynScale = st.res;
			if (resChanged || forceResize) requestResize();
			post.setDetail(st.post);
			shadowSchedule.setFireHz(st.fireHz);
			debug.setGovernor(`自動 解像度 ${st.res.toFixed(1)}・後処理 ${st.post}・影 ${st.fireHz}Hz`);
		}

		// 毎コマ Vue に渡す様子（同じ物を使い回す）
		const fireInfo = { tip: null, rim: null };
		const tipPt = { x: 0, y: 0 };
		const rimPt = { x: 0, y: 0, w: 0, h: 0 };
		const frameInfo = { dt: 0, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null };
		let lastPortrait = null;
		// 確認用のパネルに出す音の様子（1 秒ごとに書き直す）
		let soundLine = '';
		let soundLineIn = 0;
		/** 1コマ分すすめて描く。確認用に外からも呼べる（裏に回ったタブでは描画が止まるため）。 */
		function tick(dt) {
			// 板の位置は、このコマで DOM に書く前に読む（前のコマのレイアウトのまま読めるので、強制レイアウトにならない）
			if (viewMs == null) readabilityUI.update(dt);
			pager.update(dt);
			rig.setYaw(pager.yaw);
			rig.update(dt);
			if (mobile && !roof.active) camera.updateMatrixWorld();
			time.update(dt);
			weather.update(dt);
			if (!roof.active) {
				stoke.update(dt);
				if (shipSched.update(dt)) startShip();
				if (gullSched.update(dt)) startGulls();
			}
			ctx.weather = weather.state;
			ctx.sky = applyOvercast(time.state, ctx.weather);
			ctx.timeSec += dt / 1000;
			ctx.stoke = stoke.level;
			ctx.hour = time.shownHour;
			// 空が 30 秒かけて移っている間は、音は途中の時間帯を通らずに行き先（time.hour）へ移る
			for (const e of elevator.update(dt)) onElevatorEvent(e);
			if (trial) {
				// 試しの扉も、閉まり始めたら本物の移動と同じく景色に貼り付いたものを隠し、開き切ったら戻す
				const t = trial;
				for (const e of t.update(dt)) {
					if (e.type === 'start') hideForRide(e.to);
					else if (e.type === 'opened' && !t.blocksInput) {
						trial = null;
						if (!elevator.blocksInput) showAfterRide();
					}
				}
			}
			doors.apply(trial ? trial.state : withBootLamp(elevator.state), dt);
			// 起動画面の進みの線を、扉の階数計の外縁に合わせ続ける（画面の向きが変わっても）
			if (booting) bootScreen.setDial(doors.dialScreen);
			{
				// 移動の間は、自動調整と低スペックの警告を数えない（扉の動きと階の読み込みでコマが乱れるため。フロアの設計 5.4）
				if (elevator.blocksInput) {
					governor.hold(600);
					lowSpec.hold(600);
				}
				// ページを回している間も数えない（2026-12-09 利用者の指摘「Safari で左右に切り替えると後ろの景色がガビガビ」）。
				// 回す間は板の動きと中身の描き始めで数コマだけ重くなるが、それを数えると自動調整が 3D の解像度を下げ、
				// 止まったあとも戻るまでに何秒もかかっていた（WebGL2 になる Safari では下限近くまで下がる）。
				// 解像度を下げると canvas を作り直すので、回している途中に下げると 1 コマ空にもなる
				if (pager.moving) {
					governor.hold(600);
					lowSpec.hold(600);
				}
				const evs = elevator.state;
				// 「読み込んでいます…」の字（まぐさの下）と、動きを減らす設定の入れ替えの幕（真ん中で階が変わる）は Vue が描く
				frameInfo.ride.slowNote = evs.slowNote;
				frameInfo.ride.lintelY = Math.round(doors.lintelScreenY);
				frameInfo.ride.veil = evs.fade;
				frameInfo.ride.busy = elevatorBusy();
			}
			// 焚き火のページにいる度合い。ほかのページでは、入力バーを隠し、ピントをガラスの板に合わせる
			const onFire = Math.max(0, 1 - ringDistance(pager.position, FIRE_PAGE, ring.length) * 2.5);
			// 扉が閉まっていく間・閉じている間は、ピントを扉に（開き始めたら景色へ戻す）
			const doorPhase = (trial ?? elevator).state.phase;
			const doorFocus = doors.visible && (doorPhase === 'closing' || doorPhase === 'riding' || doorPhase === 'waiting' || doorPhase === 'arriving');
			// 2F の書斎では、ピントは手前の机のあたり（窓の外は少しぼける）
			post.focusOn(doorFocus ? doors.focusDistance : onFire < 0.5 ? glassPages.distance(rig.portrait) : floor === 2 ? 3.3 : 4.7);
			// ページを離れたら（なぞりはじめ・キー・点・つながり）、開いていたカードやポップアップを閉じる。景色と一緒に回って取り残されないように
			if (leaveWatch.update({ target: pager.targetPage, dragging: pager.dragging })) {
				collapseCapsules();
				events.emit('pageLeave', { uid: settledUid ?? currentUid() });
				settledUid = null;
			}
			// 今のページ（点）と行き先のページ（焚き火へ戻るカプセル）
			if (pager.contentPage !== shownPage || pager.targetPage !== shownTarget) {
				const contentMoved = pager.contentPage !== shownPage;
				shownPage = pager.contentPage;
				shownTarget = pager.targetPage;
				events.emit('pageChanged', { uid: ring[shownPage]?.uid ?? currentUid(), index: shownPage, targetUid: ring[shownTarget]?.uid ?? currentUid(), targetIndex: shownTarget });
				if (contentMoved && reduceMotion) dissolvePage();
			}
			// そのページで止まった（板の写しが動きを戻す所と同じ近さ。glass-pages.js の setSettled）
			{
				const target = ring[pager.targetPage];
				const settled = !pager.dragging && !!target && ringDistance(pager.position, pager.targetPage, ring.length) < 0.02;
				if (settled && settledUid !== target.uid) {
					settledUid = target.uid;
					events.emit('pageSettled', { uid: target.uid });
				}
			}
			if (viewMs != null && (pager.targetPage !== FIRE_PAGE || elevatorBusy())) leaveView();
			if (roof.active) {
				const garden = roof.active;
				if (!gardenGuard.run(() => {
					const frame = garden.update(dt, ctx, roofRoom.seats, viewMs);
					soundEngine.setGarden({ frame, camera, ctx });
					if (viewMs != null) viewMs += dt;
				})) fallbackFromRoof();
			}
			if (!roof.active) {
				for (const part of parts) {
					if (floor === 2 ? loungeParts.has(part) : part === study) continue;
					part.update(dt, ctx);
				}
				// 2F の書斎にいる間は、1F の明かり（火・灯りの紐）を消す（隠すと景色の明かりの数が変わるので、強さだけ 0 に）
				if (floor === 2) for (const l of loungeLights) l.intensity = 0;
				if (floor === 1) {
					mascotChair.update(dt, ctx);
					hatakyuSeat.update(dt, ctx);
				}
				// 陽炎は火の上（炎の先あたり）に置く
				hazeAt.set(FIRE_POS.x, 1.2 + 0.35 * ctx.stoke, FIRE_POS.z).project(camera);
				hazeEdge.set(FIRE_POS.x + 0.45, 1.2 + 0.35 * ctx.stoke, FIRE_POS.z).project(camera);
				hazeTop.set(FIRE_POS.x, 1.95 + 0.4 * ctx.stoke, FIRE_POS.z).project(camera);
				// 扉が出ている間は、火の上のゆらぎを止める（扉までゆがまないように）
				post.setHaze((hazeAt.x + 1) / 2, (hazeAt.y + 1) / 2, Math.abs(hazeEdge.x - hazeAt.x) / 2, Math.abs(hazeTop.y - hazeAt.y) / 2, hazeAt.z < 1 && !doors.visible && floor === 1);
			}
			soundEngine.apply(soundDirector.update(dt, {
				hour: time.shownHour, jumpTo: time.transitioning ? time.hour : null, month: ctx.month,
				weather: ctx.weather, stoke: ctx.stoke, ship: ship ?? stillShip,
				// 2F の書斎では火の音がなく、外の音は窓越し（フロアの設計 8）
				floor,
			}), booting || elevatorBusy() ? 0 : floor, ctx.stoke);
			if (floor !== 2) {
				// 焚き火の選び板は、見えている炎の先（火床から 0.8m ほど上。くべた直後は少し高く）の上に、輪は火床の縁（高さ 0.39m、半径 0.56m の少し外）に
				if (roof.active) {
					fireTip.set(0, 0.54, -1.85).project(camera);
					fireRim.set(0, 0, -1.85).project(camera);
					fireRimX.set(0.85, 0, -1.85).project(camera);
					fireRimZ.set(0, 0, -1.0).project(camera);
				} else {
					fireTip.set(FIRE_POS.x, 1.0 + 0.25 * ctx.stoke, FIRE_POS.z).project(camera);
					fireRim.set(FIRE_POS.x, 0.39, FIRE_POS.z).project(camera);
					fireRimX.set(FIRE_POS.x + 0.66, 0.39, FIRE_POS.z).project(camera);
					fireRimZ.set(FIRE_POS.x, 0.39, FIRE_POS.z + 0.66).project(camera);
				}
				const sx = v => ((v.x + 1) / 2) * innerWidth, sy = v => ((1 - v.y) / 2) * innerHeight;
				if (fireTip.z < 1) {
					tipPt.x = sx(fireTip);
					tipPt.y = sy(fireTip);
					fireInfo.tip = tipPt;
				} else fireInfo.tip = null;
				if (fireRim.z < 1) {
					rimPt.x = sx(fireRim);
					rimPt.y = sy(fireRim);
					rimPt.w = Math.abs(sx(fireRimX) - sx(fireRim)) * 2;
					rimPt.h = Math.abs(sy(fireRimZ) - sy(fireRim)) * 2;
					fireInfo.rim = rimPt;
				} else fireInfo.rim = null;
				frameInfo.fire = fireInfo;
			} else frameInfo.fire = null;
			if (!roof.active) post.update(dt, innerWidth / innerHeight, 1 - ctx.sky.capsuleDay * 0.8);
			if (debug.visible) {
				debug.state.clock = fmt(time.hour);
				if ((soundLineIn -= dt) <= 0) {
					soundLineIn = 1000;
					const st = soundEngine.status();
					const state = { running: '鳴らしている', suspended: '止めている', closed: '閉じた', none: 'まだ' }[st.state] ?? st.state;
					soundLine = `音 ${st.enabled ? '出す' : '消す'}・${state}・保存 ${(st.cachedBytes / 1e6).toFixed(2)} MB・鳴っている ${st.playing.join(' ') || 'なし'}`;
				}
				debug.setExtra(`${weather.state.kind} ${weather.state.intensity.toFixed(2)}　${soundLine}`);
			}
			// お知らせのダイアログの間は、景色をうっすら暗くする（見えなくはしない）
			renderer.toneMappingExposure = 1.05 * (1 - 0.28 * dim);
			// 今いる階で椅子が伸び縮みする間だけ、毎コマ影を描き直す。
			// 木の飾りは影を落とさず、葉の発光が変わっても影の形は変わらない。
			if (!roof.active) {
				if (floor === 2 ? study?.moving : presence.moving || mascotChair.moving || hatakyuSeat.moving) shadowSchedule.markDirty();
				const sunLight = sky.shadowLight;
				sunShadowDir.subVectors(sunLight.position, sunLight.target.position);
				// 見えない影は描かない（光の強さが 0 に近い日・月の影、低い画質で使わない火の影）。明るくなった・使い始めた最初のコマで描く
				shadowSchedule.setSunLit(sunLight.intensity > SUN_SHADOW_MIN_INTENSITY);
				shadowSchedule.setFireOn(floor === 1 && fire.shadowOn);
				const shadowNow = shadowSchedule.next(dt, sunShadowDir);
				if (shadowNow.fire && fire.shadowOn) fire.shadowLight.shadow.needsUpdate = true;
				if (shadowNow.sun) sunLight.shadow.needsUpdate = true;
				coastView?.update(camera);
				(floor === 2 ? studyView : loungeView)?.update(camera);
			}
			const cpuAt = performance.now();
			// 到着時は扉が開く前から景色を描き、描き始めのつかえを見せない。
			if (mobile && !booting && doors.visible && (doorPhase === 'riding' || doorPhase === 'waiting')) {
				if (roof.active) {
					if (!gardenGuard.run(() => doors.drawCabin(() => roof.active.render(dt, false)))) fallbackFromRoof();
				} else doors.drawCabin(drawLower);
			} else if (roof.active) {
				if (!gardenGuard.run(() => roof.active.render(dt, onFire > 0 && !doors.visible))) fallbackFromRoof();
				if (returning) leaveView(true);
			} else drawLower();
			pushLog(cpuLog, performance.now() - cpuAt);
			// UI を隠している間は、扉の明るさを GPU から読み戻さない。
			if (!roof.active) probeGuard.run(() => probe.update(dt, !booting && !elevatorBusy()));
			// お知らせの霧散する粒は、後処理と明るさの読み取りのあとに重ねる（明るさの地図には入れない）
			dissolveFx.update(dt);
			overlayGuard.run(() => dissolveFx.renderOverlay());
			// 板の並び（縦長・横長）が切り替わったら、Vue に板の中身の並びを替えてもらう（glass-pages.js と同じ決め方）
			const port = rig.portrait > 0.5;
			if (port !== lastPortrait) {
				lastPortrait = port;
				events.emit('layoutChanged', { portrait: port });
			}
			glassPages.update(dt, pager.position, { portrait: rig.portrait, day: ctx.sky.capsuleDay, hide: dim, yawOf: pagerYawOf, viewYaw: pager.yaw });
			{
				// 止まっている間に、両どなりの板の中身を前もって描いてもらう（page-near.ts）
				const resting = Math.abs(pager.position - Math.round(pager.position)) < 0.002;
				const panels = [];
				ring.forEach((e, i) => { if (pageFor(e).content) panels.push({ uid: e.uid, off: ringDistance(pager.position, i, ring.length) }); });
				const uid = nearGate.update(dt, { resting, panels });
				if (uid) events.emit('pageNear', { uid, near: true });
			}
			// タイムラインのページを開いている間は、カプセルを止めて景色を静かにする
			setCapsulesPaused(ring.some((e, i) => e.kind === 'timeline' && ringDistance(pager.position, i, ring.length) < 0.5));
			// 火の投稿を広げて読んでいる間は、次を出す時計も止める（再び流れたときに、昇る間合いが詰まらないように）
			capsuleClock += dt * flow;
			// 2F の書斎では投稿のカプセルを立てない
			if (!capsPaused && floor !== 2) {
				const n = capsuleIntake.next(capsuleClock, caps.length);
				if (n) {
					spawnCapsule(n, { own: !!n.own });
					if (n.own && !roof.active) fire.pop(0.8);
					// 挨拶（「おはよう」「おやすみ」）は Vue が本物の本文から見つけて渡す（logic/capsules.js の detectGreeting）
					const greeting = n.greeting ?? null;
					if (!roof.active && greeting && greetGate.remainingAt(capsuleClock) === 0) {
						const fired = greeting === 'morning' ? (skyEvents.dawnGlow(), true) : skyEvents.shootingStar();
						if (fired) greetGate.tryAt(capsuleClock);
					}
				}
			}
			updateCapsules(dt, ctx.sky.capsuleDay);
			updateAnnouncement(ctx.sky.capsuleDay ?? 0);
			frameInfo.dt = dt;
			frameInfo.floor = floor;
			frameInfo.onFire = onFire;
			frameInfo.dim = dim;
			frameInfo.day = ctx.sky.capsuleDay ?? 0;
			frameInfo.timeMoving = time.transitioning;
			events.emit('frame', frameInfo);
		}

		/** お知らせのダイアログの入れ物を、見ている向きの正面、火の向こうと同じ距離に置く（モック announcements.js の updateDialog の 3D の分） */
		function updateAnnouncement(day) {
			// 欠片に入れ替えたら、HTML の帯は次のコマで消す（粒が描かれるのは次のコマからなので、その間に何も見えないコマを作らない）
			if (annBurst === 1) {
				annBurst = 2;
				const done = annBurstDone;
				annBurstDone = null;
				done?.();
			}
			const pose = annPose;
			annObj.visible = !!pose && annBurst !== 2;
			if (annObj.visible) {
				camera.getWorldDirection(fwd);
				fwd.y = 0;
				fwd.normalize();
				dialogAt.copy(camera.position).addScaledVector(fwd, DIALOG_DIST);
				dialogAt.y = DIALOG_POS.y;
				const dist = camera.position.distanceTo(dialogAt);
				const pxPerM = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist);
				annPxPerM = pxPerM;
				// 画面に収める縮め方は、伸びきったときの高さで先に決める（伸びる間に縮み直さない）
				const sz = pose.size;
				const want = fitDialogWidth({ vw: innerWidth, vh: innerHeight, boxW: sz?.boxW ?? 1000, boxH: sz?.fullH ?? 0 });
				const scale = want / pxPerM / 1000;
				annObj.scale.setScalar(scale);
				let lift = 0;
				if (sz) {
					const curH = sz.fullH - sz.bodyH + pose.body * sz.bodyH;
					lift = ((sz.fullH - curH) / 2) * scale;
				}
				// 題の上の端を止める：本文が縮んだ分の半分だけ、板の中心をカメラの上の向きにずらす
				annUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
				const off = (1 - pose.arrive) * 1.4;
				annObj.position.set(dialogAt.x, dialogAt.y + off, dialogAt.z).addScaledVector(annUp, lift);
				annObj.quaternion.copy(camera.quaternion);
			}
			annDay = day;
			if (innerWidth !== annW || innerHeight !== annH) {
				annW = innerWidth;
				annH = innerHeight;
				annCss.setSize(annW, annH);
			}
			annCss.render(annScene, camera);
		}
		/**
		 * 散り始め：消える直前の帯を絵にして、同じ位置・同じ大きさで敷きつめた粒に入れ替える（モック announcements.js の burst）。
		 * 動きを減らす設定では粒を出さない（Vue が 0.3 秒で薄れさせる）
		 */
		function shatterBand(box, origin) {
			// 大きさを測れていなければ散らさない（モックの burst と同じ。Vue が薄れさせる）
		if (reduceMotion || !annPose?.size) return Promise.resolve();
			const dark = parseFloat(box.style.getPropertyValue('--rd-dark')) || 0;
			const sheenV = box.style.getPropertyValue('--rd-sheen');
			const sheen = sheenV === '' ? 1 : parseFloat(sheenV) || 0;
			const scale = annObj.scale.x;
			// 絵の細かさは、画面で見えている大きさに合わせる（細かすぎる絵は、縮んだときにちらつく）
			const res = Math.min(2, Math.max(0.5, scale * annPxPerM * Math.min(2, devicePixelRatio || 1)));
			const canvas2d = drawAnnounceTexture(box, { dark, sheen, scale: res });
			const pxW = box.offsetWidth, pxH = box.offsetHeight;
			const coarse = matchMedia('(pointer: coarse)').matches;
			dissolveFx.burst({
				canvas: canvas2d, pxW, pxH, scale,
				position: annObj.position.clone(),
				quaternion: annObj.quaternion.clone(),
				// ほどけ始める所（モックは、題の右端に収まったチェックの中心）
				origin: origin ?? { x: pxW / 2, y: pxH / 2 },
				// 粒の一辺（帯の px）。指で触る端末と低の段は粗く（粒の数はおよそ 3 分の 1）
				cell: coarse || !post.enabled ? 14 : 8,
				glow: GLOW_NIGHT.clone().lerp(GLOW_DAY, Math.min(1, Math.max(0, annDay))),
			});
			annBurst = 1;
			annBurstDone?.();
			return new Promise(resolve => { annBurstDone = resolve; });
		}

		function setRunning(on) {
			// 装置を失ったあとは、表に戻っても二度と回し始めない
			if (on && !disposed && !deviceLostFlag) {
				last = performance.now();
				renderer.setAnimationLoop(frame);
			} else {
				renderer.setAnimationLoop(null);
			}
		}
		/**
		 * 低スペックの警告を出す（Vue が lowSpec で窓を出す）。出ている間は景色と音を止め、選んだら（resumeAfterLowSpec）動かし直す。その回は二度と出さない。
		 * remember：この端末を覚えて、次からは読み込みの猶予のあとで見直す（調べる板のボタンでは覚えない）
		 */
		function showLowSpec({ remember }) {
			if (lowSpecOpen) return;
			lowSpecOpen = true;
			lowSpec.dismiss();
			if (remember) saveLowSpec(safeStorage);
			soundEngine.setHidden(true);
			lowSpecResume = () => {
				lowSpecOpen = false;
				lowSpecResume = null;
				last = performance.now();
				governor.hold();
				soundEngine.setHidden(document.hidden || deviceLostFlag);
			};
			events.emit('lowSpec', {});
		}
		debug.button('低スペックの警告', () => showLowSpec({ remember: false }));
		debug.button('低スペック：次の起動で見直す', () => saveLowSpec(safeStorage));
		debug.button('低スペック：覚えを消す', () => forgetLowSpec(safeStorage));

		listen(document, 'visibilitychange', () => {
			if (document.hidden) roof.releaseIdle();
			// 表に戻った直後のコマは乱れるので、自動調整と低スペックの警告はしばらく数えない
			if (!document.hidden) { governor.hold(); lowSpec.hold(); }
			runGate.visibilityChanged(document.hidden);
			// 裏に回ったら 1 秒で音を消して止め、表に戻ったらまた上げる。ただし低スペックの警告が出ている間・装置を失ったあとは、表に戻っても消したまま
			soundEngine.setHidden(document.hidden || lowSpecOpen || deviceLostFlag);
		});

		// 窓口の関数が触る所（ここから先は、組み終わる前に受け取った値も当てる）
		live = {
			fail: msg => bootScreen.fail(msg),
			applyPrefs,
			setViewing,
			setReduceMotion(reduced) {
				if (reduceMotion === reduced) return;
				reduceMotion = reduced;
				ctx.reduceMotion = reduced;
				pager.setInstant(reduced);
				elevator.setReduceMotion(reduced);
				applyQuality(qualityFor(qualityState, recommended, { reduceMotion }));
			},
			get garden() { return roof.active; },
			setSound(enabled, volume) {
				const was = prefs.sound;
				prefs.sound = enabled;
				prefs.volume = volume;
				soundEngine.setVolume(volume);
				if (enabled !== was) setSoundOn(enabled);
			},
			chooseQuality,
			resumeLowSpec: () => lowSpecResume?.(),
			syncPeople,
			wave(userId) {
				if (floor === 3) {
					if (roofRoom.seats.some(p => p?.id === userId && !p.muted)) events.emit('seatWave', { userId });
					return;
				}
				const seat = seatById.get(userId);
				if (floor === 1 && seat != null && !muted.has(userId)) presence.wave(seat);
			},
			releaseCapsules,
			setCapsuleOpen(id, size) {
				const cap = id == null ? null : caps.find(c => c.id === id) ?? null;
				// ほかを広げたら、前のものは閉じる（Vue が先に閉じていなくても）。大きさは閉じていく間も覚えておく（モックの c.size）
				openCapId = cap ? cap.id : null;
				if (cap && size) cap.size = { w: size.w, h: size.h };
				// もう消えたカプセルを広げようとしたら、閉じたと知らせる
				if (id != null && !cap) emitCapsules();
			},
			setRing(n, r) {
				if (n === floor) applyRing(copyRing(r));
			},
			goToPage(uid) {
				const i = ring.findIndex(e => e.uid === uid);
				if (i < 0) return false;
				pager.goTo(i);
				return true;
			},
			openTemp: (entry, after) => openTempPage({ kind: entry.kind, app: entry.app ?? null, name: entry.name ?? null }, after ?? currentUid()),
			closeTemp: uid => closeTempPage(uid),
			setTempMax: (uid, maxed) => { if (entryOf(uid)?.temp) glassPages.setMax(uid, maxed); },
			pageHost(uid) {
				const e = entryOf(uid);
				return e ? pageFor(e).content ?? null : null;
			},
			goFloor: goFloorNow,
			skipRide: skipElevator,
			shatter: shatterBand,
			resetBurst() {
				annBurst = 0;
				const done = annBurstDone;
				annBurstDone = null;
				done?.();
			},
			seatAnchor,
			stoke: () => roof.active ? roof.active.arrival(0.5, 'single') : fire?.pop(1.4),
			mascot: art => applyMascot(art, { instant: booting }),
		};
		// 2F に入れるかを変える（入れなくなったら、2F にいれば 1F へ下ろす。モックの調べる板のロールの切り替え）
		function setUpper(allowed) {
			if (allowed === upperRole) return;
			upperRole = allowed;
			if (!allowed) elevator.roleLost();
		}
		live.setUpper = setUpper;
		if (pendingMotion !== undefined) {
			live.setReduceMotion(pendingMotion);
			pendingMotion = undefined;
		}
		syncPeople(1);
		// 組み終わる前に選ばれた画質（保存して当て直す）
		if (pendingQuality !== undefined) {
			chooseQuality(pendingQuality);
			pendingQuality = undefined;
		}

		internals = {
			tick, frame: now => frame(now ?? performance.now()), get qualityState() { return qualityState; }, applyQuality, chooseQuality,
			get prefs() { return prefs; }, get ring() { return ring; }, pager, glassPages, probe, readability: readabilityUI,
			capsuleQueue, get capsules() { return caps; }, room, studyRoom,
			get presence() { return presence; }, get mascot() { return mascotChair; }, get hatakyu() { return hatakyuSeat; }, get balcony() { return balcony; },
			dissolveFx, freeze: v => { frozen = v; }, renderer, scene, camera, rig, debug, backend, time, weather, stoke, quality, parts, post,
			get fire() { return fire; }, get ship() { return ship; }, get gulls() { return gulls; }, get skyEvents() { return skyEvents; },
			clock, ctx, setFpsCap: v => { fpsCap = v; }, setPixelRatioScale: v => { pixelRatioScale = v; requestResize(); },
			governor, applyGovernor, lowSpec, showLowSpec, sound: { engine: soundEngine, director: soundDirector },
			get elevator() { return elevator; }, get trial() { return trial; }, startTrial, doors, get study() { return study; }, studyTimings,
			floorLoader, get floor() { return floor; }, loungeRoot, loungeLights, applyFloor, get weatherFx() { return weatherFx; }, startShip, startGulls,
			setTime: h => time.setMode('fixed', h, { instant: true }),
			delayNextLoad: () => { debugDelayMs += 5000; }, failNextLoad: () => { debugFailNext = true; },
		};

		// 閉じた扉の奥で、最後にいた階を準備する。
		if (bootFloor !== 1) {
			if (bootFloor === 2) bootStep('study');
			// 読み込み中に書斎のロールが外れることがある。扉を開ける前に再確認し、
			// 一時的な読み込み失敗と、入れなくなった場合を分けて扱う。
			const allowed = () => startFloor(bootFloor, { upperRole }) === bootFloor;
			let restored = false;
			let failedBootFloor;
			try {
				if (allowed()) {
					await floorLoader.load(bootFloor);
					alive();
					if (allowed()) {
						applyFloor(bootFloor, { quiet: true });
						restored = true;
					}
				}
			} catch (err) {
				if (disposed || err === ABORT) throw ABORT;
				console.warn('Could not load floor', bootFloor, err);
				if (allowed()) failedBootFloor = bootFloor;
			}
			if (!restored) {
				await sceneCompiled;
				alive();
				await compileLower(1);
				alive();
				applyFloor(1, { quiet: true, failedBootFloor });
				elevator = elevatorAt(1, true);
				bootScreen.setFloor(1);
			}
			bootStudySteps = -1;
			bootStep('materials');
		}
		if (bootFloor === 1) {
			emitRing();
			// Vue で起動階を選んでから start までに書斎の権限が外れた場合も、表示と入室先をそろえる。
			if (o.floor === 2) events.emit('floorArrived', { floor: 1, quiet: true });
		}
		await sceneCompiled;
		alive();
		bootStep('firstFrame');
		runGate.booted(document.hidden);
	}

	return {
		events,
		get internals() { return internals; },
		async start(o) {
			if (disposed || started) return;
			started = true;
			try {
				await run(o);
			} catch (err) {
				if (disposed || err === ABORT) return;
				console.error(err);
				dropDoorKeys?.(); // 扉の段取りのキーの受け手を外す（失敗したのに、アプリのキーを食べ続けない）
				const message = err?.message ?? String(err);
				// 起動画面の順番を回す前に止まったときは、暗い地に理由を出す（扉はまだ描いていない）
				const failed = live?.fail ? live.fail(message) : { overDoors: false };
				if (failed) events.emit('rendererFailed', { message, overDoors: failed.overDoors });
			}
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			ac.abort();
			for (const fn of cleanups.splice(0).reverse()) {
				try {
					fn();
				} catch (err) {
					console.warn(err);
				}
			}
			live = null;
			internals = null;
			events.clear();
		},
		setPrefs(next) {
			if (!prefs) {
				prefs = copyPrefs(next);
				return;
			}
			if (live?.applyPrefs) live.applyPrefs(next);
			else prefs = copyPrefs(next);
		},
		setSound(enabled, volume) {
			if (live?.setSound) live.setSound(enabled, volume);
			else if (prefs) {
				prefs.sound = enabled;
				prefs.volume = volume;
			}
		},
		setQuality(saved) {
			if (live?.chooseQuality) live.chooseQuality(saved);
			else pendingQuality = saved ? { ...saved } : null;
		},
		resumeAfterLowSpec() {
			live?.resumeLowSpec?.();
		},
		setPeople(n, others) {
			// 屋上の席は投影の基準で、描画オブジェクトを必要としない。GPU の準備より先に
			// room が届いた場合も、庭園の最初の描画から全員と同じ席順を参照する。
			if (n === 3) {
				roofRoom.syncMembers(others);
				return;
			}
			peopleOf[n] = others.map(p => ({ ...p }));
			live?.syncPeople?.(n);
		},
		wave(userId) {
			live?.wave?.(userId);
		},
		seatAnchor(userId) {
			return live?.seatAnchor?.(userId) ?? null;
		},
		setReduceMotion(reduced) {
			if (live?.setReduceMotion) live.setReduceMotion(reduced);
			else pendingMotion = reduced;
		},
		setViewing(active) {
			live?.setViewing?.(active);
		},
		emitCapsule(note) {
			// 自分の投稿は、待ちの列を飛ばして、すぐ光のカプセルになって火から立ちのぼる（2F の書斎では上げない）
			const accepted = note.mine
				? floor !== 2 && capsuleIntake.pushOwn({ ...note, own: true })
				: capsuleIntake.push({ ...note });
			if (accepted && live?.garden) arrivals.accept(note.id, performance.now());
		},
		setCapsuleTimeline(id) {
			const pace = CAPSULE_PACE[id];
			if (!pace) return;
			capsuleTimelineId = id;
			// 切り替えたとき：待っている投稿を捨て、出ているカプセルはそっと消し、新しいタイムラインの 1 件をすぐ立ちのぼらせる
			capsuleQueue.minIntervalMs = pace.riseMs;
			capsuleIntake.clear();
			arrivals.clear();
			live?.releaseCapsules?.();
			capsuleQueue.allowNow();
		},
		setCapsuleOpen(id, size = null) {
			live?.setCapsuleOpen?.(id, size);
		},
		setRing(n, r) {
			// 階に着いたときの輪は、保存した並びから作る（臨時のページは持ち越さない。モックの applyRing の保存と同じ）
			ringPrefs[n === 2 ? 'pagesUpper' : 'pages'] = savedRing(r);
			live?.setRing?.(n, r);
		},
		goToPage(uid) {
			return live?.goToPage?.(uid) ?? false;
		},
		openTemp(entry, afterUid) {
			return live?.openTemp?.(entry, afterUid) ?? null;
		},
		closeTemp(uid) {
			live?.closeTemp?.(uid);
		},
		setTempMax(uid, maxed) {
			live?.setTempMax?.(uid, maxed);
		},
		pageHost(uid) {
			return live?.pageHost?.(uid) ?? null;
		},
		setPageRoom(r) {
			pageRoom = r ? { top: r.top, bottom: r.bottom } : null;
		},
		setTapGate(fn) {
			tapGate.set(fn);
		},
		goFloor(n) {
			return live?.goFloor?.(n) ?? { ok: false, reason: 'busy' };
		},
		skipRide() {
			live?.skipRide?.();
		},
		setUpperAllowed(allowed) {
			if (live?.setUpper) live.setUpper(!!allowed);
			else upperRole = !!allowed;
		},
		announcementHost() {
			return getAnnHost();
		},
		setAnnouncementPose(pose) {
			annPose = pose ? { arrive: pose.arrive, body: pose.body, size: pose.size ? { ...pose.size } : null } : null;
			// 閉じたら、次のダイアログはまた入れ物を出す
			if (!pose && live) live.resetBurst?.();
		},
		dim(k) {
			dim = typeof k === 'boolean' ? (k ? 1 : 0) : Math.min(1, Math.max(0, Number(k) || 0));
		},
		shatter(el, origin) {
			return live?.shatter?.(el, origin) ?? Promise.resolve();
		},
		stoke() {
			live?.stoke?.();
		},
		setMascot(art) {
			mascotArt = art ? [...art] : null;
			live?.mascot?.(mascotArt);
		},
	};
}
