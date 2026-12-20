/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, nextTick, ref } from 'vue';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { SettingDef } from '@/settings/types.js';
import source from './HubQuick.vue?raw';

const state = vi.hoisted(() => ({
	values: {} as Record<string, { value: unknown }>,
	notReady: new Set<string>(),
}));

vi.mock('@/store.js', async () => {
	const { ref: vueRef } = await import('vue');
	const r = { settingsQuickToggles: vueRef<string[] | null>(null), settingsRecent: vueRef<string[]>([]) };
	return { store: { r, set: (key: keyof typeof r, value: never) => { r[key].value = value; } } };
});
vi.mock('@/settings/catalog.js', async () => {
	const { ref: vueRef } = await import('vue');
	const keys = ['darkMode', 'soundOn', 'push', 'realtime', 'animation', 'dsMedia', 'boldFont', 'renoteConfirm', 'alwaysCw', 'blur', 'swipe', 'haptic', 'keepOn', 'hourly', 'grouped', 'fRenote'];
	const defs = keys.map(key => {
		const value = vueRef<unknown>(key === 'darkMode' ? 'light' : false);
		state.values[key] = value;
		const def: SettingDef = { key, page: 'p/p', label: key, kind: key === 'darkMode' ? 'segment' : 'switch', store: { get: () => value.value } as never };
		if (key === 'darkMode') def.quick = { on: 'dark', off: 'light' };
		return [key, def] as const;
	});
	return {
		settingDefs: new Map(defs),
		isSettingShown: () => true,
		canChangeSetting: (def: SettingDef) => !state.notReady.has(def.key),
	};
});

const { default: HubQuick } = await import('./HubQuick.vue');
const { settingChangerKey } = await import('@/settings/change.js');
const { store } = await import('@/store.js');
const { i18n } = await import('@/i18n.js');

const change = vi.fn(async (def: SettingDef, value: unknown) => { state.values[def.key].value = value; });

function mount(props: { short?: boolean; wide?: boolean } = {}) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(HubQuick, props);
	app.provide(settingChangerKey, { change } as never);
	app.mount(root);
	onTestFinished(() => {
		app.unmount();
		root.remove();
	});
	return root;
}

const tiles = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
const editButton = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('[data-quick-edit]')!;

beforeEach(() => {
	store.r.settingsQuickToggles.value = null;
	state.notReady.clear();
	change.mockClear();
	for (const [key, value] of Object.entries(state.values)) value.value = key === 'darkMode' ? 'light' : false;
});

describe('簡易トグル', () => {
	test('renders the saved toggles as switches', async () => {
		state.values.soundOn.value = true;
		const root = mount();
		await nextTick();
		expect(tiles(root).map(tile => tile.dataset.quick)).toEqual(['darkMode', 'soundOn', 'push', 'realtime', 'animation', 'dsMedia', 'boldFont', 'renoteConfirm']);
		expect(tiles(root).map(tile => tile.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false', 'false']);
		expect(tiles(root)[0].textContent!.trim()).toBe('ダーク');
		expect(tiles(root)[0].querySelector('i')!.className).toBe('ti ti-moon');
	});

	test('pressing goes through the changer', async () => {
		const root = mount();
		await nextTick();
		tiles(root)[0].click();
		tiles(root)[1].click();
		await nextTick();
		expect(change.mock.calls.map(([def, value]) => [def.key, value])).toEqual([['darkMode', 'dark'], ['soundOn', true]]);
		expect(tiles(root).slice(0, 2).map(tile => tile.getAttribute('aria-checked'))).toEqual(['true', 'true']);
	});

	test('push waits until loaded', async () => {
		state.notReady.add('push');
		const root = mount();
		await nextTick();
		const push = tiles(root).find(tile => tile.dataset.quick === 'push')!;
		expect(push.disabled).toBe(true);
		push.click();
		expect(change).not.toHaveBeenCalled();
	});

	test('edit adds up to eight and removes down to one', async () => {
		const root = mount();
		await nextTick();
		editButton(root).click();
		await nextTick();
		const removes = () => [...root.querySelectorAll<HTMLButtonElement>('[data-quick-remove]')];
		const adds = () => [...root.querySelectorAll<HTMLButtonElement>('[data-quick-add]')];
		expect(removes()).toHaveLength(8);
		expect(adds()).toHaveLength(8);
		expect(adds().every(button => button.disabled)).toBe(true);
		expect(root.textContent).toContain('8/8');
		expect(removes()[0].getAttribute('aria-label')).toBe('ダークを削除');
		removes()[0].click();
		await nextTick();
		expect(root.textContent).toContain('7/8');
		expect(adds().every(button => !button.disabled)).toBe(true);
		adds().find(button => button.dataset.quickAdd === 'blur')!.click();
		await nextTick();
		expect(store.r.settingsQuickToggles.value!.at(-1)).toBe('blur');
		for (let i = 0; i < 10; i++) {
			removes().find(button => !button.disabled)?.click();
			await nextTick();
		}
		expect(removes()).toHaveLength(1);
		expect(removes()[0].disabled).toBe(true);
	});

	test('edit opener turns into close', async () => {
		const root = mount();
		await nextTick();
		expect(editButton(root).getAttribute('aria-expanded')).toBe('false');
		expect(editButton(root).getAttribute('aria-label')).toBe('簡易トグルを編集');
		expect(editButton(root).querySelector('i')!.className).toBe('ti ti-pencil');
		editButton(root).click();
		await nextTick();
		expect(editButton(root).getAttribute('aria-expanded')).toBe('true');
		expect(editButton(root).querySelector('i')!.className).toBe('ti ti-x');
		expect(tiles(root)).toHaveLength(0);
		editButton(root).click();
		await nextTick();
		expect(tiles(root)).toHaveLength(8);
		expect(window.document.activeElement).toBe(editButton(root));
	});

	test('long names wrap inside the tile instead of running into the next one', () => {
		// 4 列の 1 つは 67px ほどで、「アニメーション」「データセーバー」は 1 行では入らない。語の途中でも、決まった所で折る
		const name = source.match(/\n\.name \{([^}]*)\}/)?.[1] ?? '';
		expect(name).toContain('@include hub.option-name');
	});

	test('long katakana names carry a break point', () => {
		// 語の区切りの無いカタカナ 7 字以上は、2 行に入れるため、折る所に幅の無い空白（U+200B）を置く
		const names = (i18n.ts._hata._settingsHub._quick._names) as Record<string, string>;
		const long = Object.values(names).filter(n => /^[\u30A0-\u30FF\u200B]{7,}$/.test(n));
		expect(long.length).toBeGreaterThan(0);
		for (const n of long) expect(n).toContain('\u200B');
	});

	test('wide mode switches the grid to eight columns on wide screens', () => {
		const root = mount({ wide: true });
		expect(root.querySelector('section')!.className).toMatch(/wide/);
		expect(source).toMatch(/@include hub\.wide \{\s*\.wide \.grid \{\s*grid-template-columns: repeat\(8, minmax\(0, 1fr\)\);/);
	});
});
