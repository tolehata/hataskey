/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 3D を描く解像度。端末のピクセル比をそのまま掛けず、画素の数に上限を設ける。
// 画質の段階の「解像度」（低 0.6・中 0.8・高 1）と、利用者の「解像度」の項目は、この上限に対する割合。
// 大きな画面（4.5K など）では上限が効き、スマホのような小さな画面では今までどおりピクセル比で決まる。

/** 3D を描く画素の数の上限（2560×1440 相当） */
export const PIXEL_BUDGET = 3_700_000;

// 推奨の中画質は最大約64万画素、低は36万画素。文字とボタンは常に端末本来の解像度。
// 手動の解像度や画質指定は従来の上限を使う。
export function scenePixelBudget(mobile, auto) {
	return mobile && auto ? 1_000_000 : PIXEL_BUDGET;
}

/**
 * 3D を描くピクセル比
 * @param {{ cssW: number, cssH: number, dpr: number, budgetPx: number, scale?: number }} o
 *   dpr は端末のピクセル比（呼ぶ側で 2 までに抑える）、scale は段階・利用者・自動調整の割合を掛けたもの
 * @returns {number}
 */
export function renderPixelRatio({ cssW, cssH, dpr, budgetPx, scale = 1 }) {
	const area = Math.max(1, cssW * cssH);
	return Math.min(dpr, Math.sqrt(budgetPx / area)) * scale;
}

/**
 * 同じ大きさで canvas を再設定すると、描画してあった絵まで消える。
 * 幅・高さ・画素比をまとめて一度だけ確定し、縦横切替中の 0px は待つ。
 * @param {{setDrawingBufferSize(width: number, height: number, ratio: number): void}} renderer
 */
export function createBufferSizer(renderer) {
	let width = 0, height = 0, ratio = 0;
	return (w, h, scale) => {
		if (!(w >= 1 && h >= 1 && scale > 0) || !Number.isFinite(w + h + scale)) return false;
		if (w !== width || h !== height || scale !== ratio) {
			renderer.setDrawingBufferSize(w, h, scale);
			width = w;
			height = h;
			ratio = scale;
		}
		return true;
	};
}
