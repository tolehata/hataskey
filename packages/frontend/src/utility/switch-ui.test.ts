/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { switchUi } from './switch-ui.js';
import type { StoredUi } from './switch-ui.js';

const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});

beforeEach(() => {
	assign.mockClear();
	reload.mockClear();
});
afterEach(() => {
	window.localStorage.clear();
	window.history.replaceState(null, '', '/');
});

test.each<[StoredUi, string, 'assign' | 'reload']>([
	['simple', 'hataskey3', 'reload'],
	['default', 'simple', 'reload'],
	['deck', 'simple', 'reload'],
	['hataskey3', 'simple', 'assign'],
	['virtual', 'simple', 'assign'],
	['code', 'simple', 'assign'],
	['simple', 'code', 'assign'],
])('%s（今は %s）は %s で開く', (next, current, how) => {
	switchUi(next, current);
	expect(window.localStorage.getItem('ui')).toBe(next);
	expect(window.localStorage.getItem('ui_setup_completed')).toBe('true');
	expect([assign.mock.calls.length, reload.mock.calls.length]).toEqual(how === 'assign' ? [1, 0] : [0, 1]);
});

test('?ui= で開いているときは、指定の付かないトップへ移る', () => {
	window.history.replaceState(null, '', '/settings?ui=deck');
	switchUi('simple', 'deck');
	expect(assign).toHaveBeenCalledWith('/');
	expect(reload).not.toHaveBeenCalled();
});
