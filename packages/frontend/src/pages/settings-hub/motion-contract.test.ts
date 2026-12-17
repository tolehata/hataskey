/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const roots = ['src/pages/settings-hub', 'src/components/settings-hub'];
const files = roots.flatMap(root => readdirSync(resolve(root), { recursive: true, encoding: 'utf8' })
	.filter(name => /\.(vue|ts|scss)$/.test(name) && !name.endsWith('.test.ts'))
	.map(name => join(root, name)));

// 設定の画面では、端末やアプリの「動きを減らす」にかかわらず動きを再生する（利用者の指定）。
// ほかの 3 つは、ウィンドウやデッキの列の中でも、枠の外へはみ出さず、外側を動かさず、テーマの色のまま描くための決まり
const banned: Record<string, RegExp> = {
	'動きを減らす設定を見ない': /prefers-reduced-motion|prefer\.[sr]\.animation\b/,
	'画面ごと動かさない': /scrollIntoView/,
	'画面の端に固定しない': /position:\s*fixed/,
	'テーマの色を定義しない': /--hl-[\w-]+['"`]?\s*:/,
};

describe('新しい設定画面の描き方の決まり', () => {
	test('調べる対象がある', () => {
		expect(files).toContain(join(roots[0], 'index.vue'));
		expect(files).toContain(join(roots[1], 'SetRows.vue'));
	});

	test.each(Object.entries(banned))('%s', (_, pattern) => {
		expect(files.filter(file => pattern.test(readFileSync(resolve(file), 'utf8')))).toEqual([]);
	});
});
