/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { canExposeLocalProfileBadge } from '@/misc/local-profile-badge.js';

describe('canExposeLocalProfileBadge', () => {
	test('自鯖ユーザーの有効なバッジを表示する', () => {
		expect(canExposeLocalProfileBadge(null, false, true)).toBe(true);
	});

	test('非表示設定でも本人には同期用の値を返す', () => {
		expect(canExposeLocalProfileBadge(null, true, false)).toBe(true);
	});

	test('リモートユーザーのバッジは本人扱いでも返さない', () => {
		expect(canExposeLocalProfileBadge('remote.example', true, true)).toBe(false);
	});
});
