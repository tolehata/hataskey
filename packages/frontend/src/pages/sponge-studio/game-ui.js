// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { nextTick, shallowReactive } from 'vue';
import { makeMold } from './mold.js';
import { World } from './physics.js';
import {
	gradeExam,
	gradeOrder,
	gradeWater,
	makeExam,
	makeOrder,
	submittedPart,
	WATER,
	collect,
	draining,
	OUTLINE,
	RELIEF,
} from './games.js';
import { thumbnail } from './order-guides.js';
import { glazes, mountBowls } from './bowls.js';

const controls = { wet: false, renew: false, camera: true, play: true, locked: false };
const percent = (n) => Math.floor(n * 100) + '%';
const diff = (n) => (Math.abs(n) < 0.005 ? '±0' : (n < 0 ? '−' : '+') + Math.abs(n).toFixed(2));

function scale(value, goal, tolerance) {
	return {
		state: Math.abs(value - goal) <= tolerance + 1e-10 ? 'ok' : value > goal ? 'over' : 'under',
		style: { '--value': Math.min(100, (value / goal) * 75) + '%', '--margin': (tolerance / goal) * 75 + '%' },
	};
}

export function createGames(app, root, format) {
	const { scene, copy: t, solved } = app;
	const games = [
		{ id: 'exam', name: t.exam, icon: 'ti-award', topics: [t.examOne, t.examTwo, t.examThree] },
		{ id: 'order', name: t.order, icon: 'ti-brush', topics: [t.orderOne, t.orderTwo, t.orderThree] },
		{ id: 'water', name: t.water, icon: 'ti-droplets', topics: [t.waterOne, t.waterTwo, t.waterThree] },
	];
	let order, meter, dishes, submitted, paused;
	const ui = shallowReactive({
		phase: 'menu',
		title: '',
		kind: '',
		level: 0,
		tear: false,
		pass: false,
		measures: [''],
		hint: '',
		left: '',
		spill: '',
		gauge: scale(0, 38, 1),
		bowls: /** @type {Array<ReturnType<typeof gauge>>} */ ([]),
		pieces: /** @type {Array<{id:number,dry:number}>} */ ([]),
		games,
		solved,
		outline: percent(OUTLINE),
		relief: percent(RELIEF),
		exit,
		menu,
		start,
		submit,
		edit,
		send,
		play,
		dispose,
		retry: () => start(ui.kind, ui.level),
		next: () => (ui.level === 2 ? menu() : start(ui.kind, ui.level + 1)),
		center: () => {
			app.input.cancel();
			fit();
		},
	});

	function dispose() {
		dishes?.dispose();
		dishes = null;
	}

	function reset() {
		dispose();
		app.input.cancel();
		app.tell('');
		app.onFrame = app.onEvent = null;
		meter = order = submitted = null;
		ui.pieces = [];
		ui.bowls = [];
		ui.hint = '';
	}

	function exit() {
		reset();
		app.game = false;
		app.leave();
	}

	function menu() {
		reset();
		ui.phase = 'menu';
		ui.kind = '';
		app.setControls({ camera: false, play: false, locked: true });
		app.setWorld(new World(makeMold()));
		app.focus('.gameExit');
	}

	function start(kind, level) {
		reset();
		ui.kind = kind;
		ui.level = level;
		ui.title = games.find((g) => g.id === kind).topics[level].replaceAll('\n', '');
		ui.tear = kind === 'exam' && level !== 1;
		app.setControls(controls);
		let world;
		if (kind === 'water') {
			const { bowls, water } = WATER[level];
			world = new World(makeMold({ span: 2.8, thickness: 1.1 }), { floor: 'catch', pos: [0, -1.35, 0], water });
			meter = { amounts: bowls.map(() => 0), spilled: 0 };
			dishes = mountBowls(scene, bowls);
		} else if (kind === 'order') {
			order = makeOrder(level);
			world = new World(order.source);
		} else world = makeExam(level);
		app.setWorld(world);
		if (ui.tear) app.setTool('tear');
		play();
		if (order) edit(true);
	}

	function edit(fresh = false) {
		app.openEditor({
			order,
			title: ui.title,
			onCommit(world) {
				app.setWorld(world);
				play();
			},
			onCancel() {
				if (fresh) menu();
				else nextTick(() => fit(true));
			},
		});
	}

	function play() {
		ui.phase = 'play';
		app.setControls(controls);
		app.onEvent = (event) => {
			if (meter && event.type === 'land') {
				const i = collect(WATER[ui.level].bowls, meter, event);
				if (i >= 0) dishes.splash(i, ...event.p);
			}
			if (ui.phase === 'play' && ui.tear && event.type === 'rip') submit();
		};
		app.onFrame = frame;
		app.focus('.gameExit');
		update();
		nextTick(() => {
			if (!app.active || app.mode !== 'game' || ui.phase !== 'play') return;
			if (order) thumbnail(root.querySelector('.gameExample'), order.target);
			fit();
		});
	}

	function frame(dt) {
		const animate = dishes?.update(meter.amounts, dt) || (scene.water.active && ui.phase === 'result');
		if (ui.phase === 'play' || ui.phase === 'settling') update();
		if (ui.phase !== 'settling') return animate;
		paused -= dt;
		if (paused <= 0 && !draining(app.world)) result();
		return true;
	}

	function gauge(b, i) {
		const amount = meter.amounts[i];
		return {
			label: 'ABC'[i],
			glaze: glazes[i],
			amount: amount.toFixed(1),
			goal: b.goal,
			tolerance: b.tolerance,
			...scale(amount, b.goal, b.tolerance),
		};
	}

	function update() {
		if (order || ui.tear) return;
		const { water: left, air } = app.world.totals();
		ui.left = left.toFixed(1);
		if (!meter) {
			ui.gauge = scale(left, 38, 1);
			return;
		}
		ui.spill = meter.spilled.toFixed(1);
		const { bowls } = WATER[ui.level];
		const over = bowls.findIndex((b, i) => meter.amounts[i] > b.goal + b.tolerance + 1e-10);
		const needed = bowls.reduce((sum, b, i) => sum + Math.max(0, b.goal - b.tolerance - meter.amounts[i]), 0);
		ui.hint =
			over >= 0 ? format.tooMuch({ bowl: 'ABC'[over] }) : left + air + 1e-10 < needed ? t.notEnough : t.holdAbove;
		ui.bowls = bowls.map(gauge);
	}

	function submit() {
		if (ui.phase !== 'play') return;
		app.input.cancel();
		app.tell('');
		if (order) {
			const pieces = app.world.pieces();
			if (pieces.length === 1) return send(pieces[0].id);
			ui.phase = 'select';
			ui.pieces = pieces;
			app.setControls({ play: false, locked: true });
			nextTick(() => {
				if (!app.active || app.mode !== 'game' || ui.phase !== 'select') return;
				for (const canvas of root.querySelectorAll('[data-piece] canvas')) thumbnail(canvas, submittedPart(app.world, +canvas.parentElement.dataset.piece));
			});
			app.focus('[data-piece]');
			return;
		}
		ui.phase = 'settling';
		app.setControls({ locked: true });
		paused = ui.tear ? 0.37 : 0;
		app.requestRender();
	}

	function send(id) {
		submitted = submittedPart(app.world, id);
		result();
	}

	function status(name) {
		return name ? t[name] : '';
	}

	function scores() {
		if (order) {
			const { pass, outline, relief, missing } = gradeOrder(order.target, submitted);
			let hint = '';
			if (missing?.length) {
				const { u, v, taps } = missing[0];
				const where = [
					[t.topLeft, t.topMiddle, t.topRight],
					[t.left, t.middle, t.right],
					[t.bottomLeft, t.bottomMiddle, t.bottomRight],
				][v < 0.33 ? 0 : v > 0.6 ? 2 : 1][u < 0.4 ? 0 : u > 0.6 ? 2 : 1];
				hint = (taps == null ? format.eraseMore : taps > 0 ? format.raiseMore : format.dentMore)({ where });
			} else if (!pass) hint = outline < OUTLINE ? t.matchOutline : t.checkWidth;
			return {
				pass,
				measures: [
					t.outlineScore + ' ' + percent(outline) + ' / ' + percent(OUTLINE),
					t.reliefScore + ' ' + percent(relief) + ' / ' + percent(RELIEF),
				],
				hint,
			};
		}
		if (meter) {
			const { pass, errors, status: labels } = gradeWater(ui.level, meter.amounts);
			const measures = errors.map(
				(e, i) => 'ABC'[i] + ' ' + meter.amounts[i].toFixed(2) + ' (' + diff(e) + ') mL ' + status(labels[i]),
			);
			let hint = t.spilled + ' ' + meter.spilled.toFixed(2) + ' mL';
			if (!pass) hint += '　' + (labels.includes('over') ? t.lastDrops : t.wetArea);
			return { pass, measures, hint };
		}
		const { pass, water, ratio, dry, intact, status: label } = gradeExam(ui.level, app.world);
		if (ui.level === 1) return {
				pass,
				measures: [water.toFixed(2) + ' mL (' + diff(water - 38) + ' mL) ' + status(label)],
				hint: pass ? '' : water > 38 ? t.squeezeMore : t.releaseSoon,
			};
		if (!dry) return { pass: false, measures: [], hint: t.twoPieces };
		const measures = [
			dry.map((d) => d.toFixed(2) + ' g').join(' / '),
			t.smaller + ' ' + ratio.toFixed(2) + '% ' + status(label),
		];
		let hint = ui.level === 2 ? (intact ? t.intact : t.torn) : '';
		if (!pass) hint +=
				(hint ? '　' : '') +
				(!intact && ui.level === 2 ? t.opposite : ratio < (ui.level === 0 ? 50 : 30) ? t.nearMiddle : t.nearEdge);
		return { pass, measures, hint };
	}

	function result() {
		Object.assign(ui, scores());
		if (ui.pass) solved.add(ui.kind + ui.level);
		ui.phase = 'result';
		app.setControls({ play: false, camera: true, locked: false });
		app.focus(ui.pass ? '.gameNext' : '.gameRetry');
		if (meter && scene.height <= 500) nextTick(() => fit(true));
		app.requestRender();
	}

	function fit(keep = false) {
		if (!app.active || app.mode !== 'game' || ui.phase === 'menu') return;
		const { width: w, height: h, camera } = scene;
		const { yaw, pitch } = scene.view;
		const small = w < 741,
			flat = h <= 500;
		const header = root.querySelector('.gameAim,.gameResult') ?? root.querySelector('.gameBar');
		const origin = scene.canvas.getBoundingClientRect();
		if (!header) return;
		const margin = header.getBoundingClientRect().bottom - origin.top;
		const foot = ui.phase === 'result' ? root.querySelector('.gameChoices') : app.root.querySelector('.tools');
		const b = foot.hidden ? h - 64 : foot.getBoundingClientRect().top - origin.top;
		const spanX = ui.kind === 'water' ? (ui.level === 0 ? 2.6 : 3.65) : order ? (small ? 2.25 : 2.66) : 2.79;
		const spanY = ui.kind === 'water' ? 2.72 : order ? 2.16 : 1.83;
		const lateral = ui.kind === 'water' && flat && w >= 510 && ui.phase !== 'result';
		const available = lateral ? h / 2 - 13 : Math.max(66, Math.min(h / 2 - margin - 7, b - h / 2 - 7));
		const f = (h * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
		const halfWidth = lateral
			? Math.max(100, w / 2 - header.getBoundingClientRect().right + origin.left - 6)
			: w * (small || flat ? 0.457 : 0.337);
		const frameDistance = Math.max((f * spanX) / halfWidth, (f * spanY) / available) + 0.72;
		const view = keep
			? { yaw, pitch, zoom: 1 }
			: {
					yaw: ui.kind === 'water' ? 0 : ui.tear ? 0 : 0.27,
					pitch: ui.kind === 'water' ? 1.34 : ui.tear ? 1.42 : 0.93,
					zoom: 1,
				};
		scene.restoreView({ view, frameDistance, customView: true, aspect: camera.aspect });
		app.requestRender();
	}

	app.onKey = (event) => {
		if (event.key !== 'Escape' || event.repeat) return;
		event.preventDefault();
		if (ui.phase === 'select') play();
		else if (ui.phase === 'menu') exit();
		else menu();
	};
	app.onResize = () => fit(true);
	menu();
	return ui;
}
