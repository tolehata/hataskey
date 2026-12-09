/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 量を 4 つに分けて持つ（天気・火の粉と煙・植物と木の飾り・光の筋のほこり）
import { describe, expect, test } from 'vitest';
import { TIER_PRESETS, customize, qualityFor } from '../logic/quality.js';
import { PARTICLE_PARTS, createPartQualities, particlesOf, syncPartQualities } from './part-quality.js';
import type { VQualityValues } from '../world-types.js';

const base = (patch: Partial<VQualityValues> = {}): VQualityValues => ({ ...TIER_PRESETS.medium, ...patch });

describe('量の受け持ち', () => {
	test('新しい鍵がないときは、どの受け持ちも particles と同じ値', () => {
		const q = base({ particles: 0.65 });
		for (const part of PARTICLE_PARTS) expect(particlesOf(q, part)).toBe(0.65);
	});

	test('新しい鍵があるときは、その受け持ちだけがその値になる', () => {
		const q = base({ particles: 0.65, particlesFire: 0.3, particlesMotes: 1 });
		expect(particlesOf(q, 'weather')).toBe(0.65);
		expect(particlesOf(q, 'fire')).toBe(0.3);
		expect(particlesOf(q, 'plants')).toBe(0.65);
		expect(particlesOf(q, 'motes')).toBe(1);
	});

	test('部品ごとの入れ物は、particles だけを受け持ちの量に替え、ほかは共有の値と同じ', () => {
		const shared = base({ particles: 0.5, particlesWeather: 0.2, particlesPlants: 0.9 });
		const parts = createPartQualities(shared);
		expect(parts.weather.particles).toBe(0.2);
		expect(parts.fire.particles).toBe(0.5);
		expect(parts.plants.particles).toBe(0.9);
		expect(parts.motes.particles).toBe(0.5);
		for (const part of PARTICLE_PARTS) {
			expect(parts[part]).not.toBe(shared);
			expect(parts[part].bloom).toBe(shared.bloom);
			expect(parts[part].sunShadow).toBe(shared.sunShadow);
		}
		expect(shared.particles).toBe(0.5);
	});

	test('画質が変わると、部品が作るときに受け取った入れ物そのものの中身が書き換わる', () => {
		const shared = base({ particles: 0.65 });
		const parts = createPartQualities(shared);
		// 偽の部品：作るときに受け取った入れ物を持ち続け、あとから読む
		const fake = { held: parts.fire, read() { return this.held.particles; } };
		expect(fake.read()).toBe(0.65);
		syncPartQualities(parts, base({ particles: 0.65, particlesFire: 0.25, bloom: false }));
		expect(parts.fire).toBe(fake.held);
		expect(fake.read()).toBe(0.25);
		expect(fake.held.bloom).toBe(false);
		expect(parts.weather.particles).toBe(0.65);
	});

	test('推奨に戻る（新しい鍵が消える）と、部品の量も particles に戻る', () => {
		const shared = base({ particles: 0.65 });
		const parts = createPartQualities(shared);
		syncPartQualities(parts, base({ particles: 0.65, particlesFire: 0.25, particlesWeather: 0.9 }));
		expect([parts.fire.particles, parts.weather.particles]).toEqual([0.25, 0.9]);
		syncPartQualities(parts, base({ particles: 0.65 }));
		for (const part of PARTICLE_PARTS) expect(parts[part].particles).toBe(0.65);
	});

	test('段階の値と、前の版で保存した custom（新しい鍵なし）は、4 つとも今の particles と同じ。視差効果を減らすと 4 つとも半分', () => {
		const tier = qualityFor({ tier: 'medium', custom: null }, 'medium').q as VQualityValues;
		for (const part of PARTICLE_PARTS) expect(particlesOf(tier, part)).toBe(TIER_PRESETS.medium.particles);
		const old = qualityFor({ tier: 'high', custom: { ...TIER_PRESETS.high, particles: 0.4 } }, 'high').q as VQualityValues;
		for (const part of PARTICLE_PARTS) expect(particlesOf(old, part)).toBe(0.4);
		const calm = qualityFor({ tier: 'medium', custom: null }, 'medium', { reduceMotion: true }).q as VQualityValues;
		for (const part of PARTICLE_PARTS) expect(particlesOf(calm, part)).toBe(TIER_PRESETS.medium.particles / 2);
	});

	test('customize で新しい鍵を足しても、段階の残りの値は変わらず、新しい鍵が custom に入る', () => {
		const saved = customize({ tier: 'medium', custom: null }, 'particlesFire', 0.3);
		expect(saved.custom).toEqual({ ...TIER_PRESETS.medium, particlesFire: 0.3 });
		const q = qualityFor(saved, 'medium').q as VQualityValues;
		expect(particlesOf(q, 'fire')).toBe(0.3);
		expect(particlesOf(q, 'weather')).toBe(TIER_PRESETS.medium.particles);
	});
});
