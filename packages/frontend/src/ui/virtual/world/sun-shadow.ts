/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 日（夜は月）の光の影の細かさを、起動のあとで替える。
 * scene/sky.js は作るときに 1 度だけ shadow.mapSize に入れるので、画質を替えても効かなかった。
 *
 * 手順は 2 つ（どちらも必要）：
 * 1. applySunShadowSize：mapSize を書き換えて needsUpdate を立てる。three r180（WebGPU）の ShadowNode は、影を描くたびに
 *    shadowMap.setSize(shadow.mapSize…) を呼び、描き先の大きさが違えば RenderTarget を dispose して GPU のテクスチャを作り直す。
 *    （shadow.map の dispose・null にするのは WebGL 流で、ここでは要らない）
 * 2. refreshShadowReceivers：影を受ける物の bind group を作り直させる。
 *    three の NodeMaterialObserver.needsRefresh は、同じ材質の組み方（NodeBuilderState）を共有する物の間で renderId を 1 つしか持たず、
 *    1 コマに 1 つ目の物だけが bindings を更新する（2 つ目からは、動いたか・ジオメトリが替わったときだけ更新する）。
 *    影の絵は物ごとの bind group に入っているので、2 つ目以降の bind group が壊れた古いテクスチャを指したまま残り、
 *    毎コマ「Destroyed texture … used in a submit」で提出が無効になって、景色が止まる・黒くなる。
 *    ジオメトリの drawRange.count を、描く範囲は同じ別の値（Infinity ⇄ 0x7fffffff）に替えると、
 *    NodeMaterialObserver.equals が「ジオメトリが替わった」と見なし、その物の bindings が更新される（作り直し・再コンパイルも要らない）。
 * 描き込みは world.js の描き込みの守り（world/render-guard.ts）の中で行われるので、ここでは描き手に触れない。
 */
export interface SunShadowLight {
	shadow: {
		mapSize: { x: number; y: number; set(x: number, y: number): unknown };
		needsUpdate: boolean;
	};
}

/** 細かさを替えて、次の描き直しで効くようにする。替えたら true（同じ・正の数でない・光がないときは何もしない） */
export function applySunShadowSize(light: SunShadowLight | null | undefined, size: number): boolean {
	if (!light || !Number.isFinite(size) || size <= 0) return false;
	const { shadow } = light;
	if (shadow.mapSize.x === size && shadow.mapSize.y === size) return false;
	shadow.mapSize.set(size, size);
	shadow.needsUpdate = true;
	return true;
}

/** drawRange.count の「全部描く」の別の書き方（描く数は three が頂点の数に切り詰めるので、どちらも同じ絵になる） */
const FULL_COUNT_ALT = 0x7fffffff;

export interface ReceiverRoot {
	traverse(callback: (object: { geometry?: { drawRange: { start: number; count: number } } }) => void): void;
}

/**
 * 影の絵を持つ物の bindings を、次のコマで全部更新させる（上の 2.）。替えたジオメトリの数を返す。
 * 全部描く範囲（start が 0 で、count が Infinity か 0x7fffffff）のジオメトリだけ、2 つの書き方を入れ替える。一部だけ描く物には触れない。
 * 同じジオメトリを使う物は、1 つとして数える（どの物も、自分が覚えた count と見比べるので、全部が更新される）
 */
export function refreshShadowReceivers(root: ReceiverRoot): number {
	const seen = new Set<object>();
	let count = 0;
	root.traverse(object => {
		const geometry = object.geometry;
		if (!geometry || seen.has(geometry)) return;
		seen.add(geometry);
		const range = geometry.drawRange;
		if (range.start !== 0) return;
		if (range.count === Infinity) range.count = FULL_COUNT_ALT;
		else if (range.count === FULL_COUNT_ALT) range.count = Infinity;
		else return;
		count++;
	});
	return count;
}
