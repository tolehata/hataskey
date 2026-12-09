/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 後処理のない低の段では、景色の状態から後ろの明るさを推し量る（小さなUI 仕様 5.5）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { estimateBackdrop } from '../backdrop-estimate.js';

const est = o => estimateBackdrop({ day: 1, overcast: 0, snow: false, exposure: 1.05, ...o });

test('night is dark and a clear day is bright', () => {
	assert.ok(est({ day: 0 }) <= 0.1);
	assert.ok(est({ day: 1 }) >= 0.6);
});

test('snow brightens the day and clouds darken it', () => {
	assert.ok(est({ snow: true }) > est({}));
	assert.ok(est({ overcast: 1 }) < est({}));
});

test('the estimate stays between 0 and 1', () => {
	for (const day of [0, 0.5, 1]) for (const overcast of [0, 1]) for (const snow of [false, true]) for (const exposure of [0, 0.5, 1.05, 3]) {
		const v = estimateBackdrop({ day, overcast, snow, exposure });
		assert.ok(v >= 0 && v <= 1, `${v}`);
	}
});
