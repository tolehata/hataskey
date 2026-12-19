/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { nextTick } from 'vue';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const outside = vi.hoisted(() => ({ api: vi.fn(() => new Promise(() => undefined)), apiGet: vi.fn(() => new Promise(() => undefined)), stream: vi.fn() }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', instanceName: 'Hataskey', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), toast: vi.fn(), select: vi.fn(), popup: vi.fn(() => ({ dispose: () => {} })), popupMenu: vi.fn(), claimZIndex: () => 1000, registerPostFormInterceptor: vi.fn(() => () => {}) }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', iconUrl: null, name: 'Hataskey' } }));
vi.mock('@/i.js', async () => {
	const $i = (await import('vue')).reactive({
		id: 'viewer', username: 'viewer', name: '見る人', host: null, mutedWords: [], hardMutedWords: [], policies: { canUseMascot: true },
		avatarId: 'a', avatarUrl: 'https://example.test/a.png', avatarBlurhash: null, bannerId: null, bannerUrl: null, avatarDecorations: [], isCat: false, isBot: false,
	});
	return { $i, iAmAdmin: true, ensureSignin: () => $i, notesCount: 1, incNotesCount: () => {} };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: outside.api, misskeyApiGet: outside.apiGet }));
vi.mock('@/stream.js', () => ({ useStream: outside.stream }));
vi.mock('broadcast-channel', () => ({ BroadcastChannel: class { addEventListener() {} postMessage() {} } }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/router.js', () => ({ mainRouter: { currentRoute: { value: { name: 'settings' } }, push: vi.fn() }, useRouter: () => ({ push: vi.fn() }) }));

holder.prefer = await createPreferFixture().boot();
const { mountInDocument } = await import('../mount-in-frame.js');
const { SAMPLE_SCENE_IDS, sampleScenes } = await import('./index.js');
const { sceneFrameKey } = await import('../../scenes/frame.js');
const { hataBuiltinTheme, getHataBuiltinThemes } = await import('@/theme/hata-builtin-themes.js');
const { getBuiltinThemes, themeCssVars } = await import('@/theme.js');
const { toMovedTheme } = await import('@/theme/theme-admit.js');

const fetchSpy = vi.spyOn(window, 'fetch');
const frameState = { openedAt: Date.now(), whenShown: (cb: () => void) => cb() };
const flush = async () => {
	for (let i = 0; i < 6; i++) {
		await new Promise(r => window.setTimeout(r, 0));
		await nextTick();
	}
};

const opened: { unmount(): void }[] = [];
afterEach(() => {
	for (const o of opened.splice(0)) o.unmount();
});

async function show(scene: typeof SAMPLE_SCENE_IDS[number], device: 'pc' | 'phone', theme = hataBuiltinTheme('sakura')) {
	const doc = window.document.implementation.createHTMLDocument('');
	const app = mountInDocument(doc, await sampleScenes[scene](), { device, theme }, { provides: [[sceneFrameKey, frameState]] });
	opened.push(app);
	app.setVars(themeCssVars(theme, { hl: true }), theme.base);
	await flush();
	return { doc, app };
}

// 本物の部品を 3 つの画面 × 2 つの端末で描くので、ほかの試しと並ぶと 5 秒では足りない
const HEAVY = 30_000;

describe('theme sample scenes', () => {
	test('samples never call the API', async () => {
		outside.api.mockClear();
		outside.apiGet.mockClear();
		outside.stream.mockClear();
		fetchSpy.mockClear();
		for (const scene of SAMPLE_SCENE_IDS) {
			for (const device of ['pc', 'phone'] as const) {
				const { doc } = await show(scene, device);
				for (const el of [...doc.body.querySelectorAll('article, button, a')].slice(0, 12)) {
					el.dispatchEvent(new window.MouseEvent('mouseenter', { bubbles: true }));
					el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
				}
				await flush();
			}
		}
		expect(outside.api).not.toHaveBeenCalled();
		expect(outside.apiGet).not.toHaveBeenCalled();
		expect(outside.stream).not.toHaveBeenCalled();
		expect(fetchSpy).not.toHaveBeenCalled();
	}, HEAVY);

	test('each scene shows real parts', async () => {
		const tl = (await show('timeline', 'pc')).doc;
		expect(tl.querySelectorAll('[data-sample-note]').length).toBe(4);
		// リノートは、たたんだ形（「〇〇がリノート」の 1 行）で出る
		expect(tl.querySelectorAll('[data-sample-note] article').length).toBe(3);
		const mk = (await show('misskey', 'pc')).doc;
		expect(mk.querySelectorAll('[data-sample-nav-item]').length).toBeGreaterThanOrEqual(4);
		expect(mk.querySelectorAll('[data-sample-note] article').length).toBeGreaterThan(0);
		expect(mk.querySelector('[data-sample-controls] input')).not.toBeNull();
		const mkPhone = (await show('misskey', 'phone')).doc;
		expect(mkPhone.querySelectorAll('[data-sample-footer] button').length).toBeGreaterThanOrEqual(4);
		const hk = (await show('hatask', 'pc')).doc;
		expect(hk.querySelector('[data-hatask-sample]')).not.toBeNull();
		expect(hk.body.textContent).toContain(hk.body.querySelector('[data-hatask-sample]')?.getAttribute('data-hatask-sample') ?? '?');
	}, HEAVY);

	test('every built-in and converted theme reaches the scene', async () => {
		const { doc, app } = await show('timeline', 'pc');
		const converted = (await getBuiltinThemes()).map(t => toMovedTheme(t, { fix: true }));
		const all = [...getHataBuiltinThemes(), ...converted, toMovedTheme(rosepineMoon as never, { fix: true })];
		expect(all.length).toBeGreaterThanOrEqual(24 + 37);
		for (const t of all) {
			const vars = themeCssVars(t, { hl: true });
			app.setVars(vars, t.base);
			expect(doc.documentElement.style.getPropertyValue('--hl-bg'), t.id).toBe(vars['--hl-bg']);
			expect(doc.documentElement.style.getPropertyValue('--MI_THEME-bg'), t.id).toBe(vars['--MI_THEME-bg']);
			expect(doc.documentElement.dataset.colorScheme).toBe(t.base);
		}
	}, HEAVY);
});
