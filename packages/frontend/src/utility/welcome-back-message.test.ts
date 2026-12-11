/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { welcomeBackMessage } from './welcome-back-message.js';

describe('戻ってきたときのあいさつ', () => {
	test('3 つの言い方から、乱数で 1 つを選ぶ', () => {
		expect(welcomeBackMessage('旗茶', () => 0)).toBe('おかえりなさい、旗茶さん');
		expect(welcomeBackMessage('旗茶', () => 0.34)).toBe('またお会いしましたね、旗茶さん');
		expect(welcomeBackMessage('旗茶', () => 0.99)).toBe('気分はどうでしょう、旗茶さん');
	});

	test('乱数が 1 ちょうどや範囲の外でも、どれか 1 つの言い方になる', () => {
		expect(welcomeBackMessage('旗茶', () => 1)).toBe('気分はどうでしょう、旗茶さん');
		expect(welcomeBackMessage('旗茶', () => -0.2)).toBe('おかえりなさい、旗茶さん');
		expect(welcomeBackMessage('旗茶', () => Number.NaN)).toBe('おかえりなさい、旗茶さん');
	});
});
