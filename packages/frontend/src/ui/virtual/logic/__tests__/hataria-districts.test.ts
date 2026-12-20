/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DISTRICTS, cityLighting } from '../hataria-districts.js';

test('9地区。昼間の街灯は消え、深夜の灯りは夜より控えめ。雨で霞む', () => {
	assert.equal(new Set(DISTRICTS).size, 9);
	assert.equal(cityLighting(12, { capsuleDay: 1 }).lights, 0);
	assert.ok(cityLighting(2, { capsuleDay: 0 }).lights < cityLighting(21, { capsuleDay: 0 }).lights);
	assert.ok(cityLighting(12, { capsuleDay: 1, overcast: 0.8 }).fog > cityLighting(12, { capsuleDay: 1 }).fog);
});
