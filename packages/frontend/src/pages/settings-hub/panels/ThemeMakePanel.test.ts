/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { KeepAlive, createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	api: vi.fn((..._args: unknown[]) => new Promise(() => undefined)),
	confirm: vi.fn(async (_opts: Record<string, unknown>) => ({ canceled: true })),
	actions: vi.fn(async (_opts: Record<string, unknown>): Promise<{ canceled: boolean; result?: string }> => ({ canceled: true })),
	toast: vi.fn(),
	path: { value: '/settings/look/theme?open=themeMake' },
	copy: vi.fn(),
}));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), confirm: mocks.confirm, actions: mocks.actions, toast: mocks.toast, select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1', username: 'me' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copy }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/router.js', () => ({ useRouter: () => ({ getCurrentFullPath: () => mocks.path.value, useListener: () => ({ dispose: () => {} }) }) }));
vi.mock('../sample-frame/scenes/index.js', async () => {
	const { defineComponent: dc, h: hh } = await import('vue');
	const Scene = dc({ props: { device: String }, setup: p => () => hh('p', { class: 'scene', 'data-device': p.device }, 'scene') });
	return {
		SAMPLE_SCENE_IDS: ['timeline', 'misskey', 'hatask'],
		SAMPLE_SIZES: { pc: { w: 1000, h: 640 }, phone: { w: 375, h: 720 } },
		sampleScenes: { timeline: async () => Scene, misskey: async () => Scene, hatask: async () => Scene },
	};
});

const { default: ThemeMakePanel } = await import('./ThemeMakePanel.vue');
const { closePanelKey, openPanelKey } = await import('@/components/settings-hub/open-panel.js');
const { themeMovedTrial } = await import('@/theme/theme-moved.js');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');
const { store } = await import('@/store.js');
const { themeMakeOpenFrom } = await import('./theme-make-route.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let root: HTMLElement;
let frameDoc: Document;
let unmount = () => {};
const closePanel = vi.fn();
const shown = ref(true);

async function settle(): Promise<void> {
	for (let i = 0; i < 6; i++) {
		await new Promise(resolve => window.setTimeout(resolve, 10));
		await nextTick();
	}
}

async function mount(path: string | null = null, opts: { keepAlive?: boolean } = {}): Promise<void> {
	unmount();
	mocks.path.value = path ?? '/settings/look/theme?open=themeMake';
	root = window.document.createElement('div');
	window.document.body.append(root);
	shown.value = true;
	const app = createApp({ render: () => opts.keepAlive ? h(KeepAlive, null, [shown.value ? h(ThemeMakePanel) : h('p')]) : h(ThemeMakePanel) });
	app.provide(closePanelKey, closePanel);
	app.provide(openPanelKey, vi.fn());
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
		unmount = () => {};
	};
	await settle();
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);

async function click(sel: string): Promise<void> {
	$(sel)!.click();
	await settle();
}

async function typeInto(sel: string, text: string): Promise<void> {
	const el = $<HTMLInputElement | HTMLTextAreaElement>(sel)!;
	el.value = text;
	el.dispatchEvent(new window.Event('input', { bubbles: true }));
	await settle();
}

const frameVar = (name: string) => frameDoc.documentElement.style.getPropertyValue(name);
const snapshot = () => JSON.stringify({ themes: prefer.s.themes, lightTheme: prefer.s.lightTheme, darkTheme: prefer.s.darkTheme });

const sakura = hataBuiltinTheme('sakura');
const night = hataBuiltinTheme('night');

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	window.localStorage.clear();
	store.s.darkMode = false;
	themeMovedTrial.value = null;
	for (const mock of [mocks.api, mocks.confirm, mocks.actions, mocks.toast, mocks.copy, closePanel]) mock.mockClear();
	mocks.actions.mockImplementation(async () => ({ canceled: true }));
	frameDoc = window.document.implementation.createHTMLDocument('');
	vi.spyOn(HTMLIFrameElement.prototype, 'contentDocument', 'get').mockImplementation(() => frameDoc);
	window.document.documentElement.removeAttribute('style');
});
afterEach(() => {
	unmount();
	themeMovedTrial.value = null;
	vi.restoreAllMocks();
});

