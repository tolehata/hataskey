// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { test, vi, expect, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { gravity, vibration, makeFeedback } from './feedback.js';
import { throwVelocity, assist, centerPieces } from './input.js';
import { World } from './physics.js';
import { makeMold } from './mold.js';

test('画面の回転とカメラの向きに沿って滑る。基準付近は静止', () => {
	const zero = [0, 0];
	for (const angle of [0, 90, 180, 270]) {
		const a = (angle * Math.PI) / 180;
		for (const dir of [1, -1]) {
			const tilt = [dir * 22 * Math.sin(a), dir * 22 * Math.cos(a)];
			const [x, y] = gravity(tilt, zero, angle, { yaw: 0, pitch: 0.75 });
			assert.ok(dir * x > 0.45 && Math.abs(y) < 0.01, JSON.stringify({ tilt, x, y }));
			const [u, v] = gravity(tilt, zero, angle, { yaw: Math.PI / 2, pitch: 0.75 });
			assert.ok(dir * v > 0.45 && Math.abs(u) < 0.01);
		}
	}
	const front = gravity([34, 2], [11, 2], 0, { yaw: 0, pitch: 0.65 });
	const back = gravity([34, 2], [11, 2], 0, { yaw: 0, pitch: -0.65 });
	assert.ok(front[1] < -0.4 && back[1] > 0.4);
	assert.ok(gravity([68, -14], [67.2, -15], 90, { yaw: 0.6, pitch: 1 }).every((x) => x === 0));
	assert.ok(gravity([-179, 4], [179, 4], 0, { yaw: 0, pitch: 0.7 }).every((x) => Math.abs(x) < 0.1));
});
test('振動はちぎった瞬間に二度。着地は速さ、湿り、重さを反映', () => {
	assert.equal(vibration({ type: 'drop' }), null);
	assert.equal(vibration({ type: 'rip' }).length, 3);
	assert.equal(vibration({ type: 'impact', speed: 2, wet: 0 }, 8), null);
	const impact = (speed, wet = 0, mass = 8) => vibration({ type: 'impact', speed, wet }, mass);
	assert.ok(impact(11) > impact(6) && impact(10, 0.8) > impact(10) && impact(10, 0, 3) < impact(10, 0, 25));
});
test('手を止めてから離す、ゆっくり運ぶ、画面外で離す時は投げない', () => {
	const hand = {
		p: [1, 0, 1],
		history: [
			{ p: [0, 0, 1], t: 20 },
			{ p: [0.6, 0, 1], t: 66 },
			{ p: [1, 0, 1], t: 93 },
		],
	};
	const v = throwVelocity(hand, 100, true);
	assert.ok(v[0] > 7 && v[2] > 1);
	assert.equal(throwVelocity(hand, 189, true), null);
	assert.equal(throwVelocity(hand, 95, false), null);
	assert.equal(throwVelocity({ ...hand, history: [{ p: [0.95, 0, 1], t: 20 }] }, 95, true), null);
});
const ortho = { project: ([x, y]) => ({ x: x * 100, y: -y * 100 }) };
test('片手で任意の位置をつかんで引く。向きと位置を変えて同じ切れ端からさらに分ける', () => {
	const world = new World(makeMold());

	function pull(u, v, dx, dy) {
		const id = world.at(u, v),
			c = world.cols[id];
		const support = assist(world, ortho, { id, layer: 2, u, v }, dx, dy);
		assert.ok(support);
		const { left, right, split } = support;
		assert.equal(world.cols[left].part, c.part);
		assert.equal(world.cols[right].part, c.part);
		world.grab(1, left);
		world.grab(2, right);
		world.grips.get(1).split = split;
		const p = world.position(right);
		world.move(2, [p[0] + dx * 0.015, p[1] - dy * 0.015, p[2]]);
		for (let i = 0; i < 6; i++) world.step(0.05);
		world.cancel();
		const cut = world.cuts.at(-1);
		assert.ok(Math.hypot(cut.x - (u - 0.5) * world.mold.sx, cut.y - (0.5 - v) * world.mold.sy) < 0.065);
		assert.ok((cut.dx * dx - cut.dy * dy) / Math.hypot(dx, dy) > 0.91);
	}

	pull(0.65, 0.47, 100, 0);
	assert.equal(world.pieces().length, 2);
	centerPieces(world);
	pull(0.35, 0.35, 0, -110);
	assert.equal(world.pieces().length, 3);
});
test('手元に戻すと、切れ端と水を保ったまま視野内に戻る', () => {
	const w = new World(makeMold());
	w.fill(36);
	w.tearBetween(w.cols[0], w.cols.at(-1));
	const totals = w.totals();
	for (const n of w.nodes) {
		n.x += 5;
		n.z += 2;
	}
	centerPieces(w);
	assert.deepEqual(w.totals(), totals);
	assert.equal(w.pieces().length, 2);
	assert.ok(w.nodes.every((n) => Math.abs(n.x) < 2.75 && n.x === n.px && n.z === n.pz));
});

// 端末の通知頻度と描画の刻みを分ける。実際の許可処理やブラウザの時計に依存しない。

afterEach(() => vi.unstubAllGlobals());

