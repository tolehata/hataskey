/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 雲の量の決まり（遠景の設計 5.4）：晴れでも少し、雨・雪ではほぼ一面。天気の強さに沿ってなめらかに増える。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cloudCover } from '../cloud-cover.js';

test('a clear sky still carries a few clouds', () => assert.equal(cloudCover({ kind: 'clear', intensity: 0 }), 0.18));
test('heavy rain covers almost the whole sky', () => assert.equal(cloudCover({ kind: 'rainHeavy', intensity: 1 }), 0.95));
test('every kind fades to the clear amount at zero intensity (the weather swaps kind only there)', () => {
	for (const kind of ['wind', 'sakura', 'leaves', 'rainLight', 'rainHeavy', 'snow']) assert.equal(cloudCover({ kind, intensity: 0 }), 0.18);
});
test('wet weather never thins out as it grows stronger', () => {
	for (const kind of ['rainLight', 'rainHeavy', 'snow']) for (let i = 0; i < 1; i += 0.1) assert.ok(cloudCover({ kind, intensity: i + 0.1 }) >= cloudCover({ kind, intensity: i }));
});
test('an unknown weather counts as clear', () => assert.equal(cloudCover({ kind: 'fog', intensity: 1 }), 0.18));
