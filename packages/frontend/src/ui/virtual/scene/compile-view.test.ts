/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { createCompileQueue } from '../logic/quiet-compile.js';
import { compileInBatches, compileView } from './compile-view.js';

test('分割数が不正な場合は準備がループする前に止める', async () => {
	await assert.rejects(compileInBatches(() => null, createCompileQueue(), async () => {}, 0), RangeError);
});

test('書斎と並行して街を準備する際、視野内の最後の端数まで重複せずに送る', async () => {
	const batches: number[][] = [];
	const progress: number[] = [];
	const queue = createCompileQueue();
	const submit = (select: () => boolean) => {
		batches.push([1, 2, 3, 4, 5, 6, 7].filter(select));
		return Promise.resolve();
	};
	await compileInBatches(submit, queue, async (value: number) => { progress.push(value); }, 3);
	await queue.finish();
	assert.deepEqual(batches, [[1, 2, 3], [4, 5, 6], [7]]);
	assert.deepEqual(progress, [3 / 7, 6 / 7, 1]);
});

test.each([false, true])('到着時の視野だけを準備し、描画対象を直ちに戻す（例外 %s）', fail => {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
	const geometry = new THREE.BoxGeometry();
	const material = new THREE.MeshBasicMaterial();
	const parent = new THREE.Mesh(geometry, material);
	const child = new THREE.Mesh(geometry, material);
	const hidden = new THREE.Mesh(geometry, material);
	parent.layers.enable(3);
	const original = parent.layers.mask;
	parent.position.set(25, 0, -5);
	child.position.set(-25, 0, 0);
	parent.add(child);
	hidden.visible = false;
	scene.add(parent, hidden);
	const pending = Promise.resolve();
	const compile = () => compileView(scene, camera, () => {
		assert.equal(parent.layers.mask, 0);
		assert.ok(parent.visible);
		assert.equal(child.frustumCulled, false);
		assert.equal(hidden.frustumCulled, true);
		if (fail) throw new Error('aborted');
		return pending;
	});
	if (fail) assert.throws(compile, /aborted/);
	else assert.equal(compile(), pending);
	assert.equal(parent.layers.mask, original);
	assert.ok(parent.frustumCulled && child.frustumCulled);
	assert.equal(hidden.visible, false);
	geometry.dispose();
	material.dispose();
});
