/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI のガラス面（ノートのカードなど）の濃さを <html> の CSS 変数に書く。
// --htk-glass-card-opacity は設定（simpleUi.glassUiCardOpacity）そのまま。
// --htk-bambu-card-opacity は「透き通るガラス」の竹林の上で使う濃さ。絵の上では薄いカードだと
// 本文やボタンの字が竹や空の色に沈むので、設定がこれより薄くても下限までは濃くする（ui/simple.vue が読む）。

/** 竹林の上のカードの濃さの下限（%）。実画面で、本文の字と地の明るさの比がテーマ本来の 9 割ほどになる濃さ */
export const BAMBU_CARD_OPACITY_FLOOR = 78;

export function normalizeGlassCardOpacity(value: unknown): number {
	const raw = typeof value === 'number' ? value : Number(value);
	return Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 55;
}

export function applyGlassCardOpacity(value: unknown, el: HTMLElement = window.document.documentElement): number {
	const opacity = normalizeGlassCardOpacity(value);
	el.style.setProperty('--htk-glass-card-opacity', `${opacity}%`);
	el.style.setProperty('--htk-bambu-card-opacity', `${Math.max(opacity, BAMBU_CARD_OPACITY_FLOOR)}%`);
	return opacity;
}
