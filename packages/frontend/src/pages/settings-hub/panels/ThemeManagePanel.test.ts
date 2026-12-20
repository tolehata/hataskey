/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, nextTick } from 'vue';
import JSON5 from 'json5';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	confirm: vi.fn(async (_opts: Record<string, unknown>) => ({ canceled: false })),
	alert: vi.fn(async (_opts: Record<string, unknown>) => undefined),
	popupMenu: vi.fn((_items: unknown[], _anchor?: unknown) => Promise.resolve()),
	copy: vi.fn(),
	instance: { federation: 'all', defaultLightTheme: null as string | null, defaultDarkTheme: null as string | null },
}));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: mocks.alert, confirm: mocks.confirm, popupMenu: mocks.popupMenu, toast: vi.fn(), select: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: mocks.instance }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1', username: 'me' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(() => new Promise(() => undefined)) }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copy }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
// 設定の項目の一覧は、開くパネルの項目だけを渡す
vi.mock('@/settings/catalog.js', () => ({ settingDefs: new Map(['themeInstall', 'themeMake'].map(key => [key, { key }])) }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { default: ThemeManagePanel } = await import('./ThemeManagePanel.vue');
const { closePanelKey, openPanelKey } = await import('@/components/settings-hub/open-panel.js');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');
const { themeMovedMeta } = await import('@/theme/theme-moved.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let root: HTMLElement;
let unmount = () => {};
const openPanel = vi.fn();

const mine = { ...hataBuiltinTheme('sakura'), id: 'mine-1', name: '私の桜', author: '@me', desc: '春の色' };
const night = { ...hataBuiltinTheme('firefly'), id: 'mine-2', name: '夜の森', author: '@me' };
const server = { ...hataBuiltinTheme('sprout'), id: 'server-1', name: 'はたさば', author: '@admin' };

async function settle(): Promise<void> {
	for (let i = 0; i < 4; i++) {
		await new Promise(resolve => window.setTimeout(resolve, 10));
		await nextTick();
	}
}

async function mount(): Promise<void> {
	unmount();
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(ThemeManagePanel);
	app.provide(closePanelKey, vi.fn());
	app.provide(openPanelKey, openPanel);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await settle();
}

const row = (id: string) => root.querySelector<HTMLElement>(`[data-theme-row="${id}"]`)!;
const action = (id: string, name: string) => row(id).querySelector<HTMLButtonElement>(`[data-manage="${name}"]`)!;

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	themeMovedMeta.value = { version: 1, at: '2026-12-19T00:00:00.000Z' };
	mocks.instance.defaultLightTheme = JSON.stringify(server);
	prefer.commit('themes', [mine, night, server]);
	prefer.commit('lightTheme', mine);
	for (const m of [mocks.confirm, mocks.alert, mocks.popupMenu, mocks.copy, openPanel]) m.mockClear();
	mocks.confirm.mockImplementation(async () => ({ canceled: false }));
});
afterEach(() => {
	unmount();
	themeMovedMeta.value = null;
});

describe('追加したテーマ', () => {
	test('lists added themes with their actions', async () => {
		await mount();
		expect(root.querySelectorAll('[data-theme-row]')).toHaveLength(3);
		expect(row('mine-1').textContent).toContain('私の桜');
		expect(row('mine-1').textContent).toContain('@me');
		expect(row('mine-1').textContent).toContain('春の色');
		expect(row('server-1').textContent).toContain('サーバーのテーマ');
		expect(row('server-1').querySelector('.ti-server')).not.toBeNull();
		expect(action('server-1', 'delete').disabled).toBe(true);
		// 使用中は押せない
		expect(action('mine-1', 'use').disabled).toBe(true);
		expect(action('mine-1', 'use').title).toBe('使用中');
		for (const name of ['use', 'edit', 'copy', 'download', 'delete']) expect(action('mine-2', name).getAttribute('aria-label')).toContain('夜の森');

		action('mine-2', 'use').click();
		await settle();
		expect(prefer.s.darkTheme!.id).toBe('mine-2');
		expect(action('mine-2', 'use').disabled).toBe(true);

		action('mine-1', 'edit').click();
		await settle();
		expect(openPanel).toHaveBeenCalledTimes(1);
		expect(openPanel.mock.calls[0][0].key).toBe('themeMake');
		expect(openPanel.mock.calls[0][1]).toEqual({ edit: 'mine-1' });

		action('mine-1', 'copy').click();
		expect(JSON5.parse(mocks.copy.mock.calls[0][0] as string).id).toBe('mine-1');

		const created = vi.fn((_b: Blob) => 'blob:theme');
		URL.createObjectURL = created as typeof URL.createObjectURL;
		URL.revokeObjectURL = vi.fn();
		const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			expect(this.download).toBe('私の桜.json5');
		});
		action('mine-1', 'download').click();
		expect(clicked).toHaveBeenCalledTimes(1);
		expect(JSON5.parse(await created.mock.calls[0][0].text()).id).toBe('mine-1');
		clicked.mockRestore();
	});

	test('delete the theme in use falls back to the default', async () => {
		await mount();
		mocks.confirm.mockImplementationOnce(async () => ({ canceled: true }));
		action('mine-1', 'delete').click();
		await settle();
		expect(prefer.s.themes.map(t => t.id)).toContain('mine-1');

		action('mine-1', 'delete').click();
		await settle();
		expect(mocks.confirm).toHaveBeenCalledTimes(2);
		expect(mocks.confirm.mock.calls[1][0].text).toContain('私の桜');
		expect(prefer.s.themes.map(t => t.id)).toEqual(['mine-2', 'server-1']);
		expect(prefer.s.lightTheme!.id).toBe(hataBuiltinTheme('sprout').id);
		expect(row('mine-1')).toBeNull();
	});

	test('dropping a theme code adds it', async () => {
		await mount();
		const drop = (file: File) => {
			const ev = new window.Event('drop', { bubbles: true, cancelable: true });
			Object.defineProperty(ev, 'dataTransfer', { value: { files: [file], types: ['Files'], getData: () => '' } });
			root.querySelector('[data-theme-manage]')!.dispatchEvent(ev);
			return ev;
		};
		const added = { ...hataBuiltinTheme('sakura'), id: 'dropped-1', name: '落とした桜' };
		expect(drop(new File([JSON5.stringify(added)], 'a.json5')).defaultPrevented).toBe(true);
		await settle();
		expect(prefer.s.themes.map(t => t.id)).toContain('dropped-1');
		expect(row('dropped-1')).not.toBeNull();
		expect(mocks.alert.mock.calls[0][0].type).toBe('success');

		drop(new File(['{ broken'], 'b.json5'));
		await settle();
		expect(mocks.alert.mock.calls[1][0].type).toBe('error');
		expect(prefer.s.themes).toHaveLength(4);
	});

	test('context menu has copy and delete', async () => {
		await mount();
		const ev = new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
		row('mine-2').dispatchEvent(ev);
		expect(ev.defaultPrevented).toBe(true);
		expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
		const items = mocks.popupMenu.mock.calls[0][0] as { text: string; icon: string; danger?: boolean; action: () => void }[];
		expect(items.map(i => i.icon)).toEqual(['ti ti-copy', 'ti ti-trash']);
		expect(items[1].danger).toBe(true);
		items[0].action();
		expect(JSON5.parse(mocks.copy.mock.calls[0][0] as string).id).toBe('mine-2');
		items[1].action();
		await settle();
		expect(prefer.s.themes.map(t => t.id)).not.toContain('mine-2');
		// サーバーのテーマは、メニューからも削除できない
		row('server-1').dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect((mocks.popupMenu.mock.calls[1][0] as unknown[]).map(i => (i as { icon: string }).icon)).toEqual(['ti ti-copy']);
	});

	test('empty state', async () => {
		prefer.commit('themes', []);
		await mount();
		expect(root.querySelectorAll('[data-theme-row]')).toHaveLength(0);
		expect(root.textContent).toContain('追加したテーマはありません');
		expect(root.querySelector('.ti-palette')).not.toBeNull();
		root.querySelector<HTMLButtonElement>('[data-manage-go="themeInstall"]')!.click();
		await settle();
		root.querySelector<HTMLButtonElement>('[data-manage-go="themeMake"]')!.click();
		await settle();
		expect(openPanel.mock.calls.map(c => c[0].key)).toEqual(['themeInstall', 'themeMake']);
	});
});
