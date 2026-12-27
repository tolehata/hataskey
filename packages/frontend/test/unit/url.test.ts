/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { isDisguisedExternalPath, maybeMakeRelative, tryParseUrl } from '@@/js/url.js';

describe('tryParseUrl', () => {
	test('parses an absolute URL', () => {
		expect(tryParseUrl('https://example.com/path')?.href).toBe('https://example.com/path');
	});

	test('parses a relative URL against a base URL', () => {
		expect(tryParseUrl('/path', 'https://example.com/base')?.href).toBe('https://example.com/path');
	});

	test('returns null for an invalid URL', () => {
		expect(tryParseUrl('https://[invalid')).toBeNull();
	});
});

describe('isDisguisedExternalPath', () => {
	const base = 'https://hata.example/timeline?x=1';

	test.each(['/\\other.example/x', '/\t/other.example/x', '//other.example/x', ' //other.example/x', '\\\\other.example', '/\n\\other.example'])('detects %j', path => {
		expect(isDisguisedExternalPath(path, base)).toBe(true);
	});

	test.each(['/', '/hatask?tab=todo&notice=todo#a', '/notes/abc', '/@user@other.example', '?a=1', '#a', '//hata.example/notes/a', '/search?q=\\\\other.example'])('allows the local path %j', path => {
		expect(isDisguisedExternalPath(path, base)).toBe(false);
	});

	test('does not treat a plain external URL as disguised', () => {
		expect(isDisguisedExternalPath('https://other.example/notes/a', base)).toBe(false);
	});
});

describe('maybeMakeRelative', () => {
	const base = 'https://hata.example';

	test('makes a URL of the same origin relative', () => {
		expect(maybeMakeRelative('https://hata.example/notes/a?b=1#c', base)).toBe('/notes/a?b=1#c');
		expect(maybeMakeRelative('https://hata.example', base)).toBe('/');
	});

	test.each(['https://hata.example//other.example/x', 'https://hata.example/\\other.example', 'https://hata.example/\t/other.example', 'https://hata.example/.//other.example'])('keeps %j absolute, because its path would point to another site', url => {
		const result = maybeMakeRelative(url, base);
		expect(result).toBe(url);
		expect(new URL(result, base).origin).toBe(base);
	});

	test('keeps an external URL as is', () => {
		expect(maybeMakeRelative('https://other.example/a', base)).toBe('https://other.example/a');
	});
});