describe('テーマのカスタマイズ', () => {
	test('starts from the current theme, or from ?from', async () => {
		prefer.commit('lightTheme', sakura);
		await mount();
		expect($<HTMLInputElement>('[data-make-name]')!.value).toContain(sakura.name);
		expect(frameVar('--hl-accent')).toBe(sakura.hataLook.tokens.accent);
		await mount(themeMakeOpenFrom(night.id, false));
		expect($<HTMLInputElement>('[data-make-name]')!.value).toContain(night.name);
		expect($<HTMLInputElement>('[data-make-name]')!.value).not.toBe(night.name);
		expect(frameDoc.documentElement.dataset.colorScheme).toBe('dark');
	});

	test('changing a color updates the sample only', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		const before = snapshot();
		await click('[data-chip="accent"]');
		const swatch = [...root.querySelectorAll<HTMLButtonElement>('[data-make-picker] [aria-pressed]')].find(b => b.getAttribute('aria-pressed') === 'false')!;
		const color = swatch.getAttribute('aria-label')!;
		swatch.click();
		await settle();
		expect(frameVar('--hl-accent')).toBe(color);
		expect(window.document.documentElement.style.getPropertyValue('--hl-accent')).toBe('');
		expect(snapshot()).toBe(before);
		await click('[data-make-undo]');
		expect(frameVar('--hl-accent')).toBe(sakura.hataLook.tokens.accent);
	});

	test('try on applies and always restores', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await click('[data-make-try]');
		expect(themeMovedTrial.value?.light.hataLook.tokens.bg).toBe(sakura.hataLook.tokens.bg);
		unmount();
		expect(themeMovedTrial.value).toBeNull();
		await mount(themeMakeOpenFrom(sakura.id, false), { keepAlive: true });
		await click('[data-make-try]');
		expect(themeMovedTrial.value).not.toBeNull();
		shown.value = false;
		await settle();
		expect(themeMovedTrial.value).toBeNull();
	});

	test('saving creates a new theme and uses it', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await typeInto('[data-make-name]', 'わたしの桜');
		await click('[data-make-save]');
		const saved = prefer.s.themes.find(t => t.name === 'わたしの桜');
		expect(saved).toBeDefined();
		expect(saved!.id).not.toBe(sakura.id);
		expect(saved!.author).toBe('@me@example.test');
		expect(prefer.s.lightTheme?.id).toBe(saved!.id);
		expect(mocks.toast).toHaveBeenCalledWith('保存しました');
		expect(closePanel).toHaveBeenCalled();
		expect(themeMovedTrial.value).toBeNull();
	});

	test('a theme of the other side is added without switching', async () => {
		store.s.darkMode = true;
		await mount(themeMakeOpenFrom(sakura.id, false));
		await click('[data-make-save]');
		expect(store.s.darkMode).toBe(true);
		expect(prefer.s.lightTheme?.name).toContain(sakura.name);
		expect(prefer.s.darkTheme?.name ?? '').not.toContain(sakura.name);
		expect(mocks.toast).toHaveBeenCalledWith('追加しました');
	});

	test('own theme asks overwrite or save as', async () => {
		const mine = { ...sakura, id: 'mine-1', name: 'わたしの', author: '@me@example.test' };
		prefer.commit('themes', [mine]);
		await mount(themeMakeOpenFrom(mine.id, true));
		expect($<HTMLInputElement>('[data-make-name]')!.value).toBe('わたしの');
		await typeInto('[data-make-name]', 'わたしの 2');
		mocks.actions.mockImplementationOnce(async () => ({ canceled: true }));
		await click('[data-make-save]');
		expect(mocks.actions.mock.calls[0][0].actions).toHaveLength(3);
		expect(prefer.s.themes).toHaveLength(1);
		expect(closePanel).not.toHaveBeenCalled();
		mocks.actions.mockImplementationOnce(async () => ({ canceled: false, result: 'overwrite' }));
		await click('[data-make-save]');
		expect(prefer.s.themes.map(t => [t.id, t.name])).toEqual([['mine-1', 'わたしの 2']]);
		await mount(themeMakeOpenFrom(mine.id, true));
		mocks.actions.mockImplementationOnce(async () => ({ canceled: false, result: 'saveAs' }));
		await click('[data-make-save]');
		expect(prefer.s.themes).toHaveLength(2);
		expect(prefer.s.themes[0].id).toBe('mine-1');
	});

	test('broken code is shown and not applied', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await click('[data-make-code]');
		expect($<HTMLTextAreaElement>('[data-make-code-text]')!.value).toContain(sakura.hataLook.tokens.accent);
		await typeInto('[data-make-code-text]', '{\n\tid: "x",\n\tprops: {\n\t\taccent: ,\n}');
		await click('[data-make-code-use]');
		expect($('[role="alert"]')!.textContent).toContain('4');
		expect(frameVar('--hl-accent')).toBe(sakura.hataLook.tokens.accent);
		await click('[data-make-save]');
		expect(prefer.s.themes).toHaveLength(0);
	});
});
