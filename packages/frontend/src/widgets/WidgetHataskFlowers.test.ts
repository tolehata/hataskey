/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h } from 'vue';
import { expect, test, vi } from 'vitest';
import WidgetHataskFlowers from './WidgetHataskFlowers.vue';
import type { Locale } from '../../../../locales/index.js';

const { getState } = vi.hoisted(() => ({ getState: vi.fn() }));

vi.mock('@/i18n.js', async () => {
	const { default: catalog } = await import('../../../../locales/ja-JP.yml?raw');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(catalog) as Locale) };
});
vi.mock('./widget.js', () => ({ useWidgetPropsManager: () => ({ widgetProps: { transparent: false, showHeader: true }, configure: vi.fn() }) }));
vi.mock('@/components/MkContainer.vue', () => ({ default: { render(this: { $slots: { default?: () => unknown } }) { return this.$slots.default?.(); } } }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: vi.fn() }) }));
vi.mock('@/utility/hatagoes-navigation.js', () => ({ hatagoesUrl: (path: string) => path }));
vi.mock('@/utility/hatask-flower-v2.js', () => ({ getHataskFlowerState: getState, pourHataskFlower: vi.fn(), HATASK_FLOWER_STATE_EVENT: 'hatask-flower-state' }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation: { value: false } } } }));

test.each([
	{ name: '1 つも収穫していなければ、どこにも付けない', harvested: [], expected: [] },
	{ name: 'いちばん新しく収穫した花にだけ付ける', harvested: ['sp1', 'sp2'], expected: ['sp2'] },
])('新しい花の印は、$name', async ({ harvested, expected }) => {
	const catalog = ['sp1', 'sp2', 'sp3'].map(id => ({ id, name: id, season: 'spring', emoji: '🌼', rare: false, hanakotoba: '希望' }));
	const entries = harvested.map((id, i) => ({ ...catalog.find(item => item.id === id)!, id: `entry-${id}`, speciesId: id, harvestedAt: `2026-04-0${i + 1}T00:00:00Z` }));
	getState.mockResolvedValue({
		drops: 0, today: { todo: 0, hatady: 0, login: 0 }, caps: { todo: 5, hatady: 10, login: 1 },
		flower: { id: 'f', speciesId: 'sp1', name: 'sp1', season: 'spring', progress: 0, totalMinutes: 0, targetMinutes: 60 },
		festival: { season: 'spring' },
		zukan: { catalog, entries, unlockedSeasons: ['spring'], seedAvailable: [], seedClaimed: [], rareSeeds: [] },
	});
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(WidgetHataskFlowers, { widget: { id: 'w', data: {} } }) });
	app.mount(root);
	try {
		await vi.waitFor(() => expect(root.querySelectorAll('button[title] img')).toHaveLength(3));
		const chips = [...root.querySelectorAll('button[title]')];
		expect(chips.flatMap((chip, i) => chip.querySelector('span[aria-label]') ? [catalog[i].id] : [])).toEqual(expected);
	} finally {
		app.unmount();
	}
});

test('花の画面が読んだ状態が届いている間は自分では読まず、届かなくなれば 1 分後に読む', async () => {
	vi.useFakeTimers();
	const state = {
		drops: 0, today: { todo: 0, hatady: 0, login: 0 }, caps: { todo: 5, hatady: 10, login: 1 },
		flower: { id: 'f', speciesId: 'sp1', name: 'sp1', season: 'spring', progress: 0, totalMinutes: 0, targetMinutes: 60 },
		festival: { season: 'spring' },
		zukan: { catalog: [], entries: [], unlockedSeasons: ['spring'], seedAvailable: [], seedClaimed: [], rareSeeds: [] },
	};
	getState.mockReset().mockResolvedValue(state);
	const app = createApp({ render: () => h(WidgetHataskFlowers, { widget: { id: 'w', data: {} } }) });
	app.mount(window.document.createElement('div'));
	try {
		expect(getState).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(30_000);
		for (let i = 0; i < 5; i++) {
			window.dispatchEvent(new CustomEvent('hatask-flower-state', { detail: state }));
			await vi.advanceTimersByTimeAsync(59_000);
		}
		expect(getState).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(getState).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(getState).toHaveBeenCalledTimes(3);
	} finally {
		app.unmount();
		vi.useRealTimers();
	}
});

test('タブが隠れている間は読まず、戻ったらすぐ 1 回読む', async () => {
	vi.useFakeTimers();
	const hidden = vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(true);
	getState.mockReset().mockRejectedValue(new Error('offline'));
	const app = createApp({ render: () => h(WidgetHataskFlowers, { widget: { id: 'w', data: {} } }) });
	app.mount(window.document.createElement('div'));
	try {
		await vi.advanceTimersByTimeAsync(600_000);
		expect(getState).toHaveBeenCalledTimes(1);
		hidden.mockReturnValue(false);
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(getState).toHaveBeenCalledTimes(2);
	} finally {
		app.unmount();
		hidden.mockRestore();
		vi.useRealTimers();
	}
});
