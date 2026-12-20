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
	leaveAnswer: { value: 'keep' as 'save' | 'discard' | 'keep' },
	popup: vi.fn((_c: unknown, _props: Record<string, unknown>, events: { done?: (r: string) => void }) => {
		queueMicrotask(() => events.done?.(mocks.leaveAnswer.value));
		return { dispose: () => {} };
	}),
	path: { value: '/settings/look/theme?open=themeMake' },
	copy: vi.fn(),
}));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), confirm: mocks.confirm, actions: mocks.actions, toast: mocks.toast, popup: mocks.popup, select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1', username: 'me' } }));
vi.mock('@/components/settings-hub/SetLeaveDialog.vue', () => ({ default: { name: 'SetLeaveDialog' } }));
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
const { leaveBlockersFor } = await import('../leave-blockers.js');
const os = await import('@/os.js');
const { readThemeMakeDraft } = await import('./theme-make-draft.js');
const { DI } = await import('@/di.js');
const { createCloseGuards } = await import('@/utility/close-guards.js');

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

let windowGuards: ReturnType<typeof createCloseGuards> | null = null;

async function mount(path: string | null = null, opts: { keepAlive?: boolean; inWindow?: boolean } = {}): Promise<void> {
	unmount();
	mocks.path.value = path ?? '/settings/look/theme?open=themeMake';
	root = window.document.createElement('div');
	window.document.body.append(root);
	shown.value = true;
	const app = createApp({ render: () => opts.keepAlive ? h(KeepAlive, null, [shown.value ? h(ThemeMakePanel) : h('p')]) : h(ThemeMakePanel) });
	app.provide(closePanelKey, closePanel);
	app.provide(openPanelKey, vi.fn());
	windowGuards = opts.inWindow ? createCloseGuards() : null;
	if (windowGuards) app.provide(DI.pageWindowCloseGuard, windowGuards.add);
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
	if (sel === '[data-make-save]') {
		await vi.waitFor(() => expect($<HTMLButtonElement>(sel)?.disabled).not.toBe(true), { timeout: 5000 });
	}
}

async function typeInto(sel: string, text: string): Promise<void> {
	const el = $<HTMLInputElement | HTMLTextAreaElement>(sel)!;
	el.value = text;
	el.dispatchEvent(new window.Event('input', { bubbles: true }));
	await settle();
}

/** アクセントを見本の色の 1 つに替える */
async function changeAccent(): Promise<string> {
	await click('[data-chip="accent"]');
	const swatch = [...root.querySelectorAll<HTMLButtonElement>('[data-make-picker] [aria-pressed]')].find(b => b.getAttribute('aria-pressed') === 'false')!;
	swatch.click();
	await settle();
	return swatch.getAttribute('aria-label')!;
}

