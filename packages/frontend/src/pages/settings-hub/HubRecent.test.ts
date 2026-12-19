/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown, confirm: vi.fn() }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), confirm: holder.confirm }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { recordRecent } = await import('@/settings/recent.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { store } = await import('@/store.js');
const { default: HubRecent } = await import('./HubRecent.vue');

const fixture = createPreferFixture();

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	setActiveUi('default');
	await store.set('settingsRecent', []);
	await store.set('settingsQuickToggles', null);
});
afterEach(() => {
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

function mount(home = false) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(HubRecent, { home }) });
	app.provide(settingChangerKey, createSettingChanger());
	app.mount(root);
	const unmount = () => {
		app.unmount();
		root.remove();
	};
	onTestFinished(unmount);
	return { root, unmount };
}

const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-hit]')].map(row => row.dataset.hit);

describe('最近使用した設定', () => {
	test('shows recent settings with their place and value', async () => {
		for (const key of ['imgNewTab', 'defaultNoteVisibility']) recordRecent(key);
		const { root } = mount();
		await nextTick();
		expect(root.querySelector('h2')!.textContent).toContain('最近使用した設定');
		expect(rows(root)).toEqual(['defaultNoteVisibility', 'imgNewTab']);
		const visibility = root.querySelector<HTMLElement>('[data-hit="defaultNoteVisibility"]')!;
		expect(visibility.textContent).toContain('投稿');
		expect(visibility.textContent).toContain('パブリック');
		// スイッチはその場で切り替えられる
		expect(root.querySelector('[data-hit="imgNewTab"] [role="switch"]')).not.toBeNull();
	});

	test('clear empties without a dialog', async () => {
		recordRecent('imgNewTab');
		const { root } = mount();
		await nextTick();
		const clear = root.querySelector<HTMLButtonElement>('[data-recent-clear]')!;
		expect(clear.getAttribute('aria-label')).toBe('最近使用した設定を消去');
		expect(clear.querySelector('i')!.className).toBe('ti ti-trash');
		clear.click();
		await nextTick();
		expect(holder.confirm).not.toHaveBeenCalled();
		expect(store.s.settingsRecent).toEqual([]);
		expect(root.querySelector('section')).toBeNull();
	});

	test('order stays while the user is here', async () => {
		for (const key of ['imgNewTab', 'defaultNoteVisibility']) recordRecent(key);
		const first = mount();
		await nextTick();
		recordRecent('imgNewTab');
		recordRecent('swipe');
		await nextTick();
		expect(rows(first.root)).toEqual(['defaultNoteVisibility', 'imgNewTab']);
		first.unmount();
		const second = mount();
		await nextTick();
		expect(rows(second.root)).toEqual(['swipe', 'imgNewTab', 'defaultNoteVisibility']);
	});

	test('the home keeps six and nothing shows while empty', async () => {
		expect(mount().root.querySelector('section')).toBeNull();
		for (const key of ['imgNewTab', 'defaultNoteVisibility', 'swipe', 'fontSize', 'font', 'emojiStyle', 'rcv_renote']) recordRecent(key);
		expect(rows(mount().root)).toHaveLength(4);
		expect(rows(mount(true).root)).toHaveLength(6);
	});
});
