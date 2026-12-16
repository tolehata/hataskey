/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it } from 'vitest';
import { restoreUiC, setActiveUi, uiHistoryState } from './active-ui.js';

afterEach(() => setActiveUi(undefined));

describe('UI C の画面移動後の再読み込み', () => {
	it('一時的に UI C を開いたタブだけで、設定や HATabo の履歴を復元できる', () => {
		setActiveUi('code');
		const state = uiHistoryState('virtual', 'me');
		expect(restoreUiC(state, 'virtual', 'me')).toBe(true);
		expect(restoreUiC(null, 'virtual', 'me')).toBe(false);
		expect(restoreUiC(state, 'virtual', 'other')).toBe(false);
		expect(restoreUiC(state, 'virtual')).toBe(false);
		expect(restoreUiC(state, 'deck', 'me')).toBe(false);
	});
	it('保存済みの UI C、別の UI、利用不可で標準 UI に戻った場合に一時指定を残さない', () => {
		setActiveUi('code');
		expect(uiHistoryState('code', 'me')).toEqual({});
		setActiveUi('simple');
		expect(uiHistoryState('code', 'me')).toEqual({});
		expect(uiHistoryState('virtual', 'me')).toEqual({});
	});
});
