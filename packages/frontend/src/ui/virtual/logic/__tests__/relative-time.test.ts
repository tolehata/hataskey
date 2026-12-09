/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 投稿の時刻（本物の MkTime の「〜前」と同じ区切りと丸め、ja-JP の _ago の文言）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { relativeTime } from '../relative-time.js';

test('just now covers a few seconds either side', () => {
	assert.equal(relativeTime(0), 'たった今');
	assert.equal(relativeTime(9), 'たった今');
	assert.equal(relativeTime(-3), 'たった今');
});

test('seconds and minutes are floored', () => {
	assert.equal(relativeTime(10), '10秒前');
	assert.equal(relativeTime(59.9), '59秒前');
	assert.equal(relativeTime(60), '1分前');
	assert.equal(relativeTime(3599), '59分前');
});

test('hours and days are rounded', () => {
	assert.equal(relativeTime(3600), '1時間前');
	assert.equal(relativeTime(5400), '2時間前');
	assert.equal(relativeTime(86399), '24時間前');
	assert.equal(relativeTime(86400), '1日前');
	assert.equal(relativeTime(86400 * 2.6), '3日前');
});

test('a time ahead of the clock reads as the future', () => {
	assert.equal(relativeTime(-4), '未来');
});
