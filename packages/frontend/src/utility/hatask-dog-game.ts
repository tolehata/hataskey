/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md):
// Hatask の Next Task の犬の隠しゲーム（PC だけ）。画面に触れない計算だけをここに置く（遊び場は components/hatask/dog-game/）。

import type { RegistryApi } from '@/utility/hatask-export-reminder.js';

export const HATASK_DOG_GAME = {
	startSpeed: 120,
	machAtSec: 40,
	machSpeed: 2400,
	catchRadius: 28,
	targetMin: 24,
	targetMax: 200,
	targetDogGap: 240,
	scatterNear: 80,
	scatterSmall: { deg: 1.5, px: 8 },
	scatterBig: { deg: 5, px: 24 },
	dogSize: 96,
	refuseMs: 2000,
	// はじめに犬が Next Task から画面の真ん中の方へ飛び出す（押した矢印のすぐそばから追いかけるとすぐ捕まるため）
	introMs: 800,
	introDistance: 320,
	// 同じカードを散らかす間隔（毎フレーム足すとすぐ上限に届くため）
	scatterCooldownMs: 400,
	restore: { dogMs: 1800, cardMs: 900, staggerMs: 300 },
	// 旗鯖fork(2026-11-27 利用者の指摘): 目印が次のボタンへ移る時間と、補色が決められないとき（灰色のアクセント・読めない色）の目印の色
	glideMs: 420,
	ringFallback: 'rgb(242, 182, 60)',
} as const;

export type Point = { x: number; y: number };
export type Scatter = { deg: number; x: number; y: number };
export type TargetCandidate = { el: Element; rect: { left: number; top: number; width: number; height: number } };
export type DogGameRecord = { best: number; machReached: boolean; plays: number };

const REGISTRY_SCOPE = ['client', 'hatask'];
const REGISTRY_KEY = 'dogGame';

/** 犬の速さ（px/秒）。40 秒まではなめらかに増えて 2400（マッハ）に届き、そのあとは一気に速くなる（ジョーク） */
export function dogSpeed(elapsedSec: number): number {
	const { startSpeed, machAtSec, machSpeed } = HATASK_DOG_GAME;
	const t = Math.max(0, elapsedSec);
	if (t <= machAtSec) return startSpeed * (machSpeed / startSpeed) ** (t / machAtSec);
	return machSpeed * (1 + (t - machAtSec) * 2);
}

/** メーターに出す「時速」。見せ方だけの換算（マッハの速さで 1225km） */
export function displayKmh(speed: number): number {
	return Math.round(speed * 1225 / HATASK_DOG_GAME.machSpeed);
}

/** 犬を矢印へ dtSec 秒ぶん進める。行き過ぎない */
export function stepDog(dog: Point, pointer: Point, speed: number, dtSec: number): Point {
	const dx = pointer.x - dog.x;
	const dy = pointer.y - dog.y;
	const distance = Math.hypot(dx, dy);
	const step = speed * dtSec;
	if (distance <= step || distance === 0) return { x: pointer.x, y: pointer.y };
	return { x: dog.x + dx / distance * step, y: dog.y + dy / distance * step };
}

export function isCaught(dog: Point, pointer: Point): boolean {
	return Math.hypot(pointer.x - dog.x, pointer.y - dog.y) < HATASK_DOG_GAME.catchRadius;
}

