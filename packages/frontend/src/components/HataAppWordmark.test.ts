/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { afterEach, expect, test } from 'vitest';
import HataAppWordmark from './HataAppWordmark.vue';
import type { HataBrand } from '@/utility/hata-app-brand.js';

let app: ReturnType<typeof createApp> | null = null;
let host: HTMLElement | null = null;

function mount(brand: HataBrand): HTMLElement {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(HataAppWordmark, { app: brand }) });
	app.mount(host);
	return host;
}

afterEach(() => { app?.unmount(); host?.remove(); app = null; host = null; });

test.each([
	['hataskey', 'Hatas', 'key'],
	['hatabo', 'HATa', 'bo'],
	['hatask', 'Ha', 'task'],
] as const)('%s の名前を、前と後ろに分けて出す', (brand, head, tail) => {
	const root = mount(brand);
	const mark = root.querySelector<HTMLElement>(`[data-app=${brand}]`);
	expect(mark?.textContent).toBe(head + tail);
	expect(mark?.lastElementChild?.textContent).toBe(tail);
});
