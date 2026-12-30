/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import Games from './games.vue';
import locales from '../../../../locales/index.js';
import MkA from '@/components/global/MkA.vue';
import { i18n, updateI18n } from '@/i18n.js';
import { ROUTE_DEF } from '@/router.definition.js';
import type { HataGoesHost } from '@/utility/hatagoes-context.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hatagoesAppForPath } from '@/utility/hatagoes-navigation.js';

const router = vi.hoisted(() => ({ pushByPath: vi.fn() }));
const loadStudio = vi.hoisted(() => vi.fn());
const config = vi.hoisted(() => ({ lang: 'ja-JP', version: 'test', url: 'https://example.invalid' }));
vi.mock('@@/js/config.js', () => config);
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: false, iAmModerator: false }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/router.js', () => ({ useRouter: () => router }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/pages/timeline.vue', () => ({ default: {} }));
vi.mock('@/pages/_loading_.vue', () => ({ default: {} }));
vi.mock('@/pages/_error_.vue', () => ({ default: {} }));
vi.mock('@/pages/sponge-studio/index.vue', () => {
	loadStudio();
	return { __esModule: true, default: { render: () => h('canvas') } };
});

const host = window.document.createElement('div');
const originalLocale = i18n.locale;
let app: ReturnType<typeof createApp>;
afterEach(() => {
	app.unmount();
	host.remove();
	config.lang = 'ja-JP';
	updateI18n(originalLocale);
});

function mountGames(embedded = false) {
	window.document.body.append(host);
	app = createApp(Games);
	app.component('PageWithHeader', defineComponent({
		setup(_, { slots }) {
			return () => h('main', slots.default?.());
		},
	}));
	app.component('MkA', MkA);
	if (embedded) app.provide(HATA_GOES_HOST, {} as HataGoesHost);
	app.mount(host);
}

test('未ログインでも既存の2作とつみつみハタキュの次に工房の名前を表示し、選んでから工房を読み込む', async () => {
	mountGames();
	const links = Array.from(host.querySelectorAll('a'));
	expect(links.map(link => link.getAttribute('href'))).toEqual(['/bubble-game', '/reversi', '/hatakyu-tower', '/sponge-studio']);
	expect(links[2].textContent?.trim()).toBe(i18n.ts._hata._games._tower.title);
	const banner = links[3];
	expect(banner.textContent?.trim()).toBe(i18n.ts._hata._games._sponge.title);
	expect(banner.tabIndex).toBe(0);
	banner.focus();
	expect(window.document.activeElement).toBe(banner);
	expect(loadStudio).not.toHaveBeenCalled();
	banner.click();
	expect(router.pushByPath).toHaveBeenCalledWith('/sponge-studio', null);

	const route = ROUTE_DEF.find(entry => entry.path === '/sponge-studio');
	expect(route?.loginRequired).toBe(false);
	app.unmount();
	app = createApp(route!.component);
	app.mount(host);
	await vi.waitFor(() => expect(host.querySelector('canvas')).not.toBeNull());
	expect(loadStudio).toHaveBeenCalledOnce();
});

test('HataGoes の中にはゲームの入口を設けず、工房を埋め込まない', () => {
	mountGames(true);
	expect(host.querySelector('a')).toBeNull();
	expect(hatagoesAppForPath('/sponge-studio')).toBeNull();
});

test.each(Object.keys(locales))('%s の工房名は実際の訳に合わせて読み上げと文字サイズを切り替える', lang => {
	config.lang = lang;
	updateI18n(locales[lang]);
	mountGames();
	const title = host.querySelector<HTMLElement>('a[href="/sponge-studio"] > span');
	const expected = locales[lang]._hata._games._sponge.title;
	expect(title?.textContent?.trim()).toBe(expected);
	if (lang !== 'en-US' && expected === locales['en-US']._hata._games._sponge.title) {
		expect(title?.lang).toBe('en');
	} else {
		expect(title?.lang).toBe(lang === 'ja-KS' ? 'ja-JP' : lang);
	}
});
