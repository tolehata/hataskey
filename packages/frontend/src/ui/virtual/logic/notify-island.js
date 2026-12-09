/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 右上のボタンの並びから垂れ下がる、通知のガラス（島）の形と動き。three も DOM も使わない。
// 島は 2 つの部分がひと続きになった形：ボタンの並びを包む丸い帯（頭）と、その下に通知を並べる板（胴）。
// 胴が頭より広いときは、頭の左の付け根を内向きの丸み（くびれ）で板の上の縁へ流し込む。
// 頭（カプセル）はいつも出ている（第 2 弾 A：右上のボタンの並びそのものがカプセルのナビ）。
// 開くときは、胴が並びの幅のまま下へ伸び → 44px を超えたらカードの幅へ広がる。閉じるときは逆に、胴が並びへ吸い込まれる。
// 動きを減らす設定では、胴は一度に出て、中身だけが短く薄れる（reveal）。

/** 右上の並びのまわりの余白（CSS の .notify-island の位置と合わせる） */
export const CAP_PAD = 5;
/** 島の幅（中のカードは左右 6px あけて 318px） */
export const ISLAND_W = 330;
const TOP_GAP = 6; // 頭の下の縁から 1 枚目のカードまで
const ROW_H = 64;
const ROW_GAP = 8;
const MORE_H = 30; // 「ほか N 件」
const BOTTOM_PAD = 8;
/** カード 1 枚分の送り（CSS の translate の 72px と合わせる） */
export const ROW_STEP = ROW_H + ROW_GAP;

const RB = 22; // 胴の角の丸み
const RN = 14; // くびれの丸み
const WIDEN_AT = 44; // 胴がこの高さを超えてから広げる（角の丸みが胴の高さに収まるように）
const WIDEN_RAMP = 20; // 広がりはじめは、高さ 20px かけて幅を許す
const STEP_RAMP = 40; // 段の幅が 40px になるまで、くびれと角の丸みを大きくしていく

const clamp01 = v => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** 胴の高さ。カードがなければ 0（帯だけ） */
export function bodyHeight(count, more) {
	if (count <= 0) return 0;
	return TOP_GAP + count * ROW_H + (count - 1) * ROW_GAP + (more ? ROW_GAP + MORE_H : 0) + BOTTOM_PAD;
}

// お知らせの一覧（第 2 弾 A）：胴が一覧になる。頭の行（「お知らせ」と ×）と、1 行 52px の行を 5 行まで。それより多いと中で送る
const SHEET_HEAD = 46;
const SHEET_ROW = 52;
const SHEET_ROWS_MAX = 5;
/** 一覧の胴の高さ。行の数（お知らせ）か、{ height }（通知・メニュー。開く側が画面に合わせて決める） */
export function sheetHeight(rows) {
	if (typeof rows === 'object' && rows) return rows.height;
	return TOP_GAP + SHEET_HEAD + Math.min(rows, SHEET_ROWS_MAX) * SHEET_ROW + BOTTOM_PAD;
}
/** 一覧の頭の行の上と、胴の下に空ける長さ（胴の高さから一覧の箱の高さを出すのに使う） */
export const SHEET_INSET = TOP_GAP + BOTTOM_PAD;
/** 中身に合わせる板（Focus）の胴の高さ：頭の行と中身の高さ。画面に入る高さ（maxH）より高くはしない */
export function fitSheetHeight(contentH, maxH) {
	return Math.min(maxH, SHEET_INSET + SHEET_HEAD + contentH);
}

/**
 * 島の幅。want（ふつうは ISLAND_W。メニューや通知の一覧は広く）まで広げるが、狭い画面では左の minLeft
 * （ふつうは端から 8px、戻るがあればその右＋8px）より左へ出ず、ボタンの並びより狭くはしない
 */
export function islandWidth({ viewW, right, capW, minLeft = 8, want = ISLAND_W }) {
	return Math.max(capW, Math.min(want, viewW - right + CAP_PAD - minLeft));
}

/**
 * 上の真ん中に出るトーストを、開いている島の下へずらすときの上端（px）。ずらさなくてよいときは null。
 * 島の左の縁が画面の真ん中＋トーストの幅の半分より左に来ると、トーストと重なる（狭い画面）。
 * @param {{ islandLeft: number, islandBottom: number, viewW: number, toastHalf?: number, gap?: number }} p
 *   islandBottom: 島の下の縁（閉じているときは 0）
 */
export function toastBelowIsland({ islandLeft, islandBottom, viewW, toastHalf = 170, gap = 8 }) {
	if (!(islandBottom > 0)) return null;
	if (islandLeft >= viewW / 2 + toastHalf) return null;
	return islandBottom + gap;
}

