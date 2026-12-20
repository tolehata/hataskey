/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// compileAsync は最初の await より前に描画リストを確定する。
// 非表示の親と対象だけを一時的に開き、光源とシーンの状態は実際の描画と同じに保つ。
function compileOne(scene, mesh, compile) {
	const opened = [];
	const masked = [];
	const culling = mesh.frustumCulled;
	try {
		for (let node = mesh; node && node !== scene; node = node.parent) {
			if (node.visible) continue;
			opened.push(node);
			node.visible = true;
		}
		mesh.frustumCulled = false;
		scene.traverseVisible(obj => {
			if (obj === mesh || !(obj.isMesh || obj.isPoints || obj.isLine || obj.isSprite)) return;
			masked.push([obj, obj.layers.mask]);
			obj.layers.mask = 0;
		});
		return compile();
	} finally {
		mesh.frustumCulled = culling;
		for (const obj of opened) obj.visible = false;
		for (const [obj, mask] of masked) obj.layers.mask = mask;
	}
}

// 周回開始から約30秒で通りが見える。扉を開く処理には何も足さず、
// その手前の静かな区間だけで、前のリンクが済んでから次の一つを送る。
export function createTourPreparation(scene, compile, meshes) {
	let wait = 700;
	let pending = false;
	let done = false;
	const stop = () => { done = true; };
	return (dt, viewMs) => {
		if (done || pending || viewMs == null || viewMs > 24000) return;
		wait -= dt;
		if (wait > 0) return;
		wait = 420;
		try {
			const entry = meshes.next();
			if (entry.done) return stop();
			// 毛並みや骨格を作る途中は、GPUへの送信と重ねず次のコマに譲る。
			if (!entry.value) {
				wait = 45;
				return;
			}
			if (!compile) return;
			pending = true;
			Promise.resolve(compileOne(scene, entry.value, compile)).then(() => { pending = false; }, stop);
		} catch {
			// 先読みは任意。失敗したら通常どおり各メッシュを初めて描くときに準備する。
			stop();
		}
	};
}
