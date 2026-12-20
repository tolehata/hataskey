// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import * as T from 'three';
import { WATER } from './games.js';
import { mountBowls } from './bowls.js';

test('器の内径と着水位置が判定に合い、終了時に共有の影と器ごとの刻印を解放する', () => {
	const studio = { scene: new T.Scene(), bench: { floor: { visible: true }, castLight: new T.Texture() } };
	const labels = [];
	const canvas = vi.spyOn(globalThis.HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		fillText(text) {
			labels.push(text);
		},
	});
	const { bowls } = WATER[2];
	try {
		const set = mountBowls(studio, bowls);
		const [group] = studio.scene.children;
		const resources = new Set();
		for (const mesh of group.children) {
			resources.add(mesh.geometry);
			resources.add(mesh.material);
			const stamp = mesh.material.uniforms.stamp;
			if (stamp) resources.add(stamp.value);
		}
		assert.equal(resources.size, 9);
		for (const item of resources) item.addEventListener('dispose', () => resources.delete(item));
		assert.deepEqual(labels, ['A', '4 mL', 'B', '6 mL', 'C', '3 mL']);
		const b = bowls[2],
			vessel = group.children[4];
		assert.equal(vessel.scale.x, b.r);
		assert.equal(vessel.position.y, b.y);
		assert.equal(vessel.position.x, b.x);
		set.splash(2, b.x + b.r * 0.5, b.y);
		assert.ok(set.update([0, 0, 1.5], 0.1));
		const { splash, amount } = vessel.material.uniforms;
		assert.ok(Math.abs(splash.value.x - 0.5) < 1e-6);
		assert.equal(amount.value, 0.5);
		assert.equal(set.update([0, 0, 1.5], 0.8), false);
		set.dispose();
		assert.equal(studio.scene.children.length, 0);
		assert.equal(resources.size, 0);
	} finally {
		canvas.mockRestore();
		studio.bench.castLight.dispose();
	}
});
