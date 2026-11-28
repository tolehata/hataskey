/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork(マスコットのパワーアップ): 新しい項目の型と正規化。
 *   - どの項目も省略可能。無い・不正なら「今と同じ動き」の既定値に読み替える(既存のマスコット設定を壊さない)
 *   - 値の範囲・既定値の正本は docs/superpowers/specs/2026-11-28-mascot-powerup-design.md の 4 章。
 *     サーバー(hata/mascot/update)の詰め直しも同じ値を使う。片方だけ変えないこと。
 */

import type { MascotBubbleShape } from '@/utility/mascot-bubble.js';

export const MASCOT_BUBBLE_ENTERS = ['none', 'fade', 'pop', 'rise', 'stretch', 'type'] as const;
export const MASCOT_BUBBLE_EXITS = ['none', 'fade', 'shrink', 'float'] as const;
export const MASCOT_BUBBLE_SPEEDS = ['slow', 'normal', 'fast'] as const;
export const MASCOT_DECO_ENTERS = ['none', 'peek', 'pop'] as const;
export type MascotBubbleEnter = typeof MASCOT_BUBBLE_ENTERS[number];
export type MascotBubbleExit = typeof MASCOT_BUBBLE_EXITS[number];
export type MascotBubbleSpeed = typeof MASCOT_BUBBLE_SPEEDS[number];
export type MascotDecoEnter = typeof MASCOT_DECO_ENTERS[number];

export type MascotBubbleStyle = {
	borderWidth: number;
	borderColor: string | null;
	bgColor: string | null;
	shadow: boolean;
	enter: MascotBubbleEnter;
	exit: MascotBubbleExit;
	speed: MascotBubbleSpeed;
};

/** 今までの瞳: 立ち絵と同じ大きさの絵1枚を、立ち絵にぴったり重ねて全体をずらす。cx/cy は目線の基準。 */
export type MascotLegacyEye = {
	url: string | null;
	driveFileId: string | null;
	order: 'front' | 'back';
	rangeX: number;
	rangeY: number;
	cx: number;
	cy: number;
	smooth: number;
};

/**
 * 旗鯖fork(マスコットの瞳を増やす): 瞳1つ。x/y は瞳の中心(立ち絵の枠に対する割合)。
 * 瞳の箱は 立ち絵の幅 × size, 高さ × size(絵は箱の中に収める)。size 1・真ん中＝今までの1枚重ねと同じ箱。
 * gx/gy は目線の基準の上書き(今までの瞳から移したときだけ。無ければ瞳の中心から見る)。
 */
export type MascotPupil = {
	url: string | null;
	driveFileId: string | null;
	x: number;
	y: number;
	size: number;
	flip: boolean;
	order: 'front' | 'back';
	rangeX: number;
	rangeY: number;
	smooth: number;
	gx: number | null;
	gy: number | null;
};
export type MascotPupilEye = { pupils: MascotPupil[] };
export type MascotEye = MascotLegacyEye | MascotPupilEye;
export const MAX_MASCOT_PUPILS = 4;

export type MascotDecoDevice = 'pc' | 'sp';
export type MascotDecoPlacement = { x: number; y: number; size: number; layer: 'front' | 'clip'; flip: boolean };
export type MascotPostFormDeco = {
	url: string | null;
	driveFileId: string | null;
	enter: MascotDecoEnter;
	pc: MascotDecoPlacement;
	sp: MascotDecoPlacement;
};

export const DEFAULT_BUBBLE_STYLE: Readonly<MascotBubbleStyle> = Object.freeze({
	borderWidth: 1, borderColor: null, bgColor: null, shadow: true, enter: 'none', exit: 'none', speed: 'normal',
});

// 既定の位置は「右端・投稿ボタンの真上」(2026-11-28 利用者の選択)。
export const DEFAULT_DECO_PLACEMENT: Readonly<Record<MascotDecoDevice, Readonly<MascotDecoPlacement>>> = Object.freeze({
	pc: Object.freeze({ x: -2, y: 8, size: 84, layer: 'front', flip: false }),
	sp: Object.freeze({ x: 3, y: 6, size: 56, layer: 'front', flip: false }),
});

// はみ出しは画面の余白(PC 32px・スマホ 16px)まで。
export const DECO_LIMITS: Readonly<Record<MascotDecoDevice, { x: [number, number]; y: [number, number]; size: [number, number] }>> = Object.freeze({
	pc: { x: [-32, 520], y: [-20, 70], size: [40, 160] },
	sp: { x: [-16, 260], y: [-20, 50], size: [32, 100] },
});

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? value as T : fallback;
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
	return Math.min(max, Math.max(min, n));
}

export function sanitizeMascotColor(value: unknown): string | null {
	return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim()) ? value.trim() : null;
}

function imageRef(v: Record<string, unknown>): { url: string | null; driveFileId: string | null } | null {
	const url = typeof v.url === 'string' && v.url.trim() !== '' ? v.url.trim() : null;
	const driveFileId = typeof v.driveFileId === 'string' && v.driveFileId.trim() !== '' && v.driveFileId.length <= 256 ? v.driveFileId.trim() : null;
	return url || driveFileId ? { url, driveFileId } : null;
}

export function normalizeBubbleStyle(value: unknown): MascotBubbleStyle {
	const s = record(value);
	return {
		borderWidth: clampNumber(s.borderWidth, 0, 4, DEFAULT_BUBBLE_STYLE.borderWidth),
		borderColor: sanitizeMascotColor(s.borderColor),
		bgColor: sanitizeMascotColor(s.bgColor),
		shadow: s.shadow !== false,
		enter: pick(s.enter, MASCOT_BUBBLE_ENTERS, 'none'),
		exit: pick(s.exit, MASCOT_BUBBLE_EXITS, 'none'),
		speed: pick(s.speed, MASCOT_BUBBLE_SPEEDS, 'normal'),
	};
}

