// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test } from 'vitest';
import assert from 'node:assert/strict';

import * as T from 'three';
import { sunSlope, reflection, shadowPoint, windowLight } from './daylight.js';

test('窓枠と影と反射は同じ太陽を指す。光線に沿っても窓の透過率は変わらない', () => {
	const p = new T.Vector3(),
		q = new T.Vector2();
	let direct = 0,
		shade = 0,
		soft = 0;
	for (let i = -70; i <= 70; i++) {
		p.set(i / 10, 0.1, 0);
		const light = windowLight(p.x, p.y);
		assert.ok(light >= 0 && light <= 1);
		if (light > 0.96) direct++;
		else if (light < 0.08) shade++;
		else soft++;
		p.addScaledVector(sunSlope, 1.2);
		shadowPoint(p, false, q);
		assert.ok(Math.abs(windowLight(q.x, q.y) - light) < 1e-6);
		assert.ok(Math.abs(q.x - i / 10) < 1e-6 && Math.abs(q.y - 0.1) < 1e-6);
	}
	assert.ok(Math.min(direct, shade, soft) > 0);
});

test('鏡面上の太陽は初期画角の左奥。向きと距離に応じて連続的に動き、逆光を外れると消える', () => {
	const c = new T.PerspectiveCamera(24, 1.6, 0.07, 130),
		glint = new T.Vector3();

	function view(yaw, pitch = 0.755, distance = 13.47) {
		c.position.set(Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch));
		c.position.multiplyScalar(distance);
		c.position.z += 0.59;
		c.up.set(0, 0, 1);
		c.lookAt(0, 0, 0.59);
		c.updateMatrixWorld();
		return reflection(c, glint);
	}

	assert.ok(view(0.43) > 0.1);
	const first = glint.clone(),
		screen = glint.clone().project(c);
	assert.ok(screen.x < -0.28 && screen.x > -0.92 && screen.y > 0.29 && screen.y < 0.95);
	assert.ok(view(0.43 + 0.0001) > 0.1 && glint.distanceTo(first) < 0.003);
	assert.ok(view(0.43, 0.755, 10) > 0.1 && glint.distanceTo(first) > 0.65);
	assert.equal(view(0.43 + Math.PI), 0);
	assert.equal(view(0.43, -0.51), 0);
});
test('スポンジが光源側とカメラ側のどちらに割り込んでも、遮蔽が反射点に重なる', () => {
	const glint = new T.Vector3(-0.9, 0.7, 0);
	for (const reverse of [true, false]) {
		const block = glint.clone().addScaledVector(sunSlope, reverse ? -1 : 1);
		block.z = 1;
		const q = new T.Vector2();
		shadowPoint(block, reverse, q);
		assert.ok(Math.hypot(q.x - glint.x, q.y - glint.y) < 1e-6);
		shadowPoint(block, !reverse, q);
		assert.ok(Math.hypot(q.x - glint.x, q.y - glint.y) > 1);
	}
});
