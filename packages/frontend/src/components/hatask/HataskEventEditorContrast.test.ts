/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/pages/hatask.vue'), 'utf8');

function rule(selector: string): string {
	const start = source.indexOf(`${selector}{`);
	expect(start, selector).toBeGreaterThanOrEqual(0);
	return source.slice(start, source.indexOf('}', start) + 1);
}

describe('Hatask event details editor contrast', () => {
	// 2026-11-21 利用者の指摘: 公開範囲のボタンに文字色の指定が無く、ブラウザ既定のボタン色（本体が暗いテーマだと白）になり、
	// 明るいテーマの背景で読めなかった。まわりの文字色（テーマの文字色）を使う
	test('the visibility choices take the surrounding text colour instead of the browser button colour', () => {
		expect(rule('.htk-vis-o')).toContain('color:inherit');
		expect(rule('.htk-vis-o.on')).not.toMatch(/(^|[;{])color:/u);
	});
});
