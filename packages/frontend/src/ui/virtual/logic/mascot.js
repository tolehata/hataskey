/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// マスコット専用の椅子。three も DOM も使わない。
// 本物のマスコットは、利用者が設定した立ち絵（表情ごとの画像）。Hataskey UI V では、浮かべる代わりに
// 火の手前の小さな椅子に座らせる。立ち絵は 2D なので、座面より下を切って、ひざ掛けで切り口を隠す。
// モックでは、見本（ハタキュ）か、手元の画像を選んで座らせる。

const KEY = 'campfire-mock:mascot';

/**
 * 椅子の場所（火の手前・左）。大きさ（scale）はラウンジチェアに対する割合。
 * 前（−z）は、face の点（カメラより少し火の側）を向く。縦向きの画面でも見える幅に収める
 */
export const MASCOT_SEAT = Object.freeze({ x: -0.58, z: 0.62, scale: 0.62, faceX: 0.3, faceZ: 2.8 });

/** 座面から頭のてっぺんまでの高さ（m） */
export const MASCOT_HEIGHT = 0.44;

/** 椅子の向き（y 軸の回転）。前が face の点を向く */
export function mascotChairYaw(seat = MASCOT_SEAT) {
	return Math.atan2(seat.x - seat.faceX, seat.z - seat.faceZ);
}

/** 座らせるマスコット（'sample'＝見本）。手元の画像は保存しない。読めなければ「なし」 */
export function loadMascotChoice(storage) {
	try {
		return storage.getItem(KEY) === 'sample' ? 'sample' : null;
	} catch {
		return null;
	}
}

/** @param {'sample' | null} choice */
export function saveMascotChoice(storage, choice) {
	try {
		if (choice === 'sample') storage.setItem(KEY, 'sample');
		else storage.removeItem(KEY);
	} catch {
		// 保存できない端末では、開き直すと消えるだけ
	}
}

/**
 * 絵の不透明な部分の箱（割合）と、胴の真ん中（anchorX）。胴は、不透明な高さの下 15% の帯の画素の平均で測る
 * （上げた腕や吹き出しに引っぱられない）。何も描いていなければ null
 * @param {Uint8ClampedArray} data RGBA
 */
export function measureArt(data, w, h, alphaMin = 128) {
	let top = -1, bottom = -1, left = w, right = -1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (data[(y * w + x) * 4 + 3] < alphaMin) continue;
			if (top < 0) top = y;
			bottom = y;
			if (x < left) left = x;
			if (x > right) right = x;
		}
	}
	if (top < 0) return null;
	const bandTop = Math.max(top, bottom - Math.floor((bottom - top + 1) * 0.15));
	let sum = 0, n = 0;
	for (let y = bandTop; y <= bottom; y++) {
		for (let x = 0; x < w; x++) {
			if (data[(y * w + x) * 4 + 3] < alphaMin) continue;
			sum += x;
			n++;
		}
	}
	return { top: top / h, bottom: (bottom + 1) / h, left: left / w, right: (right + 1) / w, anchorX: (sum / n + 0.5) / w };
}

/**
 * 絵のどの高さ（上からの割合）を座面に合わせるか。胸から上の絵は下の端、縦長（高さが幅の 1.4 倍より大きい）の全身の絵は腰
 * @param {{ top: number, bottom: number, aspect: number }} m aspect は幅 / 高さ
 */
export function seatLineFor({ top, bottom, aspect }) {
	if (1 / aspect > 1.4) return top + 0.55 * (bottom - top);
	return bottom;
}

/**
 * 板の大きさと、座面の点から見た板の真ん中のずれ。座面より上に見える部分が height になるように。
 * frameH を渡すと、板の高さはいつもそれ（同じ縮尺で描いた絵の組。傘などで絵の箱が高くなっても、体は縮めない）。
 * clipV は板の uv（下が 0）で、これより下を切る
 */
export function placeArt({ top, anchorX, seatLine, aspect, height, frameH = null }) {
	const h = frameH ?? height / (seatLine - top);
	const w = h * aspect;
	return { w, h, dx: (0.5 - anchorX) * w, dy: (seatLine - 0.5) * h, clipV: 1 - seatLine };
}
