/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from 'vitest';
import { HK3_COMPOSER_SHORTCUT_OPTIONS, HK3_COMPOSER_TOOL_IDS, hk3ComposerToolLabel, normalizeHk3ComposerShortcuts } from './hk3-composer-tools.js';

describe('UI S・UI C の投稿欄のツール', () => {
	it('イベントは、機能の一覧にも設定の選択肢にも無い', () => {
		expect(HK3_COMPOSER_TOOL_IDS).not.toContain('event');
		expect(HK3_COMPOSER_SHORTCUT_OPTIONS).not.toContain('event');
		for (const id of HK3_COMPOSER_TOOL_IDS) expect(hk3ComposerToolLabel(id)).toBeTruthy();
	});

	it('保存済みの event のショートカットは空き枠に直し、もう一方の枠はそのまま残す', () => {
		expect(normalizeHk3ComposerShortcuts('event', 'poll')).toEqual([null, 'poll']);
		expect(normalizeHk3ComposerShortcuts('mfm', 'event')).toEqual(['mfm', null]);
		expect(normalizeHk3ComposerShortcuts('event', 'event')).toEqual([null, null]);
	});
});
