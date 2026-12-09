/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 量（particles）を部品の受け持ちごとに分けて持つ。
 * 景色の部品は作るときに画質の値の入れ物をそのまま受け取って持ち続け、あとから読むことがある。
 * そのため部品ごとに入れ物を 1 つずつ作って持たせ、画質が変わるたびに同じ入れ物の中身を書き換える。
 * 入れ物の中の particles だけを、その部品の受け持つ量（particlesWeather など）に替える。ほかの値は共有の画質と同じ。
 * 新しい鍵がないとき（段階の値・前の版で保存した custom）は、どの量も今までの particles と同じ値として扱う。
 */
import type { VQualityValues } from '../world-types.js';

export const PARTICLE_PARTS = ['weather', 'fire', 'plants', 'motes'] as const;
export type ParticlePart = typeof PARTICLE_PARTS[number];

/** 受け持ちごとの、画質の値の鍵（VQualityValues の量の項目） */
export const PARTICLE_KEYS = {
	weather: 'particlesWeather',
	fire: 'particlesFire',
	plants: 'particlesPlants',
	motes: 'particlesMotes',
} as const satisfies Record<ParticlePart, keyof VQualityValues>;

/** その受け持ちの量。鍵がなければ particles と同じ */
export function particlesOf(q: VQualityValues, part: ParticlePart): number {
	return q[PARTICLE_KEYS[part]] ?? q.particles;
}

export type PartQualities = Record<ParticlePart, VQualityValues>;

/** 受け持ちごとの入れ物を作る（景色の部品を作る前に呼び、部品に渡す） */
export function createPartQualities(shared: VQualityValues): PartQualities {
	const out = {} as PartQualities;
	for (const part of PARTICLE_PARTS) out[part] = { ...shared, particles: particlesOf(shared, part) };
	return out;
}

/** 画質が変わったとき、入れ物の中身を書き換える（入れ物そのものは替えない）。next は新しい画質の値 */
export function syncPartQualities(parts: PartQualities, next: VQualityValues): void {
	for (const part of PARTICLE_PARTS) Object.assign(parts[part], next, { particles: particlesOf(next, part) });
}
