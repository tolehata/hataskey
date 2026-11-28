/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。横長は PC、縦長はスマホの画面の骨組み（論理座標）。

export type Orientation = 'landscape' | 'portrait';
export type Rect = { x: number; y: number; w: number; h: number };
export type FilmLayout = {
	orientation: Orientation;
	width: number;
	height: number;
	/** 横長：上の見出し。縦長：文字だけのタイトル */
	shell: Rect;
	/** アプリの中身が入る場所 */
	content: Rect;
	/** 縦長だけ：下のナビ（Today・Apps・＋・Hatady・HataFeed） */
	nav: Rect | null;
	/** 横長だけ：見出しの中のアプリタブ（Hatask・Hatady・HataFeed） */
	tabs: Rect | null;
};

const LANDSCAPE: FilmLayout = {
	orientation: 'landscape', width: 1920, height: 1080,
	shell: { x: 48, y: 32, w: 1824, h: 92 },
	content: { x: 48, y: 152, w: 1824, h: 880 },
	nav: null,
	tabs: { x: 640, y: 48, w: 640, h: 60 },
};

const PORTRAIT: FilmLayout = {
	orientation: 'portrait', width: 1080, height: 1920,
	shell: { x: 56, y: 56, w: 968, h: 150 },
	content: { x: 56, y: 236, w: 968, h: 1424 },
	nav: { x: 40, y: 1708, w: 1000, h: 168 },
	tabs: null,
};

export function filmLayout(orientation: Orientation): FilmLayout {
	return orientation === 'landscape' ? LANDSCAPE : PORTRAIT;
}

/** アプリの番号（filmState の app：0=Hatask・1=HataFeed・2=Hatady）を、タブやナビの並び順の位置へ。 */
export function appSlot(app: number): number {
	// 並びは Hatask・Hatady・HataFeed。HataFeed（1）は右端、Hatady（2）は真ん中。
	const slots = [0, 2, 1];
	const i = Math.floor(Math.min(2, Math.max(0, app)));
	const f = Math.min(2, Math.max(0, app)) - i;
	return i >= 2 ? slots[2] : slots[i] + (slots[i + 1] - slots[i]) * f;
}
