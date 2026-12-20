// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import * as T from 'three';
import { test } from 'vitest';
import { bench } from './bench.js';
import { lens } from './lens.js';
import { reflection } from './daylight.js';
import { StudioScene } from './scene.js';

function fixture() {
	const workbench = bench();
	const flare = lens(workbench);
	const scene = Object.create(StudioScene.prototype);
	scene.bench = workbench;
	scene.camera = new T.PerspectiveCamera(24, 1, 0.07, 130);
	return {
		scene,
		flare,
		uniforms: flare.mesh.material.uniforms,
		dispose() {
			flare.dispose();
			workbench.dispose();
		},
	};
}

test('縦横比・視点・倍率によらず主光源の白い芯を画面外に置き、遮蔽は実際の反射点から求める', () => {
	const { scene, flare, uniforms, dispose } = fixture();
	const actual = new T.Vector3();
	const radius = flare.mesh.geometry.attributes.placement.getY(0);
	for (const aspect of [0.2, 390 / 844, 1, 1.6, 32 / 9, 6]) {
		scene.camera.aspect = aspect;
		scene.resetView();
		for (const zoom of [0.45, 1, 2.3]) {
			let visible = 0;
			for (const yaw of [-3, -0.3, 0.43, 0.6, 0.645, 0.7, 0.8, 1.17, Math.PI]) {
				for (const pitch of [-0.7, 0.12, 0.49, 0.61, 0.755, 0.92, 1.3]) {
					scene.view = { yaw, pitch, zoom };
					flare.update(scene.camera, true);
					const power = reflection(scene.camera, actual);
					assert.equal(uniforms.intensity.value, power);
					assert.equal(flare.mesh.visible, power > 0.001);
					if (!flare.mesh.visible) continue;
					visible++;
					assert.ok(uniforms.glint.value.distanceTo(actual) < 1e-9);
					const projected = actual.clone().project(scene.camera);
					const origin = uniforms.flareOrigin.value;
					assert.ok(Math.abs(origin.x - projected.x * aspect) < 1e-8);
					// 画面半高を単位にする。白い芯の減衰後まで上端から離す。
					assert.ok(origin.y - 1 >= 0.14 * radius * Math.min(1, 0.48 + 0.52 * aspect));
				}
			}
			assert.ok(visible > 0);
		}
	}
	flare.update(scene.camera, false);
	assert.equal(flare.mesh.visible, false);
	assert.equal(uniforms.intensity.value, 0);
	dispose();
});

test('反射点が光軸を横切る瞬間も光源の投影は左右や上下に飛ばない', () => {
	const { scene, flare, uniforms, dispose } = fixture();
	scene.resetView();
	for (const delta of [
		[1, 0],
		[0, 1],
		[1, -1],
	]) {
		let previous;
		for (const sign of [-1, 0, 1]) {
			scene.view = { yaw: 0.645 + sign * delta[0] * 1e-6, pitch: 0.61 + sign * delta[1] * 1e-6, zoom: 1 };
			flare.update(scene.camera, true);
			assert.ok(flare.mesh.visible);
			const point = uniforms.flareOrigin.value;
			if (previous) assert.ok(previous.distanceTo(point) < 0.00001);
			previous = point.clone();
		}
	}
	dispose();
});
