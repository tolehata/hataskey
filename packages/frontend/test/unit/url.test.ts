/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { isDisguisedExternalPath, tryParseUrl } from '@@/js/url.js';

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
