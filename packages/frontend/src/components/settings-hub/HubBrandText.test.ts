/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { describe, expect, test } from 'vitest';
import HubBrandText from './HubBrandText.vue';

function render(text: string): HTMLElement {
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(HubBrandText, { text }) });
	app.mount(root);
	return root;
}

describe('HubBrandText', () => {
	test('names of Hataskey and its apps are drawn in the wordmark, the rest stays as it is', () => {
		const root = render('Hataskeyアプリ');
		expect(root.textContent).toBe('Hataskeyアプリ');
		expect([...root.querySelectorAll('[data-app-name]')].map(n => n.getAttribute('data-app-name'))).toEqual(['hataskey']);
	});

	test.each([
		['Hatask と Hatady', ['hatask', 'hatady']],
		['HataFeed の表示', ['hatafeed']],
		['HATabo に依頼', ['hatabo']],
		['Hataskey UI · Hatask', ['hataskey', 'hatask']],
	])('%s', (text, brands) => {
		const root = render(text);
		expect(root.textContent).toBe(text);
		expect([...root.querySelectorAll('[data-app-name]')].map(n => n.getAttribute('data-app-name'))).toEqual(brands);
	});

	test('text without a name is left alone', () => {
		const root = render('タイムラインとノート');
		expect(root.textContent).toBe('タイムラインとノート');
		expect(root.querySelector('[data-app-name]')).toBeNull();
	});
});
