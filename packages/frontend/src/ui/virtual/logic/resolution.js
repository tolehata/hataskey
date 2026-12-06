/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 3D を描く解像度。端末のピクセル比をそのまま掛けず、画素の数に上限を設ける。
// 画質の段階の「解像度」（低 0.6・中 0.8・高 1）と、利用者の「解像度」の項目は、この上限に対する割合。
// 大きな画面（4.5K など）では上限が効き、スマホのような小さな画面では今までどおりピクセル比で決まる。

/** 3D を描く画素の数の上限（2560×1440 相当） */
export const PIXEL_BUDGET = 3_700_000;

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
