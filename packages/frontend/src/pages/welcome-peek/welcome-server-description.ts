/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ログインの画面のサーバーの説明を、長いときだけ縮めてフェードさせるための計算

export type DescriptionMetrics = { fullHeight: number; lineHeight: number };

// 伸び縮みの速さと緩みは、スマホの紹介の ⌃ が回る動きにそろえる
export const DESCRIPTION_MOTION = { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' } as const;

export function readDescriptionMetrics(element: HTMLElement): DescriptionMetrics {
	const style = getComputedStyle(element);
	const value = parseFloat(style.lineHeight);
	const fontSize = parseFloat(style.fontSize);
	// 行の高さが数だけ（1.75 など）で返るときは字の大きさを掛け、normal は 1.2 倍とみなす
	const lineHeight = style.lineHeight.endsWith('px') ? value : Number.isFinite(value) ? value * fontSize : fontSize * 1.2;
	return { fullHeight: element.scrollHeight, lineHeight };
}

// lines 行に縮める。slack 行までのはみ出しは縮めず全文を出す（1、2 行のために展開のボタンを出さない）
export function isDescriptionCollapsible({ fullHeight, lineHeight }: DescriptionMetrics, lines: number, slack: number): boolean {
	if (!Number.isFinite(lineHeight) || lineHeight <= 0 || !Number.isFinite(fullHeight)) return false;
	// 行の箱の端数で 1px ほど高く測れることがある
	return fullHeight > lineHeight * (lines + slack) + 1;
}

export function collapsedDescriptionHeight(lineHeight: number, lines: number): number {
	return lineHeight * lines;
}
