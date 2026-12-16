/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { safeReturnTo } from './return-to.js';

test.each([
	['/', '/'],
	['/notes/1?a=b&c=//d#e', '/notes/1?a=b&c=//d#e'],
	[`${window.location.origin}/notes/1?a=b#c`, '/notes/1?a=b#c'],
])('自分のサイトの中の %s は %s にする', (value, expected) => {
	expect(safeReturnTo(value)).toBe(expected);
});

test.each([
	'https://evil.example', 'https://evil.example/notes/1', '//evil.example', '/\\evil.example', '\\\\evil.example', '/\t/evil.example', '/.//evil.example',
	'javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', `blob:${window.location.origin}/x`, 'http://', '',
])('ほかのサイト・開けない移動先 %j は / にする', value => {
	expect(safeReturnTo(value)).toBe('/');
});

test.each(['/signin/concrnt', '/signin/concrnt?n=1#id_token=x'])('着地のページ自身 %s は / にする', value => {
	expect(safeReturnTo(value)).toBe('/');
});

test('文字でない値は / にする', () => {
	expect(safeReturnTo(undefined)).toBe('/');
	expect(safeReturnTo(null)).toBe('/');
});
