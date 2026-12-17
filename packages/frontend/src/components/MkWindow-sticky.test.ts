/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// 単位の無い 0 だと、中のページの calc(100cqh - (var(--MI-stickyTop) + …)) が丸ごと無効になる
test('ウィンドウが中のページへ渡す上下の余白は、長さとして計算できる値にする', () => {
	const source = readFileSync('src/components/MkWindow.vue', 'utf8');
	const values = [...source.matchAll(/--MI-sticky(?:Top|Bottom):\s*([^;]+);/g)].map(match => match[1]);
	expect(values).toEqual(['0px', '0px']);
});
