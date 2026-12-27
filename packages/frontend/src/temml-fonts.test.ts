/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('数式のフォントは、build が assets の中のファイルに置き換えられる道で指す', () => {
	const css = readFileSync(`${process.cwd()}/src/Temml-Latin-Modern.css`, 'utf8');
	const urls = [...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(match => match[1]);
	expect(urls).toHaveLength(2);
	for (const url of urls) {
		// vite.config.ts の alias は「/client-assets/」で始まる道だけを packages/frontend/assets/ に向ける
		expect(url).toMatch(/^\/client-assets\//);
		expect(existsSync(url.replace('/client-assets/', `${process.cwd()}/assets/`)), url).toBe(true);
	}
});
