// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { cloneMold, clamp, makeMold, PhotoError } from './mold.js';
import { World } from './physics.js';
import { brush, prepareMold, frameOf } from './image.js';
import { editHistory, readPhoto, drivePhoto, fetchImage, paper, sculptPreview } from './edit-tools.js';
import { bindBrush } from './edit-input.js';

import { shallowReactive, nextTick } from 'vue';
import { orderDraft, placeHoles, placeMarks, thumbnail } from './order-guides.js';

// 本人が確定した型にだけ編集用の画素を対応づける。外へ渡すのは印と公開時の初期値だけ。
const drafts = new WeakMap();
export function ownPhoto(mold) {
	const draft = drafts.get(mold);
	return draft ? { isSensitive: draft.isSensitive } : null;
}

export function createEditor(app, root, pickDrive) {
	const { scene, copy, editor: options } = app,
		order = options.order;
	const original = order ? null : drafts.get(app.world.mold);
	const get = (id) => root.querySelector('.' + id);
	const canvas = get('editSurface'),
		ctx = canvas.getContext('2d'),
		cursor = get('editCursor');
	const abort = new globalThis.AbortController(),
		signal = abort.signal;
	let stage,
		field,
		sample,
		history,
		art,
		frame,
		sculpt,
		changed = false;
	let scale = 1,
		box,
		view,
		loading,
		localPicker,
		sampleLoading,
		retrySample = false,
		pendingResize = false,
		isSensitive = false;
	const tools = { outline: 'erase', relief: 'raise' },
		sizes = { outline: order ? 27 : 11, relief: 24 };
	const ui = shallowReactive({
		stage: 'source',
		title: '',
		action: '',
		label: '',
		tool: '',
		size: 11,
		canUndo: false,
		canRedo: false,
		loading: false,
		fileKey: 0,
		waiting: !order,
		hasSample: false,
		hasOriginal: !!original,
		guide: true,
		message: '',
		order,
		dispose,
		close,
		back,
		next,
		undo,
		keepAll,
		fit,
		zoom,
		useTool,
		setWidth,
		hideCursor,
		chooseSample: () => choose(sample, false),
		editOriginal: () => choose(original.field, original.isSensitive),
		chooseDrive,
		chooseLocal,
		loadLocal,
		cancelLocal,
	});
	const active = () => app.displayed && !signal.aborted && app.mode === 'editor' && !app.signal.aborted;
	const message = (text) => {
		ui.message = text;
	};
	const fieldSize = () =>
		stage === 'relief' ? Math.max(frame.width, frame.height) : Math.max(field.width, field.height);
	const radius = () => Math.max(1, (sizes[stage] * fieldSize()) / 200);

	function syncButtons() {
		ui.canUndo = !!history?.canUndo;
		ui.canRedo = !!history?.canRedo;
		ui.tool = tools[stage] || 'orbit';
		ui.size = sizes[stage] || 11;
	}

	function refresh() {
		if (changed) {
			if (stage === 'outline') art.update();
			else if (stage === 'relief') sculpt();
			changed = false;
		}
		if (stage !== 'outline') return;
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
		art.draw(ctx, view);
		if (order && ui.guide) placeHoles(root, order, ctx, { ...view, field });
	}

	function paint(dirty = false) {
		changed = changed || dirty;
		app.requestRender();
	}

	// カメラの向きと奥行きを保ったまま、操作部の間に作業面を収める。
	function fitCamera() {
		scene.camera.clearViewOffset();
		scene.view = { yaw: stage === 'source' ? 0.35 : 0.05, pitch: stage === 'source' ? 0.84 : 1.21, zoom: 1 };
		const state = scene.saveView(),
			matrix = scene.camera.matrixWorldInverse.elements;
		const v = scene.surface.position,
			f = (scene.camera.projectionMatrix.elements[5] * scene.height) / 2;
		let extra = -Infinity;
		for (let i = 0; i < v.length; i += 3) {
			const x = v[i],
				y = v[i + 1],
				z = v[i + 2];
			const a = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
			const b = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
			const depth = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
			extra = Math.max(extra, depth + 2 * f * Math.max(Math.abs(a) / box.w, Math.abs(b) / box.h));
		}
		scene.restoreView({ ...state, frameDistance: state.frameDistance + extra });
		offsetCamera();
	}

	function offsetCamera() {
		const { width: w, height: h } = scene;
		scene.camera.setViewOffset(w, h, w * 0.5 - box.x, h * 0.5 - box.y, w, h);
	}

	function fit() {
		gestures.cancel();
		cursor.hidden = true;
		const footer = get(stage === 'source' ? 'editChooser' : 'editFooter').getBoundingClientRect();
		const side = scene.height <= 500 && scene.width >= 510;
		const origin = canvas.getBoundingClientRect();
		const top = side ? 0 : get('editHeader').getBoundingClientRect().bottom - origin.top;
		const left = side
			? Math.max(
					get('editTitle').getBoundingClientRect().right,
					root.querySelector('.editHeader .porcelain').getBoundingClientRect().right,
				) - origin.left
			: 0;
		const right = side
			? (stage === 'source'
					? footer.left
					: Math.min(get('editBrushes').getBoundingClientRect().left, get('editNext').getBoundingClientRect().left)) -
				origin.left
			: canvas.clientWidth;
		const bottom = side ? canvas.clientHeight : footer.top - origin.top;
		const w = right - left,
			h = bottom - top;
		box = {
			x: (right + left) / 2,
			y: (bottom + top) / 2,
			w: Math.max(60, Math.min(w - 22, Math.max(650, h * 1.42))),
			h: Math.max(60, h - (side ? 20 : 30)),
		};
		if (stage === 'outline') {
			const s = Math.min(box.w / field.width, box.h / field.height);
			view = { x: box.x - (field.width * s) / 2, y: box.y - (field.height * s) / 2, scale: s, initial: s };
		} else if (app.world === scene.world) fitCamera();
		paint();
	}

	function resize() {
		if (!active()) return;
		// 端末の写真選択で focus より先に change が届けば、新しい工程の配置だけ復帰時に行う。
		pendingResize = !app.active;
		if (pendingResize) return;
		gestures.cancel();
		scale = Math.min(globalThis.devicePixelRatio || 1, 2);
		canvas.width = canvas.clientWidth * scale;
		canvas.height = canvas.clientHeight * scale;
		fit();
	}

	function navigate(from, to, factor = 1) {
		cursor.hidden = true;
		if (stage === 'outline') {
			const next = clamp(view.scale * factor, view.initial * 0.65, view.initial * 10);
			const axis = (key, n) =>
				clamp(to[key] - ((from[key] - view[key]) * next) / view.scale, box[key] - n * next, box[key]);
			view.x = axis('x', field.width);
			view.y = axis('y', field.height);
			view.scale = next;
		} else {
			const v = scene.view;
			if (factor === 1) {
				const speed = 3.6 / Math.max(240, Math.min(box.w, box.h));
				scene.view = {
					yaw: v.yaw - (to.x - from.x) * speed,
					pitch: clamp(v.pitch - (to.y - from.y) * speed, 0.08, Math.PI / 2),
				};
			} else scene.view = { zoom: v.zoom * factor };
		}
		paint();
	}

	function point(p) {
		if (stage === 'outline') return { x: (p.x - view.x) / view.scale - 0.5, y: (p.y - view.y) / view.scale - 0.5 };
		if (stage !== 'relief') return null;
		const origin = canvas.getBoundingClientRect();
		const hit = scene.pick(p.x + origin.left, p.y + origin.top);
		if (!hit || hit.layer !== 2 || hit.normal[2] < 0.03) return null;
		return { x: frame.x + hit.u * frame.width - 0.5, y: frame.y + hit.v * frame.height - 0.5 };
	}

	function showCursor(p) {
		if (!p || stage === 'source' || ['pan', 'orbit'].includes(tools[stage])) {
			cursor.hidden = true;
			return;
		}
		const tilt = stage === 'outline' ? 1 : Math.sin(scene.view.pitch);
		const size =
			stage === 'outline'
				? view.scale
				: (((scene.height * scene.camera.projectionMatrix.elements[5] * 0.5 * scene.view.zoom) /
						(scene.frameDistance - 0.28)) *
						app.world.mold.sx) /
					frame.width;
		const diameter = Math.max(6, 2 * radius() * size);
		cursor.style.width = diameter + 'px';
		cursor.style.height = Math.max(5, diameter * tilt) + 'px';
		cursor.style.left = p.x + 'px';
		cursor.style.top = p.y + 'px';
		cursor.dataset.brush = tools[stage];
		cursor.hidden = false;
	}

	const gestures = bindBrush(canvas, {
		signal,
		point,
		showCursor,
		navigate,
		get tool() {
			return tools[stage];
		},
		get radius() {
			return radius();
		},
		begin() {
			message('');
			history.begin(stage === 'outline' ? 'mask' : 'relief');
		},
		mark(p) {
			brush(field, { ...p, radius: radius(), tool: tools[stage] });
			paint(true);
		},
		end(keep) {
			if (keep) history.commit();
			else {
				history.rollback();
				paint(true);
			}
			syncButtons();
		},
	});

	function changeStage(next) {
		gestures.cancel();
		cursor.hidden = true;
		changed = false;
		const previous = stage;
		stage = ui.stage = next;
		pendingResize = true;
		if (stage === 'outline') art.update();
		message('');
		ui.title = options.title || { source: copy.photo, outline: copy.outline, relief: copy.relief }[next];
		ui.action = next === 'outline' ? copy.relief : order ? copy.finish : copy.make;
		ui.label = next === 'outline' ? copy.outlineCanvas : next === 'relief' ? copy.reliefCanvas : copy.sampleCanvas;
		syncButtons();
		if (previous === 'source' && next === 'outline') app.focus('.editNext');
		if (previous === 'outline' && next === 'source') app.focus('.photoChoose');
		nextTick(() => {
			if (!active() || stage !== next) return;
			resize();
			if (order) thumbnail(get('orderHint').querySelector('canvas'), order.target);
		});
	}

	function fresh(m) {
		field = cloneMold(m);
		history = editHistory(field);
		art = paper(field);
		tools.outline = 'erase';
		changeStage('outline');
	}

	function makeWorld(floor = false) {
		const mold = prepareMold(field, { crop: !order });
		const w = new World(mold, { floor });
		if (w.cols.length < 8 || w.pieces().length > 20) throw new PhotoError('photoComplex');
		return w;
	}

	function preview() {
		const w = makeWorld();
		frame = frameOf(field, !order);
		app.setWorld(w);
		sculpt = sculptPreview(scene, field, frame);
		changeStage('relief');
	}

	function showSource() {
		if (sample) {
			const w = new World(prepareMold(sample));
			w.sleeping = true;
			app.setWorld(w);
		}
		changeStage('source');
		if (!sample && !sampleLoading) loadSample();
	}

	function dispose() {
		if (signal.aborted) return;
		gestures.cancel();
		stopLoading();
		localPicker = null;
		sampleLoading?.abort();
		abort.abort();
		scene.camera.clearViewOffset();
	}

	function close(result) {
		if (!active()) return;
		dispose();
		app.editor = null;
		app.leave();
		if (result) {
			if (order) options.onCommit(result);
			else {
				drafts.set(result.mold, { field, isSensitive });
				app.setWorld(result);
			}
		} else options.onCancel?.();
	}

	function undo(redo = false) {
		if (!app.gpuReady && stage !== 'outline') return;
		gestures.cancel();
		const key = history?.swap(redo);
		if (!key) return;
		message('');
		if (key === 'mask' && stage === 'relief') changeStage('outline');
		else if (key === 'relief' && stage === 'outline') preview();
		else paint(true);
		syncButtons();
	}

	function stopLoading() {
		loading?.abort();
		loading = null;
		ui.loading = false;
	}

	function errorText(error) {
		return error instanceof PhotoError ? copy[error.code] : copy.photoFailed;
	}

	// 選択待ちのままキャンセルされたピッカーの Promise を待たず、次の選択で無効化する。
	async function load(pick) {
		stopLoading();
		const request = (loading = new globalThis.AbortController());
		const current = () => active() && stage === 'source' && request === loading && !request.signal.aborted;
		message('');
		try {
			const choice = await pick(request.signal);
			if (!choice || !current()) return;
			ui.loading = true;
			const file = choice.file ?? (await drivePhoto(choice.drive, request.signal));
			const image = await readPhoto(file, request.signal);
			if (current()) choose(image, choice.drive?.isSensitive === true);
		} catch (error) {
			if (current()) message(errorText(error));
		} finally {
			if (request === loading) stopLoading();
		}
	}

	function chooseDrive() {
		if (!pickDrive || !active()) return;
		cancelLocal();
		load(async signal => {
			const [drive] = await pickDrive({ multiple: false, returnFocusTo: get('photoDrive'), signal });
			return drive ? { drive } : null;
		});
	}

	function chooseLocal() {
		if (!active()) return;
		stopLoading();
		const input = get('photoFile');
		localPicker = { input };
		input.click();
	}

	function cancelLocal() {
		localPicker = null;
		ui.fileKey++;
	}

	function loadLocal(event) {
		const input = event.target;
		if (input !== get('photoFile') || stage !== 'source') return;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return cancelLocal();
		// 端末ピッカーの表示中だけ、同じ入力に返ったファイルを復帰まで預かる。
		if (!active()) {
			if (localPicker?.input === input) localPicker.file = file;
			return;
		}
		cancelLocal();
		load(() => ({ file }));
	}

	function choose(image, sensitive) {
		if (!image || !active()) return;
		stopLoading();
		localPicker = null;
		isSensitive = sensitive;
		fresh(image);
	}

	async function loadSample() {
		retrySample = false;
		const request = (sampleLoading = new globalThis.AbortController());
		ui.waiting = true;
		try {
			const blob = await fetchImage('/client-assets/hatask/flowers/legacy-rosette.webp', request.signal);
			const image = await readPhoto(blob, request.signal);
			if (!active() || request !== sampleLoading) return;
			sample = image;
			ui.hasSample = true;
			if (stage === 'source') {
				const previous = ui.message;
				showSource();
				message(previous);
			}
		} catch {
			if (active() && request === sampleLoading && stage === 'source' && !ui.loading && !ui.message) message(copy.sampleFailed);
		} finally {
			if (request === sampleLoading) {
				sampleLoading = null;
				ui.waiting = false;
			}
		}
	}

	function back() {
		if (stage === 'relief') changeStage('outline');
		else if (!order) showSource();
	}

	function next() {
		if (!app.gpuReady) return;
		gestures.cancel();
		try {
			if (stage === 'outline') preview();
			else if (stage === 'relief') close(makeWorld(!order));
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			message(errorText(error));
		}
	}

	function keepAll() {
		gestures.cancel();
		history.begin('mask');
		for (let i = 0; i < field.mask.length; i++) field.mask[i] = field.pixels ? field.pixels[4 * i + 3] : 255;
		history.commit();
		message('');
		paint(true);
		syncButtons();
	}

	function zoom(factor) {
		gestures.cancel();
		navigate(box, box, factor);
	}

	function useTool(name) {
		gestures.cancel();
		tools[stage] = name;
		message('');
		syncButtons();
	}

	function setWidth(event) {
		gestures.cancel();
		sizes[stage] = +event.target.value;
		syncButtons();
		if (!['pan', 'orbit'].includes(tools[stage])) showCursor(box);
	}

	function hideCursor() {
		showCursor(null);
	}

	app.onKey = (event) => {
		if (event.key === 'Escape' && !event.repeat) {
			if (gestures.active) gestures.cancel();
			else close();
			event.preventDefault();
		} else if (stage !== 'source' && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
			undo(event.shiftKey);
			event.preventDefault();
		}
	};
	app.onResize = resize;
	app.onResume = () => {
		if (localPicker?.file && stage === 'source') {
			const { file } = localPicker;
			cancelLocal();
			load(() => ({ file }));
		}
		if (stage === 'source' && retrySample) loadSample();
		if (pendingResize) resize();
	};
	// 彫刻中の未確定な筆は取り消し、輪郭の平面編集とその履歴は保つ。
	scene.canvas.addEventListener('webglcontextlost', () => {
		if (stage !== 'outline') gestures.cancel();
	}, { signal });
	app.onPause = gestures.cancel;
	app.onDeactivate = (documentHidden) => {
		stopLoading();
		if (!documentHidden || !localPicker) cancelLocal();
		// 非表示中に個人の写真は再取得しない。中断された組み込みの見本だけ再開する。
		if (sampleLoading) retrySample = true;
		sampleLoading?.abort();
		sampleLoading = null;
		ui.waiting = false;
	};
	app.onFrame = () => {
		if (stage === 'source' || (!app.gpuReady && stage !== 'outline')) return;
		if (changed || stage === 'outline') refresh();
		if (stage === 'relief' && order && ui.guide) placeMarks(root, order, scene);
	};
	const initial = app.world.mold;
	app.setWorld(new World(makeMold({ width: 96, height: 24 }), { grid: 4 }));
	if (order) fresh(orderDraft(order, initial));
	else showSource();
	app.focus('.editCancel');
	return ui;
}
