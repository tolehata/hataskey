// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { nextTick, shallowReactive } from 'vue';
import { makeMold } from './mold.js';
import { World } from './physics.js';
import { bindInput, centerPieces } from './input.js';
import { makeFeedback } from './feedback.js';
import { rooms } from './rooms.js';

const defaultControls = { camera: true, play: true, wet: true, renew: true, locked: false };
// 背景を出す画面。写真の加工とミニゲームは、色や水を見分けやすい作業台の光のままにする。
const roomModes = ['studio', 'view', 'try'];

// 物理・描画オブジェクトには Vue の深いプロキシを挟まない。工房ごとに時計と入力を持つ。
/** @param {((ok: boolean) => void) | null} [onFirstFrame] */
export function createStudio(root, scene, copy, onFirstFrame = null) {
	const canvas = scene.canvas,
		doc = root.ownerDocument,
		view = doc.defaultView;
	const abort = new globalThis.AbortController(),
		{ signal } = abort;
	const stack = [];
	let pending = null,
		last = 0,
		timer,
		glide = null,
		revision = 0;
	let mounted = true,
		present = true,
		visible = true,
		focused = true,
		shown = true,
		ownsFocus = false,
		pendingFit = false,
		measured = false;
	const app = shallowReactive({
		root,
		scene,
		copy,
		signal,
		active: false,
		displayed: false,
		gpuReady: true,
		mode: 'studio',
		tool: 'hand',
		notice: '',
		menu: '',
		reduced: view.matchMedia('(prefers-reduced-motion: reduce)').matches,
		flare: true,
		room: rooms[0].id,
		world: new World(makeMold(), { floor: true }),
		controls: { ...defaultControls },
		onEvent: null,
		onFrame: null,
		onResize: null,
		onPause: null,
		onResume: null,
		onKey: null,
		onDeactivate: null,
		input: null,
		feedback: /** @type {ReturnType<typeof makeFeedback> | null} */ (null),
		solved: new Set(),
		editor: null,
		game: false,
		requestRender,
		setWorld,
		enter,
		leave,
		setTool,
		tell,
		center,
		renew,
		setRoom,
		closeMenu,
		toggleMenu,
		setControls,
		activate,
		dispose,
		focus,
		openEditor,
		openGames,
	});
	scene.setWorld(app.world);
	app.input = bindInput(canvas, app);
	app.feedback = makeFeedback(app);

	function requestRender() {
		if (pending !== null || !app.active || (!app.gpuReady && app.mode !== 'editor')) return;
		pending = view.requestAnimationFrame(frame);
	}

	function frame(time) {
		pending = null;
		if (!app.active) return;
		if (!app.gpuReady) {
			// 輪郭は別の 2D キャンバスで編集できる。立体やゲームの時計は進めない。
			if (app.mode === 'editor') app.onFrame?.(0);
			return;
		}
		const w = app.world,
			started = revision;
		const dt = last ? Math.min(0.058, Math.max(0, (time - last) / 1000)) : 1 / 60;
		last = time;
		const moving = app.feedback.step(dt);
		app.input.step(dt);
		if (app.controls.play) {
			w.step(dt);
			for (const event of w.events.splice(0)) {
				scene.emit(event);
				app.feedback.emit(event);
				app.onEvent?.(event);
				if (started !== revision) return;
			}
		}
		if (glide) approach(dt);
		const animate = app.onFrame?.(dt);
		if (started !== revision) return;
		try {
			scene.render(dt);
		} catch (error) {
			if (!onFirstFrame) throw error;
			onFirstFrame(false);
			return;
		}
		if (onFirstFrame) {
			onFirstFrame(true);
			onFirstFrame = null;
		}
		if (animate || moving || glide || (app.controls.play && (scene.active || !app.world.sleeping))) requestRender();
		else last = 0;
	}

	function tell(text) {
		globalThis.clearTimeout(timer);
		app.notice = text;
		if (text) timer = globalThis.setTimeout(() => {
				app.notice = '';
			}, 2400);
	}

	function focus(target) {
		const mode = app.mode;
		nextTick(() => {
			// 写真や計量が終わる前に別のペインを操作した場合は、そちらにフォーカスを残す。
			if (!app.active || !ownsFocus || app.mode !== mode) return;
			if (doc.activeElement !== doc.body && !root.contains(doc.activeElement)) return;
			const element = typeof target === 'string' ? root.querySelector(target) : target;
			if (element && root.contains(element)) element.focus({ preventScroll: true });
		});
	}

	// 初期の接写を保ちつつ、操作部に角が重なる場合だけ必要な距離だけ引く。
	// カメラ座標の各頂点を、上下で異なる有効範囲に収める。
	function fitWorkspace() {
		pendingFit = false;
		const state = scene.saveView();
		const exhibit = app.mode === 'view' || app.mode === 'try';
		if (state.customView || (!exhibit && app.mode !== 'studio')) return;
		const hud = root.querySelector(exhibit ? '.exhibitBar' : '.hud'),
			tools = root.querySelector(app.mode === 'view' ? '.exhibitControls' : '.tools');
		if (!hud || !tools) return;
		const half = scene.height / 2 + canvas.getBoundingClientRect().top;
		const gap = exhibit ? 6 : 11;
		const top = half - hud.getBoundingClientRect().bottom - gap;
		const bottom = tools.getBoundingClientRect().top - half - gap;
		if (Math.min(top, bottom) >= scene.height * 0.345 || Math.min(top, bottom) < 32) return;
		const p = scene.surface.position,
			m = scene.camera.matrixWorldInverse.elements;
		const fy = scene.camera.projectionMatrix.elements[5] * scene.height * 0.5;
		let extra = 0;
		for (let i = 0; i < p.length; i += 3) {
			const x = p[i],
				y = p[i + 1],
				z = p[i + 2];
			const up = fy * (m[1] * x + m[5] * y + m[9] * z + m[13]);
			const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
			extra = Math.max(extra, Math.abs(up) / (up > 0 ? top : bottom) - depth);
		}
		if (extra > 0) scene.restoreView({ ...state, frameDistance: state.frameDistance + extra });
	}

	function showRoom() {
		glide = null;
		scene.setRoom(roomModes.includes(app.mode) ? rooms.findIndex((room) => room.id === app.room) : 0);
	}

	// 背景を替えて、その背景が見える視点へ移す。
	function setRoom(id, move = true) {
		if (!rooms.some((room) => room.id === id)) return;
		app.input.cancel();
		app.room = id;
		showRoom();
		const from = scene.saveView();
		scene.resetView();
		fitWorkspace();
		if (move && !app.reduced) {
			const to = scene.saveView();
			from.view.yaw -= 2 * Math.PI * Math.round((from.view.yaw - to.view.yaw) / (2 * Math.PI));
			glide = { from, to, time: 0 };
			scene.restoreView({ ...from, aspect: scene.camera.aspect });
		}
		requestRender();
	}

	function approach(dt) {
		const { from, to } = glide;
		glide.time += dt;
		const k = Math.min(1, glide.time / 0.62);
		const mix = (a, b) => a + (b - a) * (1 - (1 - k) ** 3);
		if (k === 1) {
			glide = null;
			scene.restoreView(to);
		} else scene.restoreView({
				view: {
					yaw: mix(from.view.yaw, to.view.yaw),
					pitch: mix(from.view.pitch, to.view.pitch),
					zoom: mix(from.view.zoom, to.view.zoom),
				},
				frameDistance: mix(from.frameDistance, to.frameDistance),
				customView: true,
				aspect: to.aspect,
			});
	}

	function setWorld(world, snapshot = null) {
		revision++;
		glide = null;
		app.input.cancel();
		scene.setWorld(world);
		app.world = world;
		if (snapshot) scene.restoreView(snapshot);
		else scene.resetView();
		setTool('hand');
		pendingFit = false;
		if ((app.mode === 'studio' || app.mode === 'view' || app.mode === 'try') && snapshot?.aspect !== scene.camera.aspect) nextTick(() => {
				if (app.world !== world) return;
				// 別ウィンドウの操作中に読み込んだ作品は、同じ寸法に復帰するときも初回だけ合わせる。
				if (!app.active) {
					pendingFit = true;
					return;
				}
				fitWorkspace();
				requestRender();
			});
		requestRender();
	}

	function setControls(options) {
		app.input.cancel();
		app.controls = { ...app.controls, ...options };
		if (!app.controls.play || (!app.controls.wet && app.tool === 'wet')) setTool('hand');
		requestRender();
	}

	// 編集・ゲーム・鑑賞を重ねても、元の世界は進めず視点と入力先を保存する。
	function enter(mode, options = {}) {
		revision++;
		closeMenu();
		app.input.cancel();
		tell('');
		const { world, tool, controls, onEvent, onFrame, onResize, onPause, onResume, onKey, onDeactivate } = app;
		stack.push({
			world,
			mode: app.mode,
			tool,
			controls,
			onEvent,
			onFrame,
			onResize,
			onPause,
			onResume,
			onKey,
			onDeactivate,
			view: scene.saveView(),
			focus: doc.activeElement,
		});
		app.mode = mode;
		showRoom();
		app.onEvent = app.onFrame = app.onResize = app.onPause = app.onResume = app.onKey = app.onDeactivate = null;
		setControls({ ...defaultControls, play: false, ...options, camera: options.camera ?? options.play ?? false });
		setTool('hand');
	}

	function leave() {
		const saved = stack.pop();
		if (!saved) return false;
		app.input.cancel();
		tell('');
		const { world, view: snapshot, focus: previous, ...state } = saved;
		Object.assign(app, state);
		showRoom();
		setWorld(world, snapshot);
		if (!app.feedback.tilt) world.tilt = [0, 0];
		setControls(saved.controls);
		setTool(saved.tool);
		if (snapshot.aspect !== scene.camera.aspect) nextTick(() => {
				if (app.active && app.world === world) app.onResize?.();
			});
		focus(previous);
		requestRender();
		return true;
	}

	function openEditor(options = {}) {
		if (app.mode !== 'studio' && !(options.order && app.mode === 'game')) return;
		app.editor = options;
		enter('editor', { wet: false, renew: false });
	}

	function openGames() {
		if (app.mode !== 'studio') return;
		app.game = true;
		enter('game', { wet: false, renew: false });
	}

	function setTool(name, hint = false) {
		if (name === 'wet' && !app.controls.wet) return;
		app.input.cancel();
		tell('');
		app.tool = name;
		if (!hint) return;
		if (name === 'tear') tell(copy.tearHint);
		if (name === 'twist') tell(copy.twistHint);
		if (name === 'wet' && app.world.floor) tell(copy.wetHint);
	}

	function center() {
		if (!app.gpuReady) return;
		glide = null;
		app.input.cancel();
		tell('');
		if (app.controls.play) {
			centerPieces(app.world);
			scene.render();
		}
		scene.resetView();
		fitWorkspace();
		requestRender();
	}

	function renew() {
		if (app.gpuReady && app.controls.play && app.controls.renew) setWorld(new World(app.world.mold, { floor: app.world.floor?.mode }));
	}

	function closeMenu(restore = true) {
		if (!app.menu) return;
		const name = app.menu;
		app.menu = '';
		if (restore) focus('.' + name);
	}

	function toggleMenu(name) {
		const previous = app.menu;
		closeMenu(false);
		app.input.cancel();
		tell('');
		if (name !== previous) {
			app.menu = name;
			nextTick(() => {
				const panel = root.querySelector('.flyout');
				if (panel) panel.scrollTop = 0;
			});
		}
		focus('.' + name);
	}

	function keydown(event) {
		if (!app.active || event.defaultPrevented) return;
		if (event.key === 'Escape' && !event.repeat && (app.menu || app.input.active)) {
			if (app.menu) closeMenu();
			else app.input.cancel();
			event.preventDefault();
		} else app.onKey?.(event);
		if (event.defaultPrevented) event.stopPropagation();
	}

	function resize() {
		if (!app.active) return;
		const rect = canvas.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		if (measured && rect.width === scene.width && rect.height === scene.height) return;
		measured = true;
		app.input.cancel();
		scene.resize();
		fitWorkspace();
		app.onResize?.();
		requestRender();
	}

	function stopFrame() {
		if (pending !== null) view.cancelAnimationFrame(pending);
		pending = null;
		last = 0;
		app.input.cancel();
		app.feedback.pause();
	}

	function pause() {
		app.active = false;
		stopFrame();
		app.onPause?.();
		tell('');
	}

	function sync() {
		// 端末ピッカーで文書が隠れた後でも、工房自体から離れた瞬間を見逃さない。
		const wasPresent = present;
		present = !signal.aborted && mounted && visible && shown;
		const displayed = present && !doc.hidden;
		if (displayed !== app.displayed || (app.mode === 'editor' && wasPresent && !present)) {
			app.displayed = displayed;
			if (!displayed) {
				ownsFocus = false;
				app.onDeactivate?.(present);
			}
		}
		const active = displayed && focused;
		if (active === app.active) return;
		if (!active) {
			pause();
			return;
		}
		app.active = true;
		nextTick(() => {
			if (!app.active) return;
			resize();
			if (pendingFit) fitWorkspace();
			app.onResume?.();
			requestRender();
		});
	}

	function activate(enabled) {
		mounted = enabled;
		sync();
	}

	// 視点に触れたら、背景を替えたときの移動はそこで止める。
	for (const type of ['pointerdown', 'wheel', 'keydown']) canvas.addEventListener(type, () => {
			glide = null;
		}, { signal, capture: true, passive: true });
	const resizeObserver = new view.ResizeObserver(resize);
	resizeObserver.observe(root);
	const visibility = view.IntersectionObserver
		? new view.IntersectionObserver((entries) => {
				for (const entry of entries) {
					visible = entry.isIntersecting;
					sync();
				}
			})
		: null;
	visibility?.observe(root);
	view.addEventListener(
		'blur',
		() => {
			focused = false;
			sync();
		},
		{ signal },
	);
	view.addEventListener(
		'focus',
		() => {
			focused = true;
			sync();
		},
		{ signal },
	);
	view.addEventListener(
		'pagehide',
		() => {
			shown = false;
			sync();
		},
		{ signal },
	);
	view.addEventListener(
		'pageshow',
		() => {
			shown = true;
			sync();
		},
		{ signal },
	);
	doc.addEventListener('visibilitychange', sync, { signal });
	// 復帰後の作品切替で古いコンテキストの資源を解放しないようにする。描画器は Three.js が復旧する。
	canvas.addEventListener('webglcontextlost', () => {
		app.gpuReady = false;
		stopFrame();
		scene.disposeResources();
		if (app.mode === 'editor') requestRender();
	}, { signal });
	// 復帰後は作業台の影と水の反射の描画先も空になる。静止中の鑑賞作品でも作り直す。
	canvas.addEventListener('webglcontextrestored', () => {
		scene.dirty = true;
		app.gpuReady = true;
		requestRender();
	}, { signal });
	doc.addEventListener(
		'focusin',
		(event) => {
			ownsFocus = root.contains(event.target);
		},
		{ signal, capture: true },
	);
	root.addEventListener('keydown', keydown, { signal });
	root.addEventListener(
		'focusout',
		(event) => {
			app.input.cancel();
			if (event.relatedTarget && !root.contains(event.relatedTarget)) {
				app.onPause?.();
				if (app.menu) closeMenu(false);
				app.feedback.pause();
			}
		},
		{ signal },
	);
	doc.addEventListener(
		'pointerdown',
		(event) => {
			ownsFocus = root.contains(event.target);
			if (!ownsFocus) {
				app.input.cancel();
				app.onPause?.();
				app.feedback.pause();
				closeMenu(false);
			}
		},
		{ signal, capture: true },
	);
	doc.fonts?.ready.then(() => {
		if (app.active) {
			fitWorkspace();
			requestRender();
		}
	});
	sync();

	function dispose() {
		if (signal.aborted) return;
		mounted = false;
		abort.abort();
		sync();
		resizeObserver.disconnect();
		visibility?.disconnect();
		scene.dispose();
		stack.length = 0;
	}

	return app;
}
