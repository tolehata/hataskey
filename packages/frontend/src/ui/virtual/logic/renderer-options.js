/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 描き手（three の WebGPURenderer）の作り方。three も DOM も使わない。
//
// WebGPU のない所（http で開いた Safari など。安全な文脈でないと navigator.gpu がない）は WebGL2 で描く。
// three r180 の WebGL2 の描き手は、antialias のとき canvas そのもの（既定の描き先）も 4 倍のサンプル（MSAA）と深さで作る。
// ところが景色は、トーンマッピングのためにいつも内側の描き先（これも MSAA）に描き、最後に全画面の 1 枚で canvas へ写すだけなので、
// canvas の MSAA は絵に効かないまま、毎コマ 4 倍の色・深さの書き込みと解決の帯域だけを食う（2026-12-10）。
// そこで WebGL2 になると分かっているときは canvas を MSAA なしで作り、内側の描き先の MSAA（renderer.samples）は init のあとで 4 に戻す。
// 内側の描き先は最初に描くときに作られ、renderer.samples をそのとき読むので、絵の滑らかさは今までと同じ。
// canvas にじかに重ねるのは、お知らせの霧散する粒（dissolve-fx.js の renderOverlay）だけ。粒はほどけるとすぐ縁のぼけた丸に変わるので、
// MSAA がなくて縁が立つのは、敷きつめた四角が離れ始める一瞬だけになる。
// WebGPU があるときは今までどおり（WebGPU の描き手は init のときに canvas の描き先を renderer.samples で作るので、あとから変えない）。

/** 内側の描き先の MSAA のサンプル数（antialias: true の既定と同じ） */
export const SCENE_SAMPLES = 4;

/**
 * @param {boolean} hasWebGPU navigator.gpu があるか
 * @param {boolean} mobile タッチ端末では表示密度と画面効果で縁をならし、色と深度の4重書き込みを避ける。
 * @returns {{ antialias: boolean, samplesAfterInit: number | null }} samplesAfterInit が null でなければ、init のあとで renderer.samples に入れる
 */
export function rendererOptions(hasWebGPU, mobile = false) {
	if (mobile) return { antialias: false, samplesAfterInit: null };
	return hasWebGPU ? { antialias: true, samplesAfterInit: null } : { antialias: false, samplesAfterInit: SCENE_SAMPLES };
}
