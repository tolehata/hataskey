/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階を移るときのトーストと読み上げの文（floor-texts.ts）。日本語の設定では、移した logic/floors.js の文と一字一句同じ。
import { afterEach, describe, expect, test } from 'vitest';
import locales from '../../../../../../locales/index.js';
import { ROLE_LOST_TEXT, announceArrive as jaArrive, announceStart as jaStart, failText as jaFail } from '../logic/floors.js';
import { announceArrive, announceStart, failText, roleLostText } from './floor-texts.js';
import { updateI18n } from '@/i18n.js';

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

afterEach(() => {
	updateI18n(locales['ja-JP']);
});

describe('floor-texts', () => {
	test('日本語の設定では、移した floors.js の文と同じ', () => {
		expect([announceStart(1), announceStart(2)]).toEqual([jaStart(1), jaStart(2)]);
		expect([announceArrive(1), announceArrive(2)]).toEqual([jaArrive(1), jaArrive(2)]);
		expect([failText(1, 2), failText(2, 1)]).toEqual([jaFail(1, 2), jaFail(2, 1)]);
		expect(roleLostText()).toBe(ROLE_LOST_TEXT);
		expect(announceStart(2)).toBe('2F 書斎へ移動しています');
		expect(failText(1, 2)).toBe('2F に上がれませんでした。もう一度お試しください');
	});

	test('英語の設定では、移動・到着・失敗・ロール喪失の文が英語になる', () => {
		updateI18n(locales['en-US']);
		expect(announceStart(1)).toBe('Moving to 1F Lounge');
		expect(announceArrive(2)).toBe('Arrived at 2F Study');
		expect(failText(1, 2)).toBe('Couldn\'t go up to 2F. Please try again');
		expect(failText(2, 1)).toBe('Couldn\'t go down to 1F. Please try again');
		expect(roleLostText()).toBe('Your role was removed, so you\'re going back to the 1F Lounge');
	});

	test.each(['zh-CN', 'zh-TW'] as const)('%s の設定では、日本語の字（かな）が出ない', lang => {
		updateI18n(locales[lang]);
		for (const text of [announceStart(1), announceStart(2), announceArrive(1), announceArrive(2), failText(1, 2), failText(2, 1), roleLostText()]) {
			expect(text).not.toBe('');
			expect(text).not.toMatch(KANA);
		}
	});
});
