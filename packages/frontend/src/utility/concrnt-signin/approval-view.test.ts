/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { approvalView } from './approval-view.js';

// 旗鯖fork: コンカレントでの承認の見せ方（端末と目的で決める）。
describe('approvalView', () => {
	// 目的 3 つ × スマホか × ホーム画面か の 12 通り
	test.each([
		['signin', false, false, 'qr'],
		['signin', false, true, 'qr'],
		['signin', true, false, 'app'],
		['signin', true, true, 'app-emoji'],
		['apply', false, false, 'qr'],
		['apply', false, true, 'qr'],
		['apply', true, false, 'app-emoji'],
		['apply', true, true, 'app-emoji'],
		['link', false, false, 'qr'],
		['link', false, true, 'qr'],
		['link', true, false, 'app-emoji'],
		['link', true, true, 'app-emoji'],
	] as const)('%s / mobile=%s / standalone=%s は %s', (purpose, mobile, standalone, expected) => {
		expect(approvalView({ purpose, mobile, standalone })).toBe(expected);
	});
});
