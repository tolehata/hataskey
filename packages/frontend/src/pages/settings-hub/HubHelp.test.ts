/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, h, ref } from 'vue';
import type { Component } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import source from './HubHelp.vue?raw';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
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

const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { openHelpKey, openedHelpKey } = await import('@/components/settings-hub/open-help.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: SetTiles } = await import('@/components/settings-hub/SetTiles.vue');
const { default: HubHelp } = await import('./HubHelp.vue');

const fixture = createPreferFixture();
const openHelp = vi.fn<(def: SettingDef, anchor: HTMLElement) => void>();
const opened = ref<string | null>(null);
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	setActiveUi('default');
	openHelp.mockClear();
	opened.value = null;
});
afterEach(() => {
	unmount();
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

function mount(component: Component, props: Record<string, unknown>): void {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(component, props) });
	app.provide(settingChangerKey, createSettingChanger());
	app.provide(openHelpKey, openHelp);
	app.provide(openedHelpKey, opened);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
}

/** 説明を持つ項目。試しの間だけ help を足す */
function withHelp(key: string, help: SettingDef['help']): SettingDef {
	const def = settingDefs.get(key)!;
	const before = def.help;
	(def as { help?: SettingDef['help'] }).help = help;
	onTestFinished(() => { (def as { help?: SettingDef['help'] }).help = before; });
	return def;
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));

describe('「？」のボタン', () => {
	const help = { sentence: '引用を、リノートと分けて表示します。', sample: 'separateQuote' };

	test('rows with help show a question button that becomes close', async () => {
		const def = withHelp('separateQuote', help);
		const other = settingDefs.get('btnRenote')!;
		mount(SetTiles, { items: [{ def, icon: 'ti ti-repeat' }, { def: other, icon: 'ti ti-repeat' }] });
		await settle();
		const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-help-open]')];
		// 説明の無い項目には出さない
		expect(buttons).toHaveLength(1);
		const button = buttons[0];
		expect(button.closest('[data-setting]')!.getAttribute('data-setting')).toBe('separateQuote');
		expect(button.closest('[data-setting]')!.hasAttribute('data-help')).toBe(true);
		expect(button.getAttribute('aria-label')).toBe(`「${def.label}」の説明`);
		expect(button.getAttribute('aria-haspopup')).toBe('dialog');
		expect(button.getAttribute('aria-expanded')).toBe('false');
		expect(button.title).toBe('機能の説明');
		expect(button.querySelector('i')!.className).toBe('ti ti-help-circle');
		button.click();
		expect(openHelp.mock.calls).toEqual([[def, button]]);
		// 開いている間は × になる。名前は変えない
		opened.value = 'separateQuote';
		await settle();
		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(button.querySelector('i')!.className).toBe('ti ti-x');
		expect(button.title).toBe('閉じる');
		expect(button.getAttribute('aria-label')).toBe(`「${def.label}」の説明`);
	});
});

describe('「？」の板', () => {
	test('shows the name, the off and on samples with a check on the current side, the sentence and the origin', async () => {
		const def = withHelp('separateQuote', { sentence: '引用を、リノートと分けて表示します。', sample: 'none' });
		const anchor = window.document.createElement('button');
		window.document.body.append(anchor);
		onTestFinished(() => anchor.remove());
		mount(HubHelp, { def, anchor });
		await settle();
		const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(dialog.getAttribute('aria-label')).toBe(`「${def.label}」の説明`);
		expect(window.document.activeElement).toBe(dialog);
		expect(dialog.querySelector('h2')!.textContent).toBe(def.label);
		const figures = [...dialog.querySelectorAll('figure')];
		expect(figures.map(f => f.querySelector('figcaption')!.textContent!.trim())).toEqual(['オフ', 'オン']);
		const now = figures.findIndex(f => f.dataset.now === 'true');
		expect(figures[now].querySelector('figcaption .ti-check')).not.toBeNull();
		expect(figures.filter(f => f.querySelector('.ti-check') != null)).toHaveLength(1);
		expect(dialog.querySelector('p')!.textContent).toBe('引用を、リノートと分けて表示します。');
	});

	test('the origin line shows the Hataskey logo and its name in the wordmark, CherryPick keeps its icon', async () => {
		const hata = settingDefs.get('separateQuote')!;
		const def = withHelp('separateQuote', { sentence: 'x。', sample: 'none' });
		(def as { origin?: SettingDef['origin'] }).origin = 'hataskey';
		onTestFinished(() => { (def as { origin?: SettingDef['origin'] }).origin = hata.origin; });
		mount(HubHelp, { def, anchor: window.document.body });
		await settle();
		const origin = root.querySelector<HTMLElement>('small')!;
		expect(origin.querySelector('[data-app="hataskey"]')).not.toBeNull();
		expect(origin.querySelector('.ti-flag')).toBeNull();
		expect(origin.querySelector('[data-app-name="hataskey"]')!.textContent).toBe('Hataskey');
		expect(origin.textContent!.trim()).toBe('Hataskey の機能');
		unmount();
		(def as { origin?: SettingDef['origin'] }).origin = 'cherrypick';
		mount(HubHelp, { def, anchor: window.document.body });
		await settle();
		expect(root.querySelector('small .ti-cherry')).not.toBeNull();
	});

	test('labels override the off and on captions', async () => {
		const def = withHelp('separateQuote', { sentence: 'x。', labels: ['なし', '5秒'], sample: 'none' });
		mount(HubHelp, { def, anchor: window.document.body });
		await settle();
		expect([...root.querySelectorAll('figcaption')].map(f => f.textContent!.trim())).toEqual(['なし', '5秒']);
	});

	test('phone shows it as a bottom sheet', () => {
		// 幅は枠の container で決まるので、描いて確かめられない。決まりを書いた所を読む
		const phone = source.slice(source.indexOf('@include hub.phone {'));
		const block = phone.slice(0, phone.indexOf('\n}\n'));
		expect(block).toMatch(/\.panel\s*\{[^}]*top:\s*auto;[^}]*bottom:/s);
		expect(block).toMatch(/left:\s*10px;[^}]*right:\s*10px|right:\s*10px;[^}]*left:\s*10px/s);
		expect(block).toContain('animation-name: sheet');
		// PC では押したボタンのそば
		expect(source).toMatch(/top:\s*var\(--help-y\)/);
		expect(source).toMatch(/left:\s*var\(--help-x\)/);
	});
});