// 操作の知らせ（「音を出します」など。これまでの画面の上の真ん中のトーストの代わり）は、島の頭のすぐ下に出す行。
const SAY_MS = 2200;
const SAY_MAX_MS = 4000;
/** 知らせを出しておく長さ（ms）。12 字を超えると 1 字 60ms ずつ延ばし、4 秒まで */
export function sayDuration(text) {
	return Math.min(SAY_MAX_MS, SAY_MS + Math.max(0, [...String(text)].length - 12) * 60);
}
/**
 * 胴の目標の幅。板があれば板の幅、縮んでいる途中の板があればその幅、浮かぶ通知があれば島の幅。
 * 知らせだけなら並びの幅（頭がそのまま下へ伸びる。段もくびれも作らない）
 */
export function islandBodyWidth({ sheetW, closingW, cards, say, islandW, capW }) {
	if (sheetW) return sheetW;
	if (closingW != null) return closingW;
	return cards > 0 || !say ? islandW : capW;
}
/**
 * 別の板へ切り替えるとき、前の板が縮み終わったか。前のコマが板のない目標で動いていて、止まって目標に着いていれば開いてよい。
 * 知らせの行や浮かぶ通知が残っていて胴が 0 まで縮まないときも、そこで止まれば開く（0 を待つと数秒止まって見える。最後の読み手の I3）
 * @param {{ sheetless: boolean, moving: boolean, bodyH: number, targetH: number }} last 前のコマの胴
 */
export function pendingSheetReady({ sheetless, moving, bodyH, targetH }) {
	return sheetless && !moving && Math.abs(bodyH - targetH) < 0.5;
}
/** 胴の目標の高さ：知らせの行・中身（板か浮かぶ通知）・首。知らせも中身もなければ 0（帯だけ） */
export function islandBodyTarget({ inner, say, neck }) {
	return inner > 0 || say > 0 ? inner + say + neck : 0;
}

/**
 * 首の長さ。開いた胴が左上のカプセルの下へ回り込むとき（縦向きのスマホ）、胴の上の縁がカプセルの下の縁に触れないように、
 * 頭を下へ伸ばして胴をカプセルの下の縁＋gap から始める。胴がカプセルより右で終わるなら 0。
 * @param {{ bodyLeft: number, bodyTop: number, leftRight: number, leftBottom: number, gap?: number }} p
 *   bodyLeft: 開いた胴の左の縁、bodyTop: 首がないときの胴の上の縁、leftRight・leftBottom: 左上のカプセルの 1 行目の右と下の縁（ないときは 0）
 */
export function islandNeck({ bodyLeft, bodyTop, leftRight, leftBottom, gap = 8 }) {
	if (!(leftRight > 0) || bodyLeft >= leftRight + gap) return 0;
	return Math.max(0, Math.ceil(leftBottom + gap - bodyTop));
}

/**
 * いまの頭と胴の大きさから、輪郭の寸法を出す（島の箱の左上が原点、右の縁がそろう）。
 * 胴が 44px より低いうちは、広げる指示があっても並びの幅のまま（低い胴に角とくびれが入りきらないため）。
 * neck があれば、頭がその分下へ伸びてから胴が広がる（首の下の胴の高さで 44px を数える）。
 * @returns {{ w: number, h: number, capH: number, x0: number, x1: number, rc: number, rn: number, rbt: number, rbl: number, rbr: number, yStep: number }}
 *   x0: 頭の左の縁、x1: 胴の左の縁、rc: 頭の角、rn: くびれ、rbt: 胴の左上の角、rbl・rbr: 下の左右の角、yStep: 段の高さ
 */
export function islandGeom({ capW, capH, bodyW, bodyH, neck = 0 }) {
	const rc = capH / 2;
	const h = capH + bodyH;
	const delta = Math.max(0, bodyW - capW) * clamp01((bodyH - neck - WIDEN_AT) / WIDEN_RAMP);
	const w = capW + delta;
	// 下の角は、胴がないときは帯の丸み（高さの半分）、胴が 40px 伸びるまでに 22px へ
	const rB = lerp(rc, RB, clamp01(bodyH / 40));
	const s = clamp01(delta / STEP_RAMP);
	const rn = RN * s;
	const rbt = RB * s;
	const rbl = delta > 0 ? Math.min(rB, bodyH - neck - rbt) : rB;
	return { w, h, capH, x0: w - capW, x1: 0, rc, rn, rbt, rbl, rbr: rB, yStep: Math.min(capH + neck, h - rbl) };
}

/**
 * 輪郭の SVG パス（clip-path の path() にもそのまま使う）。いつも同じ並びのコマンドで、丸み 0 の弧は直線になる。
 * mirror なら左右を映す（左上のカプセル：頭が左にあり、胴は右へ広がる）
 */
