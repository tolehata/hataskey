/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 外観 › テーマのページを、本物の項目・保存先で描く
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), confirm: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(() => new Promise(() => undefined)) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { default: SetRows } = await import('./SetRows.vue');
const { openPanelKey } = await import('./open-panel.js');
const { pageOf } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { resetThemeSource, themeSource } = await import('@/settings/theme-source.js');
const { themeMovedMeta } = await import('@/theme/theme-moved.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let root: HTMLElement;
let unmount = () => {};
const openPanel = vi.fn();

async function mount(): Promise<void> {
	unmount();
	root = window.document.createElement('div');
	window.document.body.append(root);
	const page = pageOf('look/theme')!;
	const app = createApp({ render: () => page.groups.map(group => h(SetRows, { rows: group.rows })) });
	app.provide(settingChangerKey, createSettingChanger());
	app.provide(openPanelKey, openPanel);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

/** Misskey の組み込みのテーマは読み込みを待つ */
async function settle(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		await new Promise(resolve => window.setTimeout(resolve, 10));
		await nextTick();
	}
}

const item = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`);
const tabs = () => [...item('themeSource')!.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const tab = (source: string) => item('themeSource')!.querySelector<HTMLButtonElement>(`[data-source="${source}"]`)!;
const listed = (key: string) => [...(item(key)?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	themeMovedMeta.value = null;
	resetThemeSource();
	openPanel.mockReset();
});
afterEach(() => {
	unmount();
	themeMovedMeta.value = null;
	resetThemeSource();
});

describe('外観 › テーマ', () => {
	test('shows three sources and locks Misskey after moving', async () => {
		await mount();
		expect(tabs().map(t => t.textContent!.trim())).toEqual(['Hataskey', 'Misskey', '追加']);
		tab('misskey').click();
		await settle();
		expect(listed('themeLight').length + listed('themeDark').length).toBe(37);
		expect(root.querySelector('[data-theme-locked]')).toBeNull();
		expect(tab('misskey').querySelector('.ti-lock')).toBeNull();

		themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		await settle();
		expect(tab('misskey').querySelector('.ti-lock')).not.toBeNull();
		const locked = root.querySelector<HTMLElement>('[data-theme-locked]')!;
		expect(locked.textContent).toContain('Misskey のテーマは使用できません');
		expect(item('themeLight')).toBeNull();
		expect(item('themeDark')).toBeNull();
		expect(item('themeFix')).toBeNull();
		locked.querySelector('button')!.click();
		expect(openPanel.mock.calls[0][0].key).toBe('themeInstall');
	});

	test('Hataskey のタブには Hataskey のテーマだけが並び、読みやすさの調整は出ない', async () => {
		themeSource.value = 'hataskey';
		await mount();
		const ids = [...listed('themeLight'), ...listed('themeDark')].map(el => el.dataset.themeId);
		expect(ids.filter(id => !id?.startsWith('hata-bambu-'))).toHaveLength(24);
		expect(ids.filter(id => id?.startsWith('hata-bambu-'))).toEqual(['hata-bambu-light', 'hata-bambu-dark']);
		expect(ids.every(id => id!.startsWith('hata-'))).toBe(true);
		expect(item('themeFix')).toBeNull();
		tab('user').click();
		await settle();
		expect(item('themeFix')).not.toBeNull();
	});

	test('一覧で選ぶと、そのテーマをライトに使い、選んだ印が付く', async () => {
		themeSource.value = 'hataskey';
		await mount();
		const sakura = listed('themeLight').find(el => el.dataset.themeId === 'hata-sakura')!;
		sakura.click();
		await settle();
		expect(prefer.s.lightTheme!.id).toBe('hata-sakura');
		expect(sakura.getAttribute('aria-checked')).toBe('true');
	});

	test('ガラスを選ぶと使用中の配色に応じて竹林を切り替え、時間指定も引き継ぐ', async () => {
		const { store } = await import('@/store.js');
		const { activeBambuSky } = await import('@/theme/bambu-theme.js');
		themeSource.value = 'hataskey';
		await mount();
		for (const [key, scheme, sky] of [['themeLight', 'light', 'morning'], ['themeDark', 'dark', 'night']]) {
			store.set('darkMode', scheme === 'dark');
			const glass = listed(key)[0];
			expect(glass.dataset.themeId).toBe('hata-bambu-' + scheme);
			expect(glass.querySelector('[data-bambu-sky]')?.getAttribute('data-bambu-sky')).toBe(sky);
			glass.click();
			await settle();
			expect(glass.getAttribute('aria-checked')).toBe('true');
			expect(activeBambuSky('off')).toBe(sky);
			expect(activeBambuSky('dusk')).toBe('dusk');
			listed(key)[1].click();
			await settle();
			expect(activeBambuSky('off')).toBeNull();
		}
	});

	test('the pencil opens the customize panel from the current theme', async () => {
		themeSource.value = 'hataskey';
		prefer.commit('lightTheme', (await import('@/theme/hata-builtin-themes.js')).hataBuiltinTheme('sakura'));
		await mount();
		const pencil = item('themeLight')!.querySelector<HTMLButtonElement>('[data-theme-customize]')!;
		expect(pencil.getAttribute('aria-label')).toContain('をもとにカスタマイズ');
		pencil.click();
		expect(openPanel).toHaveBeenCalledTimes(1);
		expect(openPanel.mock.calls[0][0].key).toBe('themeMake');
		expect(openPanel.mock.calls[0][1]).toEqual({ from: 'hata-sakura' });
	});

	test('追加したテーマが無ければ、無いと書く', async () => {
		themeSource.value = 'user';
		await mount();
		expect(item('themeLight')!.textContent).toContain('追加したテーマはありません');
	});
});
