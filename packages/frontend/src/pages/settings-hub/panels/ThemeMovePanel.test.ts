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
	run: vi.fn(),
}));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), confirm: mocks.confirm, select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: { id: 'u1' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/theme/theme-move.js', async importOriginal => ({ ...await importOriginal<object>(), runThemeMove: mocks.run }));

const { default: ThemeMovePanel } = await import('./ThemeMovePanel.vue');
const { closePanelKey, openPanelKey } = await import('@/components/settings-hub/open-panel.js');
const { leaveBlockersFor } = await import('../leave-blockers.js');
const { themeMovedTrial } = await import('@/theme/theme-moved.js');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let root: HTMLElement;
let unmount = () => {};
const closePanel = vi.fn();
const openPanel = vi.fn();

async function settle(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		await new Promise(resolve => window.setTimeout(resolve, 10));
		await nextTick();
	}
}

/** KeepAlive に入れて開くときの、見せる・隠す */
const shown = ref(true);

async function mount(opts: { keepAlive?: boolean } = {}): Promise<void> {
	unmount();
	root = window.document.createElement('div');
	window.document.body.append(root);
	shown.value = true;
	const app = createApp({ render: () => opts.keepAlive ? h(KeepAlive, null, [shown.value ? h(ThemeMovePanel) : h('p')]) : h(ThemeMovePanel) });
	app.provide(closePanelKey, closePanel);
	app.provide(openPanelKey, openPanel);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
		unmount = () => {};
	};
	await settle();
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
const step = () => $('[data-theme-move]')?.dataset.step;

async function click(sel: string): Promise<void> {
	$(sel)!.click();
	await settle();
}

async function goTo(name: string): Promise<void> {
	while (step() !== name) await click('[data-move-next]');
}

const snapshot = () => JSON.stringify({ themes: prefer.s.themes, lightTheme: prefer.s.lightTheme, darkTheme: prefer.s.darkTheme, fix: prefer.s.themeReadableFix });

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	window.localStorage.clear();
	themeMovedTrial.value = null;
	for (const mock of [mocks.api, mocks.confirm, mocks.run, closePanel, openPanel]) mock.mockClear();
	mocks.run.mockReset();
	mocks.confirm.mockImplementation(async () => ({ canceled: true }));
});
afterEach(() => {
	unmount();
	themeMovedTrial.value = null;
});

