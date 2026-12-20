/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';

// three r180 の compileAsync は直前に描いたカメラの視錐台を使う。到着時の視野で判定し直す。
// 同期で描画リストを取る間だけ差し替え、次のコマや鏡像の準備に持ち越さない。
export function compileView(scene, camera, compile, select = null) {
	camera.updateWorldMatrix(true, false);
	scene.updateMatrixWorld();
	const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
	const view = new THREE.Frustum().setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
	const included = [];
	const excluded = [];
	try {
		scene.traverseVisible(obj => {
			if (!obj.layers.test(camera.layers)) return;
			if (!obj.isMesh && !obj.isPoints && !obj.isLine && !obj.isSprite) return;
			const visible = !obj.frustumCulled || (obj.isSprite ? view.intersectsSprite(obj, camera) : view.intersectsObject(obj));
			if (visible && (!select || select(obj))) {
				if (!obj.frustumCulled) return;
				included.push(obj);
				obj.frustumCulled = false;
			} else {
				// 親が視野外でも子の位置は別。visible は変えない。
				excluded.push([obj, obj.layers.mask]);
				obj.layers.mask = 0;
			}
		});
		return compile();
	} finally {
		for (const obj of included) obj.frustumCulled = true;
		for (const [obj, mask] of excluded) obj.layers.mask = mask;
	}
}

// compileAsync のシェーダー生成は同期処理。数個ずつ送信し、GPU の完了待ちは最後にまとめる。
// 再描画の前に compileView が視野とレイヤーを毎回復元していること。
export async function compileInBatches(compile, pending, step, batch = 10) {
	if (!Number.isInteger(batch) || batch < 1) throw new RangeError('Invalid compile batch size');
	let start = 0;
	let count;
	do {
		count = 0;
		const job = compile(() => {
			const i = count++;
			return start <= i && i < start + batch;
		});
		if (job) pending.add(job);
		start += batch;
		await step(Math.min(1, start / Math.max(count, 1)));
	} while (start < count);
}
