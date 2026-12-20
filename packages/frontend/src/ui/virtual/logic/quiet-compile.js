/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 裏でのコンパイル（renderer.compileAsync）を、ふだんのコマの描き込みとぶつけないための包み。three も DOM も使わない。
// three r180 の compileAsync は、コンパイルする物の updateBefore（後処理の途中の描き込み・影の描き込み）を
// コンパイルのモードのまま走らせる。そこで作り始めた描き込みの設定（パイプライン）は、出来上がるまで中身が空のまま
// ふだんのコマと共有されるので、出来上がる前のコマが「設定なし」で描いてしまう
// （WebGPU では "No pipeline set" で 1 コマ捨てられ、前の設定があったときは setPipeline(undefined) の TypeError）。

/**
 * fn を呼ぶ間（compileAsync の同期の部分）だけ、updateBefore を止める。
 * 途中の描き込みは、次のふだんのコマで同期で組まれる。止めるのは呼んでいる間だけで、fn の Promise は待たない。
 * @template T
 * @param {{ _nodes?: { updateBefore?: Function } }} renderer
 * @param {() => T} fn
 * @returns {T}
 */
export function compileQuietly(renderer, fn) {
	const nodes = renderer?._nodes;
	if (!nodes || typeof nodes.updateBefore !== 'function') return fn();
	const own = Object.hasOwn(nodes, 'updateBefore');
	const was = nodes.updateBefore;
	nodes.updateBefore = () => {};
	try {
		return fn();
	} finally {
		if (own) nodes.updateBefore = was;
		else delete nodes.updateBefore;
	}
}

/**
 * 景色を描き込む途中の描き先（PassNode）を、裏でコンパイルする。
 * three r180 の PassNode.compileAsync は、コンパイルが終わるまで描き手の描き先をその描き先に差し替えたままにする。
 * その間のふだんのコマは画面ではなくそこへ、作りかけの設定で描かれてしまう（画質を切り替えた直後にコマが画面に届かない）。
 * ここでは差し替えを compileAsync の同期の部分だけにして、すぐ元へ戻す（描き先は呼んだときに読み取られる）。
 * @param {{ getRenderTarget(): unknown, setRenderTarget(t: unknown): void, getMRT(): unknown, setMRT(m: unknown): void, compileAsync(scene: unknown, camera: unknown): Promise<void>, _nodes?: object }} renderer
 * @param {{ renderTarget: unknown, scene: unknown, camera: unknown, getMRT(): unknown }} pass
 * @returns {Promise<void>}
 */
export function compilePassQuietly(renderer, pass) {
	const target = renderer.getRenderTarget();
	const mrt = renderer.getMRT();
	renderer.setRenderTarget(pass.renderTarget);
	renderer.setMRT(pass.getMRT());
	try {
		return compileQuietly(renderer, () => renderer.compileAsync(pass.scene, pass.camera));
	} finally {
		renderer.setRenderTarget(target);
		renderer.setMRT(mrt);
	}
}

// 分割した準備の送信と完了待ちを分ける。次のグループを組んでいる間の失敗もここで受け取り、
// 他のパイプラインが完了する前に素材を解放しない。
export function createCompileQueue() {
	const jobs = [];
	return {
		add(job) {
			jobs.push(Promise.resolve(job).then(() => null, err => ({ err })));
		},
		async finish() {
			const failure = (await Promise.all(jobs)).find(Boolean);
			if (failure) throw failure.err;
		},
	};
}
