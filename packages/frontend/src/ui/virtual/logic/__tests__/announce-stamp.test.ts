/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの日付と時刻（announce-stamp.js）。2026/12/04 の形で、月日も時刻も 2 桁にそろえる。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { announceStamp, announceStampParts } from '../announce-stamp.js';

test('the stamp is the year, month and day with slashes, then the time', () => {
	assert.equal(announceStamp(new Date(2026, 11, 4, 10, 0).getTime()), '2026/12/04 10:00');
	assert.equal(announceStamp(new Date(2026, 0, 9, 7, 5).getTime()), '2026/01/09 07:05');
	assert.equal(announceStamp(new Date(2025, 11, 31, 23, 59).getTime()), '2025/12/31 23:59');
});

test('the date and the time come apart, so the date can be drawn larger than the rest', () => {
	assert.deepEqual(announceStampParts(new Date(2026, 0, 9, 7, 5).getTime()), { date: '2026/01/09', time: '07:05' });
});
