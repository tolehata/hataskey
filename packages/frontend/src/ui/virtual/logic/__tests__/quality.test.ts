/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { TIER_PRESETS, recommendTier, loadQuality, saveQuality, qualityFor, customize } from '../quality.js';

const memoryStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the tier presets carry the table values', () => {
	assert.deepEqual(TIER_PRESETS.low, { pixelRatio: 0.6, sea: 1, bloom: false, lensFlare: false, dof: false, shadows: false, sunShadow: 512, particles: 0.35, plantSway: true, glassBlur: false, fpsCap: 30 });
	assert.equal(TIER_PRESETS.medium.pixelRatio, 0.8);
	assert.equal(TIER_PRESETS.high.sea, 2);
});

test('every tier casts sun shadows, sharper as the tier rises', () => {
	assert.deepEqual([TIER_PRESETS.low.sunShadow, TIER_PRESETS.medium.sunShadow, TIER_PRESETS.high.sunShadow], [512, 1024, 2048]);
});

test('only the high tier turns on the lens flare, focus blur and fire shadows', () => {
	for (const k of ['lensFlare', 'dof', 'shadows']) {
		assert.equal(TIER_PRESETS.medium[k], false, `medium ${k}`);
		assert.equal(TIER_PRESETS.high[k], true, `high ${k}`);
	}
	assert.equal(TIER_PRESETS.medium.bloom, true);
});

test('recommendTier picks by device and backend', () => {
	assert.equal(recommendTier({ backend: 'WebGL2', isMobile: true, memoryGb: null }), 'low');
	assert.equal(recommendTier({ backend: 'WebGPU', isMobile: true, memoryGb: null }), 'medium');
	assert.equal(recommendTier({ backend: 'WebGL2', isMobile: false, memoryGb: 8 }), 'medium');
	assert.equal(recommendTier({ backend: 'WebGPU', isMobile: false, memoryGb: 8 }), 'high');
	assert.equal(recommendTier({ backend: 'WebGPU', isMobile: false, memoryGb: 2 }), 'low');
});

test('recommendTier also looks at the screen size', () => {
	assert.equal(recommendTier({ backend: 'WebGL2', isMobile: false, memoryGb: 8, screenPx: 11_289_600 }), 'low');
	assert.equal(recommendTier({ backend: 'WebGL2', isMobile: false, memoryGb: 8, screenPx: 4_000_000 }), 'medium');
	assert.equal(recommendTier({ backend: 'WebGPU', isMobile: false, memoryGb: 8, screenPx: 11_289_600 }), 'high');
});

test('quality settings round-trip through storage', () => {
	const s = memoryStorage();
	saveQuality(s, { tier: 'medium', custom: null });
	assert.deepEqual(loadQuality(s), { tier: 'medium', custom: null });
});

test('loadQuality returns null for broken JSON or a throwing storage', () => {
	const broken = memoryStorage();
	broken.setItem('campfire-mock:quality', '{not json');
	assert.equal(loadQuality(broken), null);
	const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
	assert.equal(loadQuality(throwing), null);
	assert.doesNotThrow(() => saveQuality(throwing, { tier: 'low', custom: null }));
});

test('with nothing saved, the recommended tier is used and shown as 推奨', () => {
	const r = qualityFor(null, 'medium');
	assert.equal(r.tier, 'medium');
	assert.equal(r.label, '推奨');
	assert.equal(r.auto, true);
	assert.deepEqual(r.q, TIER_PRESETS.medium);
});

test('reduced motion halves the particles and stills the plants on presets, not on custom choices', () => {
	const r = qualityFor(null, 'high', { reduceMotion: true });
	assert.equal(r.q.particles, 0.5);
	assert.equal(r.q.plantSway, false);
	const custom = qualityFor({ tier: 'high', custom: { ...TIER_PRESETS.high, particles: 0.8 } }, 'high', { reduceMotion: true });
	assert.equal(custom.q.particles, 0.8);
	assert.equal(custom.q.plantSway, true);
});

test('a chosen tier shows its name; changing one item makes it カスタム', () => {
	assert.equal(qualityFor({ tier: 'low', custom: null }, 'high').label, '低');
	const changed = customize(qualityFor({ tier: 'low', custom: null }, 'high'), 'bloom', true);
	assert.equal(changed.tier, 'low');
	assert.deepEqual(changed.custom, { ...TIER_PRESETS.low, bloom: true });
	assert.equal(qualityFor(changed, 'high').label, 'カスタム');
});

test('a tier lowered by the startup fps check is remembered as 推奨', () => {
	const s = memoryStorage();
	saveQuality(s, { tier: 'low', custom: null, auto: true });
	const loaded = loadQuality(s);
	assert.equal(loaded.auto, true);
	assert.equal(qualityFor(loaded, 'high').label, '推奨');
	assert.equal(qualityFor(loaded, 'high').tier, 'low');
});
