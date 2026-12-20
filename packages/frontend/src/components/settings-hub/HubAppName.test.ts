/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h } from 'vue';
import { describe, expect, test } from 'vitest';
import HubAppName from './HubAppName.vue';

describe('HubAppName', () => {
	test('apps pages show the app name in the wordmark font', () => {
		const root = window.document.createElement('div');
		const app = createApp({ render: () => h(HubAppName, { app: 'hatask' }) });
		app.mount(root);
		const name = root.querySelector('[data-app-name="hatask"]')!;
		expect(name.textContent).toBe('Hatask');
		expect(name.querySelector('b')!.textContent).toBe('task');
		app.unmount();
		const source = readFileSync(resolve(process.cwd(), 'src/components/settings-hub/HubAppName.vue'), 'utf8');
		expect(source).toContain("'HataAppRighteous'");
	});

	test.each([['hataskey', 'Hataskey', 'key'], ['hatabo', 'HATabo', 'bo']])('%s is shown in the wordmark too', (brand, whole, tail) => {
		const root = window.document.createElement('div');
		const app = createApp({ render: () => h(HubAppName, { app: brand as never }) });
		app.mount(root);
		const name = root.querySelector(`[data-app-name="${brand}"]`)!;
		expect(name.textContent).toBe(whole);
		expect(name.querySelector('b')!.textContent).toBe(tail);
		app.unmount();
	});
});