/** 形が角丸で縁が既定の太さなら、今の CSS の吹き出し(::after の三角)をそのまま使う。 */
export function isLegacyBubble(shape: MascotBubbleShape, style: MascotBubbleStyle): boolean {
	return shape === 'round' && style.borderWidth === DEFAULT_BUBBLE_STYLE.borderWidth;
}

export function normalizeEye(value: unknown): MascotEye | null {
	const e = record(value);
	// 旗鯖fork(マスコットの瞳を増やす): pupils があれば新しい形。無ければ今までの1枚重ねの形のまま読む。
	if (Array.isArray(e.pupils)) {
		const pupils = e.pupils.map(normalizePupil).filter((p): p is MascotPupil => p != null).slice(0, MAX_MASCOT_PUPILS);
		return pupils.length > 0 ? { pupils } : null;
	}
	return normalizeLegacyEye(e);
}

export function isPupilEye(eye: MascotEye | null | undefined): eye is MascotPupilEye {
	return !!eye && Array.isArray((eye as MascotPupilEye).pupils);
}

function nullableUnit(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
}

export function normalizePupil(value: unknown): MascotPupil | null {
	const p = record(value);
	const ref = imageRef(p);
	if (!ref) return null;
	return {
		...ref,
		x: clampNumber(p.x, 0, 1, 0.42),
		y: clampNumber(p.y, 0, 1, 0.44),
		size: clampNumber(p.size, 0.02, 1, 0.14),
		flip: p.flip === true,
		order: pick(p.order, ['front', 'back'] as const, 'front'),
		rangeX: clampNumber(p.rangeX, 0, 0.15, 0.035),
		rangeY: clampNumber(p.rangeY, 0, 0.15, 0.03),
		smooth: clampNumber(p.smooth, 0, 1, 0.5),
		gx: nullableUnit(p.gx),
		gy: nullableUnit(p.gy),
	};
}

/** 描くための瞳の一覧。今までの1枚重ねは「大きさ100%・真ん中・目線は元の基準から」の瞳1つに読み替える。 */
export function eyePupils(eye: MascotEye | null | undefined): MascotPupil[] {
	if (!eye) return [];
	if (isPupilEye(eye)) return eye.pupils;
	return [{ url: eye.url, driveFileId: eye.driveFileId, x: 0.5, y: 0.5, size: 1, flip: false, order: eye.order, rangeX: eye.rangeX, rangeY: eye.rangeY, smooth: eye.smooth, gx: eye.cx, gy: eye.cy }];
}

/** 瞳の目線の基準(立ち絵の枠に対する割合)。 */
export function pupilGaze(p: MascotPupil): { cx: number; cy: number } {
	return { cx: p.gx ?? p.x, cy: p.gy ?? p.y };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * 瞳を写す。mirror なら真ん中を挟んだ反対側に置いて左右反転、そうでなければ瞳1つ分(最低 0.08)右へずらして隣に並べる。
 * 目線は写した瞳の中心から。
 * 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 重なるとプレビューで下の瞳をつかめないので、元の瞳と重ならない所に置く。
 */
export function copyPupil(p: MascotPupil, mirror: boolean): MascotPupil {
	const step = Math.max(0.08, p.size);
	let x: number;
	if (mirror) {
		x = 1 - p.x;
		// 真ん中付近の瞳をそのまま反転すると重なるので、瞳1つ分ずらす
		if (Math.abs(x - p.x) < step) x = p.x + step;
	} else {
		x = p.x + step;
	}
	return { ...p, x: round3(Math.min(1, Math.max(0, x))), flip: mirror ? !p.flip : p.flip, gx: null, gy: null };
}

export function normalizeLegacyEye(value: unknown): MascotLegacyEye | null {
	const e = record(value);
	const ref = imageRef(e);
	if (!ref) return null;
	return {
		...ref,
		order: pick(e.order, ['front', 'back'] as const, 'front'),
		rangeX: clampNumber(e.rangeX, 0, 0.15, 0.035),
		rangeY: clampNumber(e.rangeY, 0, 0.15, 0.03),
		cx: clampNumber(e.cx, 0, 1, 0.5),
		cy: clampNumber(e.cy, 0, 1, 0.44),
		smooth: clampNumber(e.smooth, 0, 1, 0.5),
	};
}

export function normalizeDecoPlacement(value: unknown, device: MascotDecoDevice): MascotDecoPlacement {
	const p = record(value);
	const d = DEFAULT_DECO_PLACEMENT[device];
	const l = DECO_LIMITS[device];
	return {
		x: Math.round(clampNumber(p.x, l.x[0], l.x[1], d.x)),
		y: Math.round(clampNumber(p.y, l.y[0], l.y[1], d.y)),
		size: Math.round(clampNumber(p.size, l.size[0], l.size[1], d.size)),
		layer: pick(p.layer, ['front', 'clip'] as const, d.layer),
		flip: p.flip === true,
	};
}

export function normalizePostFormDeco(value: unknown): MascotPostFormDeco | null {
	const d = record(value);
	const ref = imageRef(d);
	if (!ref) return null;
	return {
		...ref,
		enter: d.enter === undefined || d.enter === null ? 'peek' : pick(d.enter, MASCOT_DECO_ENTERS, 'none'),
		pc: normalizeDecoPlacement(d.pc, 'pc'),
		sp: normalizeDecoPlacement(d.sp, 'sp'),
	};
}