describe('テーマの引き継ぎ', () => {
	test('はじめにから確認まで、6 つの段を進み、戻れる', async () => {
		await mount();
		expect(step()).toBe('intro');
		expect($('[data-move-back]')).toBeNull();
		expect($('[data-move-next]')!.textContent).toContain('はじめる');
		await click('[data-move-next]');
		expect(step()).toBe('light');
		expect($('[aria-current="step"]')!.textContent).toContain('ライト');
		await click('[data-move-back]');
		expect(step()).toBe('intro');
	});

	test('move button only on the last step', async () => {
		await mount();
		for (const name of ['intro', 'light', 'dark', 'more', 'look']) {
			expect(step()).toBe(name);
			expect($('[data-move-go]')).toBeNull();
			await click('[data-move-next]');
		}
		expect(step()).toBe('ask');
		expect($('[data-move-next]')).toBeNull();
		expect($('[data-move-go]')).not.toBeNull();
	});

	test('move is disabled until confirmed, and the confirmation is cleared when the step changes', async () => {
		await mount();
		await goTo('ask');
		const go = () => $<HTMLButtonElement>('[data-move-go]')!;
		expect(go().disabled).toBe(true);
		await click('[data-move-confirm] input');
		expect(go().disabled).toBe(false);
		await click('[data-move-back]');
		await click('[data-move-next]');
		expect(go().disabled).toBe(true);
	});

	test('cancel changes nothing (closing the panel midway)', async () => {
		const before = snapshot();
		await mount();
		await click('[data-move-next]');
		await click('[data-pick="rakugaki"]');
		await click('[data-move-next]');
		await click('[data-pick="yofukashi"]');
		unmount();
		expect(snapshot()).toBe(before);
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'i/registry/set')).toEqual([]);
		expect(mocks.run).not.toHaveBeenCalled();
	});

	test('restores the screen when leaving the try-on', async () => {
		await mount();
		await goTo('look');
		const tryOn = async () => {
			await click('[data-move-try]');
			expect($('[data-move-try]')!.getAttribute('aria-pressed')).toBe('true');
			expect(themeMovedTrial.value).not.toBeNull();
		};
		await tryOn();
		await click('[data-move-next]');
		expect(themeMovedTrial.value).toBeNull();
		await click('[data-move-back]');
		await tryOn();
		unmount();
		expect(themeMovedTrial.value).toBeNull();
	});

	test('restores the screen and stops asking when the cached page is hidden', async () => {
		// 設定のページは RouterView の KeepAlive に残る。隠れても外さないので、試着と離れる確認が残っていた
		await mount({ keepAlive: true });
		await goTo('look');
		await click('[data-move-try]');
		expect(themeMovedTrial.value).not.toBeNull();
		expect(leaveBlockersFor('/settings/timeline')).toHaveLength(1);
		shown.value = false;
		await settle();
		expect(themeMovedTrial.value).toBeNull();
		expect(leaveBlockersFor(null)).toHaveLength(0);
		shown.value = true;
		await settle();
		expect(step()).toBe('look');
		expect($('[data-move-try]')!.getAttribute('aria-pressed')).toBe('false');
		expect(leaveBlockersFor('/settings/timeline')).toHaveLength(1);
	});

	test('試すのは、選んだライトとダークを変換した物', async () => {
		await mount();
		await click('[data-move-next]');
		await click('[data-pick="rakugaki"]');
		await goTo('look');
		await click('[data-move-try]');
		expect(themeMovedTrial.value!.light.id).toBe(hataBuiltinTheme('rakugaki').id);
		expect(themeMovedTrial.value!.dark.id).toBe('moved-' + (await import('@@/themes/d-cherrypick.json5')).default.id);
	});

	test('shows retry on failure', async () => {
		mocks.run.mockRejectedValueOnce(new Error('network'));
		await mount();
		await goTo('ask');
		await click('[data-move-confirm] input');
		await click('[data-move-go]');
		expect(step()).toBe('ask');
		expect($('[role="alert"]')!.textContent).toContain('テーマを引き継げませんでした');
		expect($('[data-move-go]')!.textContent).toContain('再試行');
		mocks.run.mockResolvedValueOnce({ count: 4, light: hataBuiltinTheme('sprout'), dark: hataBuiltinTheme('firefly') });
		await click('[data-move-go]');
		expect($('[data-move-done]')!.textContent).toContain('4件のテーマを引き継ぎました');
		expect(window.localStorage.getItem('themeMoveDraft')).toBeNull();
		// 「完了」で、テーマのページに戻る
		[...$('[data-move-done]')!.querySelectorAll('button')].find(b => b.textContent?.includes('完了'))!.click();
		expect(closePanel).toHaveBeenCalledTimes(1);
	});

	test('引き継ぎに渡すのは、選んだライト・ダーク・ほかのテーマと読みやすさの調整', async () => {
		mocks.run.mockResolvedValueOnce({ count: 3, light: hataBuiltinTheme('rakugaki'), dark: hataBuiltinTheme('firefly') });
		await mount();
		await click('[data-move-next]');
		await click('[data-pick="rakugaki"]');
		await goTo('more');
		const first = root.querySelector<HTMLElement>('[data-more]')!;
		const id = first.dataset.more!;
		await click(`[data-more="${id}"]`);
		expect($('[data-move-more-count]')!.textContent).toContain('1件を選択中');
		await goTo('ask');
		await click('[data-move-confirm] input');
		await click('[data-move-go]');
		const sel = mocks.run.mock.calls[0][0];
		expect(sel.light.id).toBe('hata-rakugaki');
		expect(sel.more.map((t: { id: string }) => t.id)).toEqual([id]);
		expect(sel.fix).toBe(true);
	});

	test('asks before leaving from step 2', async () => {
		await mount();
		expect(leaveBlockersFor('/settings/timeline')).toHaveLength(0);
		await click('[data-move-next]');
		const blockers = leaveBlockersFor('/settings/timeline');
		expect(blockers).toHaveLength(1);
		// テーマのページへ閉じるのは中断で、聞かない
		expect(leaveBlockersFor('/settings/look/theme')).toHaveLength(0);
		expect(await blockers[0].confirm()).toBe(false);
		expect(mocks.confirm.mock.calls[0][0]).toMatchObject({ title: '引き継ぎを中断しますか？', okText: '中断して移動', cancelText: '引き継ぎを続ける' });
		mocks.confirm.mockImplementation(async () => ({ canceled: false }));
		expect(await blockers[0].confirm()).toBe(true);
		mocks.run.mockResolvedValueOnce({ count: 2, light: hataBuiltinTheme('sprout'), dark: hataBuiltinTheme('firefly') });
		await goTo('ask');
		await click('[data-move-confirm] input');
		await click('[data-move-go]');
		expect(leaveBlockersFor('/settings/timeline')).toHaveLength(0);
		unmount();
		expect(leaveBlockersFor(null)).toHaveLength(0);
	});

	test('途中で閉じても、次に開くと続きから', async () => {
		await mount();
		await click('[data-move-next]');
		await click('[data-pick="rakugaki"]');
		await click('[data-move-next]');
		unmount();
		await mount();
		expect(step()).toBe('dark');
		await click('[data-move-back]');
		expect($('[data-pick="rakugaki"]')!.getAttribute('aria-checked')).toBe('true');
	});

	test('beforeunload from step 2', async () => {
		const unload = () => {
			const ev = new window.Event('beforeunload', { cancelable: true });
			window.dispatchEvent(ev);
			return ev.defaultPrevented;
		};
		await mount();
		expect(unload()).toBe(false);
		await click('[data-move-next]');
		expect(unload()).toBe(true);
		unmount();
		expect(unload()).toBe(false);
	});
});
