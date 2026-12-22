/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick } from 'vue';
import { expect, test, vi } from 'vitest';
import HataskFlowerZukan from './HataskFlowerZukan.vue';
import type { HataskZukanData } from './HataskFlowerZukan.vue';
import type { Locale } from '../../../../../locales/index.js';

vi.mock('@/i18n.js', async () => {
	const { default: catalog } = await import('../../../../../locales/ja-JP.yml?raw');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(catalog) as Locale) };
});
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/utility/hatask-flower-v2.js', () => ({ renameHataskFlower: vi.fn() }));
vi.mock('@/components/MkModal.vue', () => ({ default: {} }));

test('counts the entire catalog, including the final slot, and ignores duplicate and limited flowers', async () => {
	const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
	const catalog = seasons.flatMap(season => Array.from({ length: 50 }, (_, i) => ({
		id: season.slice(0, 2) + (i + 1), name: String(i + 1), season, emoji: '🌼', rare: false, hanakotoba: '希望',
	})));
	const last = { ...catalog[49], speciesId: 'sp50', nickname: 'みどり', harvestedAt: '2026-04-05T18:00:00Z' };
	const zukan: HataskZukanData = {
		catalog, unlockedSeasons: [...seasons], seedAvailable: [], seedClaimed: ['summer'], rareSeeds: [],
		entries: [last, { ...last, id: 'repeat' }, { ...last, id: 'reward', speciesId: 'limited-dimorphotheca' }],
	};
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(HataskFlowerZukan, { zukan, season: 'spring' }) });
	app.mount(root);
	try {
		const tabs = root.querySelectorAll<HTMLButtonElement>('[role="tab"]');
		expect(tabs).toHaveLength(4);
		expect(root.querySelector('header')?.textContent).toContain('1/200');
		expect(tabs[0].textContent).toContain('1/50');
		expect(root.querySelector('[role="tabpanel"] button:last-child')?.textContent).toContain('みどり');
		for (const [index, season] of seasons.entries()) {
			tabs[index].click();
			await nextTick();
			const buttons = root.querySelectorAll('[role="tabpanel"] button');
			expect(buttons).toHaveLength(50);
			expect(buttons[49].querySelector('img')?.getAttribute('src')).toBe('/client-assets/hatask/flowers/' + season.slice(0, 2) + '50.webp');
		}
	} finally {
		app.unmount();
	}
});
