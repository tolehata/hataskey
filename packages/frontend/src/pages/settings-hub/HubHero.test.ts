/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, ref } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { SettingPage } from '@/settings/catalog.js';

vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { default: HubHero } = await import('./HubHero.vue');
const { settingChangerKey } = await import('@/settings/change.js');

let app: ReturnType<typeof createApp> | null = null;
let host: HTMLElement | null = null;

function mount(page: Partial<SettingPage>): HTMLElement {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(HubHero, { icon: 'ti ti-apps', label: 'アプリ', page: { groups: [], icon: 'ti ti-x', ...page } as SettingPage, from: 'below' }) });
	app.provide(settingChangerKey, { revision: ref(0) } as never);
	app.mount(host);
	return host;
}

afterEach(() => { app?.unmount(); host?.remove(); app = null; host = null; });

describe('見出しのロゴと名前の字', () => {
	test('アプリのページは、アプリのロゴと名前の字を見出しに出す', () => {
		const root = mount({ path: 'apps/hatask', label: 'Hatask', app: 'hatask' });
		expect(root.querySelector('header [data-app=hatask]')).not.toBeNull();
		expect(root.querySelector('h1 [data-app-name=hatask]')?.textContent).toBe('Hatask');
		expect(root.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('アプリ Hatask');
		expect(root.querySelector('.ti-apps')).toBeNull();
	});

	test('アプリでないページと Hataskey のタブは、カテゴリーの絵と名前のまま', () => {
		for (const page of [{ path: 'apps/quake', label: 'Quake' }, { path: 'look/hata', label: 'Hataskey', app: 'hataskey' as const }]) {
			const root = mount(page);
			expect(root.querySelector('.ti-apps'), page.path).not.toBeNull();
			expect(root.querySelector('h1 [data-app-name]'), page.path).toBeNull();
			app?.unmount(); host?.remove(); app = null; host = null;
		}
	});
});
