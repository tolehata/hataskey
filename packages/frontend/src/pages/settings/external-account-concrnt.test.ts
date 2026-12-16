/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: ページと本物の ConcrntSettings をつないで、別のタブからサブキーを入力し直せることを確かめる。
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import ExternalAccountPage from './external-account.vue';
import { i18n } from '@/i18n.js';

vi.mock('@/components/external-account/MisskeyConnection.vue', () => ({ default: { props: ['section'], render: () => null } }));
vi.mock('@/utility/concrnt/consent.js', () => ({ requestConcrntConsent: vi.fn(async () => true) }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const vue = await import('vue');
	return {
		concrntState: vue.reactive({
			initialized: true, busy: false, status: 'reauth', server: null, error: null,
			connection: { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' },
			settings: { enabled: true, save: 'device', profile: 'main', notifications: true, popups: true },
			profiles: [{ id: 'main', uri: 'world.concrnt.p/main', name: 'メイン', visibility: 'public-observed' }],
		}),
		initializeConcrnt: vi.fn(async () => {}), checkConcrntDomain: vi.fn(), linkConcrnt: vi.fn(),
		updateConcrntSettings: vi.fn(), unlinkConcrnt: vi.fn(), recheckConcrnt: vi.fn(), clearConcrntCache: vi.fn(),
	};
});
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => `https://proxy.example/?url=${encodeURIComponent(url)}`, getStaticImageUrl: (url: string) => `https://proxy.example/?url=${encodeURIComponent(url)}` }));
vi.mock('@/instance.js', () => ({ instance: { name: '検証サーバー' } }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@@/js/config.js', () => ({ instanceName: 'fallback.example', lang: 'ja-JP', version: 'test' }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));

let cleanup = () => {};

async function flush() { for (let tick = 0; tick < 5; tick++) { await Promise.resolve(); await nextTick(); } }

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('entering the subkey again from the display tab opens the first step on the account tab', async () => {
	const target = window.document.createElement('main');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ExternalAccountPage, { tab: 'display' }) });
	app.component('SearchMarker', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkA', { props: ['to'], setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();

	const copy = i18n.ts._hata._externalAccount;
	const activeTab = () => target.querySelector('nav button[aria-pressed="true"]')?.getAttribute('aria-label');
	expect(activeTab()).toBe(copy.tabDisplay);
	expect(target.querySelector('input[type="text"]')).toBeNull();

	const again = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === i18n.ts._hata._concrnt._settings.reenterSubkey);
	expect(again).toBeDefined();
	again!.click();
	await flush();

	expect(activeTab()).toBe(copy.tabAccount);
	expect(target.querySelector('[aria-current="step"]')?.textContent).toContain('1');
	const domain = target.querySelector<HTMLInputElement>('input[type="text"]');
	expect(domain?.value).toBe('social.example');
	expect(window.document.activeElement).toBe(domain);
});