function center(rect: TargetCandidate['rect']): Point {
	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** 次の目標。大きさ・画面に全部見える・前と同じでない・犬から十分離れている。離れた候補が無ければいちばん遠いもの */
export function pickTarget(candidates: readonly TargetCandidate[], dog: Point, viewport: { width: number; height: number }, previous: Element | null, random: () => number = Math.random): Element | null {
	const { targetMin, targetMax, targetDogGap } = HATASK_DOG_GAME;
	const usable = candidates.filter(({ el, rect }) => el !== previous
		&& rect.width >= targetMin && rect.height >= targetMin && rect.width <= targetMax && rect.height <= targetMax
		&& rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= viewport.width && rect.top + rect.height <= viewport.height);
	if (usable.length === 0) return null;
	const distance = (candidate: TargetCandidate) => { const c = center(candidate.rect); return Math.hypot(c.x - dog.x, c.y - dog.y); };
	const far = usable.filter(candidate => distance(candidate) >= targetDogGap);
	if (far.length === 0) return usable.reduce((best, candidate) => distance(candidate) > distance(best) ? candidate : best).el;
	return far[Math.min(far.length - 1, Math.floor(random() * far.length))].el;
}

/** 目標を押したか（少し広めの範囲） */
export function isTargetHit(rect: TargetCandidate['rect'], point: Point, tolerance = 8): boolean {
	return point.x >= rect.left - tolerance && point.x <= rect.left + rect.width + tolerance
		&& point.y >= rect.top - tolerance && point.y <= rect.top + rect.height + tolerance;
}

/** 犬が近くを通ったカードの散らかりを少し足す（上限で切る）。random は 0〜1 */
export function nextScatter(current: Scatter, mach: boolean, random: () => number = Math.random): Scatter {
	const limit = mach ? HATASK_DOG_GAME.scatterBig : HATASK_DOG_GAME.scatterSmall;
	const clamp = (value: number, max: number) => Math.max(-max, Math.min(max, value));
	const signed = () => random() * 2 - 1;
	return {
		deg: clamp(current.deg + signed() * limit.deg / 3, limit.deg),
		x: clamp(current.x + signed() * limit.px / 3, limit.px),
		y: clamp(current.y + signed() * limit.px / 3, limit.px),
	};
}

// ── 目印の色（アクセントの補色） ──
type Rgb = [number, number, number];

/** 色の文字列を 0〜255 の RGB に。#rgb・#rrggbb・rgb()/rgba()（カンマ・空白どちらも）・color(srgb …) だけ。読めなければ null */
function parseColor(value: string): Rgb | null {
	const text = value.trim().toLowerCase();
	const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
	if (hex) {
		const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
		return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb;
	}
	const rgb = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
	if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
	const srgb = text.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
	if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255];
	return null;
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
	const [rn, gn, bn] = [r / 255, g / 255, b / 255];
	const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
	const l = (max + min) / 2;
	const d = max - min;
	if (d === 0) return [0, 0, l];
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === rn ? ((gn - bn) / d + (gn < bn ? 6 : 0)) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
	return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs((h / 60) % 2 - 1));
	const m = l - c / 2;
	const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
	return [r, g, b].map(v => Math.round((v + m) * 255)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
	const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const RING_ON_DARK = 'rgb(17, 17, 17)';
const RING_ON_LIGHT = 'rgb(255, 255, 255)';

/**
 * 押すボタンの目印の色。アクセントの色相を 180° 回した補色で、どのテーマでも見えるよう鮮やかさは 60% 以上・明るさは 45〜62% に寄せる。
 * 灰色（鮮やかさ 12% 未満）や読めない色は決まった金色。on は目印の上に載せる文字の色（コントラストの高い方）
 */
export function dogRingColors(accent: string): { ring: string; on: string } {
	const parsed = parseColor(accent);
	const hsl = parsed ? rgbToHsl(parsed) : null;
	const rgb = hsl && hsl[1] >= 0.12
		? hslToRgb((hsl[0] + 180) % 360, Math.max(hsl[1], 0.6), Math.min(0.62, Math.max(0.45, hsl[2])))
		: parseColor(HATASK_DOG_GAME.ringFallback) ?? [242, 182, 60];
	const lum = luminance(rgb);
	const darkContrast = (lum + 0.05) / (luminance([17, 17, 17]) + 0.05);
	const lightContrast = 1.05 / (lum + 0.05);
	return { ring: `rgb(${rgb.join(', ')})`, on: darkContrast >= lightContrast ? RING_ON_DARK : RING_ON_LIGHT };
}

// ── 目印が次のボタンへ移る軌跡（弧） ──
/** 弧の曲がりの基準点：2点のまん中から、進む向きの左手（画面では上側）へ距離の 1/4 */
function glideControl(from: Point, to: Point): Point {
	const dx = to.x - from.x, dy = to.y - from.y;
	const distance = Math.hypot(dx, dy);
	if (distance === 0) return { ...from };
	return { x: (from.x + to.x) / 2 + dy / distance * distance / 4, y: (from.y + to.y) / 2 - dx / distance * distance / 4 };
}

/** 移る速さの緩み（はじめ速く、終わりに向けてゆっくり）。t は 0〜1 に収める */
export function glideEase(t: number): number {
	return 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
}

/** 弧の上の位置。t は 0〜1（経過の割合。終わりに向けてゆっくりになる） */
export function glidePoint(from: Point, to: Point, t: number): Point {
	const raw = Math.min(1, Math.max(0, t));
	if (raw === 0) return { ...from };
	if (raw === 1) return { ...to };
	const eased = glideEase(raw);
	const c = glideControl(from, to);
	const u = 1 - eased;
	return { x: u * u * from.x + 2 * u * eased * c.x + eased * eased * to.x, y: u * u * from.y + 2 * u * eased * c.y + eased * eased * to.y };
}

/** 軌跡の線（SVG の path）。glidePoint と同じ弧 */
export function glidePath(from: Point, to: Point): string {
	const c = glideControl(from, to);
	const n = (value: number) => String(Math.round(value * 10) / 10);
	return `M ${n(from.x)} ${n(from.y)} Q ${n(c.x)} ${n(c.y)} ${n(to.x)} ${n(to.y)}`;
}

export function nextDogGameRecord(previous: DogGameRecord | null, score: number, machReached: boolean): DogGameRecord {
	return {
		best: Math.max(previous?.best ?? 0, score),
		machReached: (previous?.machReached ?? false) || machReached,
		plays: (previous?.plays ?? 0) + 1,
	};
}

/** 遊べるか。PC（細かく指せて乗せられる道具）でなければ何もしない、動きを減らす設定なら「また今度ね」 */
export function dogGameAllowed(env: { finePointer: boolean; reducedMotion: boolean; animation: boolean }): 'play' | 'refuse' | 'ignore' {
	if (!env.finePointer) return 'ignore';
	if (env.reducedMotion || !env.animation) return 'refuse';
	return 'play';
}

function isRecord(value: unknown): value is DogGameRecord {
	if (typeof value !== 'object' || value == null) return false;
	const raw = value as Record<string, unknown>;
	return typeof raw.best === 'number' && Number.isFinite(raw.best) && typeof raw.machReached === 'boolean' && typeof raw.plays === 'number' && Number.isFinite(raw.plays);
}

/** 自己ベストを読む。まだ無い・読めない・形が崩れているときは null */
export async function readDogGameRecord(api: RegistryApi): Promise<DogGameRecord | null> {
	try {
		const value = await api('i/registry/get', { scope: REGISTRY_SCOPE, key: REGISTRY_KEY });
		return isRecord(value) ? { best: value.best, machReached: value.machReached, plays: value.plays } : null;
	} catch {
		return null;
	}
}

/** 自己ベストを書く。失敗は呼び出し側で扱う（遊びは止めない） */
export async function saveDogGameRecord(api: RegistryApi, record: DogGameRecord): Promise<void> {
	await api('i/registry/set', { scope: REGISTRY_SCOPE, key: REGISTRY_KEY, value: record });
}