export function islandPath(g, { mirror = false } = {}) {
	const n = v => +v.toFixed(2);
	const { w, h, x0, x1, rc, rn, rbt, rbl, rbr, yStep } = g;
	const X = v => n(mirror ? w - v : v);
	// 映すと回る向きが逆になるので、弧の向き（sweep）も入れ替える
	const S = f => (mirror ? 1 - f : f);
	return [
		`M${X(x0 + rc)} 0`,
		`H${X(w - rc)}`,
		`A${n(rc)} ${n(rc)} 0 0 ${S(1)} ${X(w)} ${n(rc)}`,
		`V${n(h - rbr)}`,
		`A${n(rbr)} ${n(rbr)} 0 0 ${S(1)} ${X(w - rbr)} ${n(h)}`,
		`H${X(x1 + rbl)}`,
		`A${n(rbl)} ${n(rbl)} 0 0 ${S(1)} ${X(x1)} ${n(h - rbl)}`,
		`V${n(yStep + rbt)}`,
		`A${n(rbt)} ${n(rbt)} 0 0 ${S(1)} ${X(x1 + rbt)} ${n(yStep)}`,
		`H${X(x0 - rn)}`,
		`A${n(rn)} ${n(rn)} 0 0 ${S(0)} ${X(x0)} ${n(yStep - rn)}`,
		`V${n(rc)}`,
		`A${n(rc)} ${n(rc)} 0 0 ${S(1)} ${X(x0 + rc)} 0`,
		'Z',
	].join(' ');
}

const CALM_FADE_MS = 180;
const SUBSTEP = 1 / 120; // ばねは 1/120 秒ずつ進める（コマが飛んでも暴れない）
// 高さは少しだけ弾む（行き過ぎ 1.5% ほど）。幅はほぼ弾まない
const H_SPRING = { omega: 17, zeta: 0.8 };
const W_SPRING = { omega: 15, zeta: 0.86 };

/**
 * 島の動き。step(dtMs, 目標) で、いまの頭の不透明度（いつも 1）・胴の幅と高さ・中身の出かた（reveal）・動いている途中か を返す。
 * reveal は動きを減らす設定で中身を薄れさせる度合い（0〜1）。ほかでは 1
 */
export function createIslandMotion() {
	const st = { opacity: 1, bodyW: 0, bodyH: 0, reveal: 1, moving: false };
	let vW = 0;
	let vH = 0;

	function spring(x, v, target, dt, { omega, zeta }) {
		v += (-2 * zeta * omega * v - omega * omega * (x - target)) * dt;
		return [x + v * dt, v];
	}
	const settle = (x, v, target) => (Math.abs(x - target) < 0.1 && Math.abs(v) < 2 ? [target, 0] : [x, v]);

	return {
		/** @param {{ open: boolean, capW: number, bodyW: number, bodyH: number, calm?: boolean }} t */
		step(dtMs, { open, capW, bodyW: tw, bodyH: th, calm = false }) {
			if (st.bodyW === 0 || (!open && st.bodyH === 0)) st.bodyW = Math.max(st.bodyW, capW);
			if (calm) {
				vW = vH = 0;
				if (open) {
					if (st.bodyH === 0 && th > 0) st.reveal = 0; // しまっていた胴を出すときは、中身を薄いところから
					st.bodyW = tw;
					st.bodyH = th;
					st.reveal = Math.min(1, st.reveal + dtMs / CALM_FADE_MS);
				} else {
					st.reveal = Math.max(0, st.reveal - dtMs / CALM_FADE_MS);
					if (st.reveal === 0) { st.bodyH = 0; st.bodyW = capW; }
				}
				st.moving = open ? st.reveal < 1 : st.reveal > 0;
				return st;
			}
			st.reveal = 1;
			const hTarget = open ? th : 0;
			let left = Math.min(dtMs / 1000, 0.5);
			let wTarget = capW;
			while (left > 1e-9) {
				const dt = Math.min(SUBSTEP, left);
				left -= dt;
				[st.bodyH, vH] = spring(st.bodyH, vH, hTarget, dt, H_SPRING);
				if (st.bodyH < 0) { st.bodyH = 0; vH = 0; }
				wTarget = open && st.bodyH >= WIDEN_AT ? tw : capW;
				[st.bodyW, vW] = spring(st.bodyW, vW, wTarget, dt, W_SPRING);
				if (st.bodyW < capW) { st.bodyW = capW; vW = 0; }
			}
			[st.bodyH, vH] = settle(st.bodyH, vH, hTarget);
			[st.bodyW, vW] = settle(st.bodyW, vW, wTarget);
			st.moving = vH !== 0 || vW !== 0 || st.bodyH !== hTarget || st.bodyW !== wTarget;
			return st;
		},
	};
}
