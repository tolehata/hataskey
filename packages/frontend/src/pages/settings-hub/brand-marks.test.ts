/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import pageSource from './HubPage.vue?raw';

vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { settingCategories } = await import('@/settings/catalog.js');

describe('Hataskey のロゴと名前の字', () => {
	const pages = settingCategories.flatMap(category => category.pages);

	test('every Hataskey tab carries the Hataskey brand, so it is drawn with the logo and the wordmark', () => {
		const hata = pages.filter(page => page.label === 'Hataskey');
		expect(hata.map(page => page.path)).toEqual(expect.arrayContaining([
			'account/hata', 'timeline/hata', 'post/hata', 'mute/hata', 'look/hata', 'notify/hata',
		]));
		expect(hata.filter(page => page.app !== 'hataskey').map(page => page.path)).toEqual([]);
	});

	test('tabs draw the Hataskey logo in place of the icon', () => {
		expect(pageSource).toMatch(/<HataAppLogo v-if="item\.app === 'hataskey'"/);
	});
});

describe('検索の結果の場所', () => {
	test('ページの名前の中の Hataskey・アプリの名前は、ロゴの字で出す', async () => {
		const source = (await import('@/components/settings-hub/SetHitRow.vue?raw')).default;
		expect(source).toMatch(/<HubBrandText :text="hit\.page\.label"\/>/);
	});
});