function sensors() {
	vi.stubGlobal('DeviceOrientationEvent', {});
	const app = {
		world: {
			sleeping: true,
			tilt: [0, 0],
			awake() {
				this.sleeping = false;
			},
		},
		controls: { play: true },
		scene: { view: { yaw: 0.43, pitch: 0.755 } },
		renders: 0,
		requestRender() {
			this.renders++;
		},
		active: true,
		copy: { measuring: 'measuring', tiltReady: 'ready', tiltLost: 'lost' },
		signal: new globalThis.AbortController().signal,
	};
	const feedback = makeFeedback(app);
	feedback.toggleTilt(true);
	const send = (gamma, beta = 30) =>
		globalThis.dispatchEvent(Object.assign(new globalThis.Event('deviceorientation'), { beta, gamma }));
	send(0);
	app.renders = 0;
	return { app, feedback, send };
}

test('基準から2.5度の傾きが続いても、静止した工房は描画を繰り返さない', () => {
	const { app, feedback, send } = sensors();
	for (const hz of [60, 90, 120]) {
		send(2.5);
		let moving;
		for (let n = 0; n < hz; n++) moving = feedback.step(1 / hz);
		assert.equal(moving, false, hz + 'Hzで描画が止まる');
		assert.deepEqual(app.world.tilt, [0, 0]);
		assert.equal(app.world.sleeping, true);
		app.renders = 0;
		send(2.5);
		assert.equal(app.renders, 0);
		send(3.1);
		for (let n = 0; n < hz; n++) feedback.step(1 / hz);
		assert.equal(app.world.sleeping, false, '小さくても有効な力は平滑化に残る');
		send(0);
		for (let n = 0; n < hz; n++) feedback.step(1 / hz);
		assert.deepEqual(app.world.tilt, [0, 0]);
		app.world.sleeping = true;
	}
	feedback.pause();
});
test('物理を止めた別画面では角度の通知で描画を予約しない', () => {
	const { app, feedback, send } = sensors();
	app.controls.play = false;
	for (let i = 1; i <= 50; i++) {
		send(i);
		feedback.step(1 / 60);
	}
	assert.equal(app.renders, 0);
	assert.deepEqual(app.world.tilt, [0, 0]);
	feedback.pause();
});
test('一度傾けた後にデータが無効になったら直ちに力を解除する', () => {
	const { app, feedback, send } = sensors();
	send(21);
	feedback.step(1 / 60);
	assert.ok(app.world.tilt[0] > 0.08);
	send(null);
	assert.deepEqual(app.world.tilt, [0, 0]);
	assert.equal(feedback.tilt, false);
	assert.equal(feedback.tiltStatus, 'lost');
	send(23);
	feedback.step(1 / 60);
	assert.deepEqual(app.world.tilt, [0, 0]);
	feedback.pause();
});

test('許可を待つうちに工房を離れたら、許可が下りても傾きの測定を再開しない', async () => {
	const { app, feedback, send } = sensors();
	feedback.pause();
	let allow;
	vi.stubGlobal('DeviceOrientationEvent', {
		requestPermission: () =>
			new Promise((resolve) => {
				allow = resolve;
			}),
	});
	const request = feedback.toggleTilt(true);
	feedback.pause();
	allow('granted');
	await request;
	send(0);
	send(30);
	feedback.step(0.1);
	assert.deepEqual(app.world.tilt, [0, 0]);
	assert.equal(feedback.tilt, false);
});

test('操作を中断した工房では、次に触れるまで衝撃や裂け目で振動しない', () => {
	const vibrate = vi.fn(() => true);
	vi.stubGlobal('navigator', { vibrate });
	const { feedback } = sensors();
	feedback.toggleBuzz(true);
	feedback.pause();
	vibrate.mockClear();
	feedback.emit({ type: 'rip' });
	expect(vibrate).not.toHaveBeenCalled();
	feedback.unlock();
	feedback.emit({ type: 'rip' });
	expect(vibrate).toHaveBeenCalledWith([18, 34, 26]);
	feedback.pause();
});

test('切れ端の端で着地しても、接触した片の質量と所属を伝える', () => {
	const w = new World(makeMold());
	w.tearBetween(w.cols[0], w.cols.at(-1));
	const pieces = w.pieces();
	expect(pieces).toHaveLength(2);
	const [piece, other] = pieces;
	const tip = w.nodes[w.cols[piece.cols[0]].n];
	// もう一方の重心の真下に端だけを落とす。
	tip.x = tip.px = other.center[0];
	tip.y = tip.py = other.center[1];
	tip.z = 0.02;
	tip.pz = 0.12;
	w.advance(1 / 120);
	const hit = w.events.find(event => event.type === 'impact');
	expect(hit).toMatchObject({ part: piece.id, mass: piece.mass });
});

test('着地の直後でもちぎった瞬間に二度振動し、連打は抑える', () => {
	const vibrate = vi.fn(() => true);
	vi.stubGlobal('navigator', { vibrate });
	const { app, feedback } = sensors();
	app.world = new World(makeMold());
	feedback.toggleBuzz(true);
	feedback.unlock();
	const hit = { type: 'impact', speed: 9, wet: 0, mass: 2, p: [0, 0, 0] };
	feedback.emit(hit);
	feedback.emit(hit);
	feedback.emit({ type: 'rip' });
	feedback.emit({ type: 'rip' });
	feedback.emit(hit);
	expect(vibrate.mock.calls).toEqual([[15], [[18, 34, 26]]]);
});