const blockers = () => leaveBlockersFor('/settings/timeline');
const draftWait = () => new Promise(resolve => window.setTimeout(resolve, 600));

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
	for (const mock of [mocks.api, mocks.confirm, mocks.actions, mocks.toast, mocks.copy, mocks.popup, closePanel, vi.mocked(os.alert)]) mock.mockClear();
	mocks.leaveAnswer.value = 'keep';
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

	test('saving twice from the same panel overwrites the first save', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await changeAccent();
		mocks.leaveAnswer.value = 'save';
		expect(await blockers()[0].confirm()).toBe(true);
		const id = prefer.s.themes[0].id;
		const color = await changeAccent();
		mocks.actions.mockImplementationOnce(async () => ({ canceled: false, result: 'overwrite' }));
		await click('[data-make-save]');
		expect(mocks.actions).toHaveBeenCalledTimes(1);
		expect(prefer.s.themes.map(t => t.id)).toEqual([id]);
		expect(JSON.stringify(prefer.s.themes[0])).toContain(color);
		expect(closePanel).toHaveBeenCalled();
	});

	test('a failed save is shown and does not leave', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await changeAccent();
		vi.spyOn(prefer, 'commit').mockImplementation(() => { throw new Error('broken storage'); });
		mocks.leaveAnswer.value = 'save';
		expect(await blockers()[0].confirm()).toBe(false);
		expect(os.alert).toHaveBeenCalled();
		await click('[data-make-save]');
		expect(closePanel).not.toHaveBeenCalled();
	});

	test('overwriting an own dark theme with a light one does not switch the display', async () => {
		store.s.darkMode = true;
		const mine = { ...night, id: 'mine-1', name: 'わたしの夜', author: '@me@example.test' };
		prefer.commit('themes', [mine]);
		prefer.commit('darkTheme', mine);
		await mount(themeMakeOpenFrom(mine.id, true));
		await click('[data-make-code]');
		const code = $<HTMLTextAreaElement>('[data-make-code-text]')!.value;
		await typeInto('[data-make-code-text]', code.replaceAll(night.hataLook.tokens.bg, sakura.hataLook.tokens.bg));
		await click('[data-make-code-use]');
		mocks.actions.mockImplementationOnce(async () => ({ canceled: false, result: 'overwrite' }));
		await click('[data-make-save]');
		expect(store.s.darkMode).toBe(true);
		expect(prefer.s.darkTheme?.id ?? null).not.toBe('mine-1');
		expect(prefer.s.lightTheme?.id).toBe('mine-1');
		expect(mocks.toast).toHaveBeenCalledWith('保存しました');
	});

	test('moving the window keeps the edit as a draft without asking', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false), { inWindow: true });
		await changeAccent();
		windowGuards!.handOff();
		expect(readThemeMakeDraft('u1')).not.toBeNull();
		expect(await windowGuards!.beforeClose()).toBe(true);
		expect(mocks.popup).not.toHaveBeenCalled();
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

	test('asks once before leaving with unsaved changes', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		expect(blockers()).toHaveLength(0);
		await changeAccent();
		expect(blockers()).toHaveLength(1);
		// 同じパネルの中（道筋の値だけが違う）なら聞かない
		expect(leaveBlockersFor(themeMakeOpenFrom(night.id, false))).toHaveLength(0);
		expect(await blockers()[0].confirm()).toBe(false);
		expect(mocks.popup).toHaveBeenCalledTimes(1);
		const props = mocks.popup.mock.calls[0][1];
		expect(props.title).toBe('編集中のテーマから移動しますか？');
		expect(props.text).toBe('変更はまだ保存されていません。');
		expect((props.theme as { name: string }).name).toContain(sakura.name);
		expect(props.saveText).toBe('保存して使用');
		expect(props.discardText).toBe('保存せずに移動');
		expect(props.keepText).toBe('編集を続ける');
		mocks.leaveAnswer.value = 'discard';
		expect(await blockers()[0].confirm()).toBe(true);
		expect(prefer.s.themes).toHaveLength(0);
	});

	test('save and leave saves the theme', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await changeAccent();
		mocks.leaveAnswer.value = 'save';
		expect(await blockers()[0].confirm()).toBe(true);
		expect(prefer.s.themes).toHaveLength(1);
		expect(closePanel).not.toHaveBeenCalled();
		expect(blockers()).toHaveLength(0);
	});

	test('no question when clean, reverted or just saved', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		expect(blockers()).toHaveLength(0);
		await changeAccent();
		await click('[data-make-undo]');
		expect(blockers()).toHaveLength(0);
		await changeAccent();
		await click('[data-make-save]');
		expect(blockers()).toHaveLength(0);
	});

	test('save and leave fails on broken code', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await click('[data-make-code]');
		await typeInto('[data-make-code-text]', '{ broken');
		mocks.leaveAnswer.value = 'save';
		expect(await blockers()[0].confirm()).toBe(false);
		await settle();
		expect($('[role="alert"]')).not.toBeNull();
		expect(prefer.s.themes).toHaveLength(0);
	});

	test('restores the draft after a failed confirm', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		const color = await changeAccent();
		await typeInto('[data-make-name]', '下書きの桜');
		await draftWait();
		unmount();
		await mount(themeMakeOpenFrom(sakura.id, false));
		expect($<HTMLInputElement>('[data-make-name]')!.value).toBe('下書きの桜');
		expect(frameVar('--hl-accent')).toBe(color);
		expect(mocks.toast).toHaveBeenCalledWith('前回の編集を復元しました');
		expect(blockers()).toHaveLength(1);
		// ほかのアカウントの下書きは使わない
		unmount();
		const raw = JSON.parse(window.localStorage.getItem('themeMakeDraft:u1')!);
		window.localStorage.setItem('themeMakeDraft:u1', JSON.stringify({ ...raw, userId: 'someone-else' }));
		mocks.toast.mockClear();
		await mount(themeMakeOpenFrom(sakura.id, false));
		expect($<HTMLInputElement>('[data-make-name]')!.value).not.toBe('下書きの桜');
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	test('the draft is cleared when reverted or saved', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		await changeAccent();
		await draftWait();
		expect(window.localStorage.getItem('themeMakeDraft:u1')).not.toBeNull();
		await click('[data-make-undo]');
		await draftWait();
		expect(window.localStorage.getItem('themeMakeDraft:u1')).toBeNull();
		await changeAccent();
		await draftWait();
		await click('[data-make-save]');
		expect(window.localStorage.getItem('themeMakeDraft:u1')).toBeNull();
	});

	test('beforeunload only while unsaved', async () => {
		const unload = () => {
			const ev = new window.Event('beforeunload', { cancelable: true });
			window.dispatchEvent(ev);
			return ev.defaultPrevented;
		};
		await mount(themeMakeOpenFrom(sakura.id, false));
		expect(unload()).toBe(false);
		await changeAccent();
		expect(unload()).toBe(true);
		unmount();
		expect(unload()).toBe(false);
	});

	test('別アカウントで編集せずに閉じても元の下書きは残る', async () => {
		const { $i } = await import('@/i.js');
		await mount(themeMakeOpenFrom(sakura.id, false));
		await typeInto('[data-make-name]', '下書きの桜');
		window.dispatchEvent(new window.Event('pagehide'));
		unmount();
		$i!.id = 'u2';
		try {
			await mount(themeMakeOpenFrom(sakura.id, false));
			expect(readThemeMakeDraft('u2')).toBeNull();
			window.dispatchEvent(new window.Event('pagehide'));
			expect(readThemeMakeDraft('u1')?.edit.name).toBe('下書きの桜');
		} finally {
			unmount();
			$i!.id = 'u1';
		}
	});

	test('アカウント切り替え後に届いた pagehide でも編集中の本人に保存する', async () => {
		const { $i } = await import('@/i.js');
		await mount(themeMakeOpenFrom(sakura.id, false));
		await typeInto('[data-make-name]', '切り替え直前');
		$i!.id = 'u2';
		try {
			window.dispatchEvent(new window.Event('pagehide'));
			expect(readThemeMakeDraft('u1')?.edit.name).toBe('切り替え直前');
			expect(readThemeMakeDraft('u2')).toBeNull();
		} finally {
			unmount();
			$i!.id = 'u1';
		}
	});

	test('pagehide writes a pending draft immediately and clears when reverted', async () => {
		await mount(themeMakeOpenFrom(sakura.id, false));
		const initialName = $<HTMLInputElement>('[data-make-name]')!.value;
		await typeInto('[data-make-name]', '再読み込み直前');
		window.dispatchEvent(new window.Event('pagehide'));
		expect(readThemeMakeDraft('u1')?.edit.name).toBe('再読み込み直前');

		await changeAccent();
		await click('[data-make-undo]');
		await typeInto('[data-make-name]', initialName);
		window.dispatchEvent(new window.Event('pagehide'));
		expect(readThemeMakeDraft('u1')).toBeNull();

		unmount();
		window.dispatchEvent(new window.Event('pagehide'));
		expect(readThemeMakeDraft('u1')).toBeNull();
	});
});
