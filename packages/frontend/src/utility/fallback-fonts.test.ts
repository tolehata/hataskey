/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FALLBACK_FONT_STYLESHEETS, loadFallbackFonts } from './fallback-fonts.js';

describe('loadFallbackFonts', () => {
	test('書体の CSS を 1 度だけ足す', () => {
		const doc = window.document.implementation.createHTMLDocument('');
		loadFallbackFonts(doc);
		loadFallbackFonts(doc);
		expect([...doc.head.querySelectorAll('link[rel="stylesheet"]')].map(link => link.getAttribute('href'))).toEqual([...FALLBACK_FONT_STYLESHEETS]);
	});

	test('最初の描画を止める @import には戻さない', () => {
		expect(readFileSync('src/style.scss', 'utf8')).not.toMatch(/@import url\(["']?https?:/);
	});
});
