/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { VPrefs, VRingEntry } from '@/ui/virtual/world-types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 「UI ごとの設定」のパネル。値を変える部品（settings-hub）と保存は本物を使う
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { alert: vi.fn(), actions: vi.fn(), confirm: vi.fn(), popupMenu: vi.fn(), popup: vi.fn() },
	api: vi.fn(async (): Promise<unknown> => []),
}));

/** 受け取った値を属性に出し、update() で値を変えられる代役 */
async function control() {
	const { h: create } = await import('vue');
	return { default: {
		props: ['modelValue', 'items'], emits: ['update:modelValue'],
		render(this: any) {
			return create('div', {
				'data-label': this.$slots.label?.()[0].children, 'data-value': JSON.stringify(this.modelValue),
				onUpdate: (ev: CustomEvent) => this.$emit('update:modelValue', ev.detail),
			});
		},
	} };
}

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: { federation: 'none', policies: {} } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/drive.js', () => ({ selectFile: vi.fn(), chooseDriveFile: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/navbar.js', () => ({ navbarItemDef: {} }));
vi.mock('@/components/HataAppNavIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('button', this.$slots.default?.()); } } };
});
vi.mock('@/components/MkFolder.vue', async () => {
	const { h: create } = await import('vue');
	return { default: { render(this: any) { return create('section', [create('h3', this.$slots.label?.()), this.$slots.default?.()]); } } };
});
vi.mock('@/components/MkInput.vue', control);
vi.mock('@/components/MkRange.vue', control);
vi.mock('@/components/MkSelect.vue', control);
vi.mock('@/components/MkSwitch.vue', control);

const { i18n } = await import('@/i18n.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { vStorage } = await import('@/ui/virtual/data/prefs.js');
const { loadPrefs, savePrefs } = await import('@/ui/virtual/logic/prefs.js');
const { loadQuality, TIER_PRESETS } = await import('@/ui/virtual/logic/quality.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, { id: 'me', username: 'hata', policies: { canUseHatabonfireUpperFloor: true } });
	changer = createSettingChanger();
	mocks.os.popupMenu.mockReset();
	mocks.api.mockReset().mockResolvedValue([{ id: 'l1', name: '友達' }]);
});
afterEach(() => {
	unmount();
	unmount = () => {};
	window.localStorage.clear();
});

async function open(key: string): Promise<void> {
	const panel = await settingDefs.get(key)!.panel!();
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(panel) });
	app.component('MkResult', { render: () => h('div', { 'data-empty': '' }) });
	app.provide(settingChangerKey, changer);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await nextTick();
}

const undo = async () => {
	await vi.waitFor(() => expect(changer.notice.value?.undo).toBeDefined());
	await changer.notice.value!.undo!();
};
const savedPrefs = () => loadPrefs(vStorage) as VPrefs;
const button = (within: ParentNode, label: string) => [...within.querySelectorAll<HTMLButtonElement>('button')].find(el => (el.getAttribute('aria-label') ?? el.textContent ?? '').includes(label))!;

describe('ページの並び', () => {
	const floor = (n: number) => root.querySelector<HTMLElement>(`[data-floor="${n}"]`)!;
	const uids = (n: number) => [...floor(n).querySelectorAll<HTMLElement>('[data-order-id]')].map(el => el.dataset.orderId);
	const grip = (n: number, uid: string) => floor(n).querySelector<HTMLElement>(`[data-order-id="${uid}"] [data-set-grip]`)!;
	const press = async (el: HTMLElement, key: string) => {
		el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		await nextTick();
	};

	test('先頭は動かす物に入らず、並べ替えは変えた階だけに書く', async () => {
		await open('vRing');
		expect(uids(1)).not.toContain('fire');
		expect(uids(2)).toEqual(['todo', 'hatady', 'cal']);
		await press(grip(2, 'todo'), 'ArrowRight');
		expect(uids(2)).toEqual(['hatady', 'todo', 'cal']);
		expect([savedPrefs().pages, savedPrefs().pagesUpper!.map(e => e.uid)]).toEqual([null, ['study', 'hatady', 'todo', 'cal']]);
	});

	test('外して追加でき、元に戻すとカードの並びも戻る', async () => {
		const pages: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'favorites', kind: 'favorites', cards: ['weather'] }, { uid: 'timeline', kind: 'timeline', tl: 'social' }];
		savePrefs(vStorage, { ...savedPrefs(), pages });
		await open('vRing');
		button(floor(1), 'お気に入り」を非表示').click();
		await nextTick();
		expect(uids(1)).toEqual(['timeline']);
		await undo();
		expect(savedPrefs().pages).toEqual(pages);
		// 2 枚目のタイムラインは、まだ出していない種類になる
		button(floor(1), 'タイムライン（ホーム）」を追加').click();
		await nextTick();
		expect(savedPrefs().pages!.at(-1)).toEqual({ uid: 'timeline-2', kind: 'timeline', tl: 'home' });
	});

	test('同じ種類は 4 枚、全部で 16 枚まで', async () => {
		const extra = (kind: string) => [1, 2, 3, 4].map(n => ({ uid: n === 1 ? kind : `${kind}-${n}`, kind }));
		const single = ['home', 'cal', 'todo', 'mood', 'meal', 'flowers'].map(kind => ({ uid: kind, kind }));
		savePrefs(vStorage, { ...savedPrefs(), pages: [{ uid: 'fire', kind: 'fire' }, ...extra('favorites'), ...extra('timeline'), ...single] });
		await open('vRing');
		expect(button(floor(1), 'タイムライン（')?.getAttribute('aria-label')).not.toContain('追加');
		button(floor(1), 'HataFeed」を追加').click();
		await nextTick();
		expect(uids(1)).toHaveLength(15);
		expect(floor(1).querySelector('h3')!.textContent).toContain('16/16');
		expect(button(floor(1), 'を追加')).toBeUndefined();
	});

	test('書斎に入れないロールなら 2F を出さず、初期値に戻しても 2F の並びを残す', async () => {
		$i.policies.canUseHatabonfireUpperFloor = false;
		const pagesUpper = [{ uid: 'study', kind: 'study' }, { uid: 'cal', kind: 'cal' }];
		savePrefs(vStorage, { ...savedPrefs(), pages: [{ uid: 'fire', kind: 'fire' }, { uid: 'home', kind: 'home' }], pagesUpper });
		await open('vRing');
		expect(floor(2)).toBeNull();
		root.querySelector<HTMLButtonElement>('[data-ring-reset]')!.click();
		await nextTick();
		expect(uids(1)).toHaveLength(8);
		expect(savedPrefs().pagesUpper).toEqual(pagesUpper);
	});
});

describe('詳細な画質', () => {
	test('項目を変えると残りは今の値のまま保存し、推奨に戻せる', async () => {
		await changer.change(settingDefs.get('vQuality')!, 'low');
		await open('vDetail');
		expect(root.textContent).toContain('次に開いたとき');
		changer.dismiss();
		root.querySelector<HTMLButtonElement>('[data-setting="vDetail.bloom"] [role="switch"]')!.click();
		await nextTick();
		expect(loadQuality(vStorage)).toEqual({ tier: 'low', custom: { ...TIER_PRESETS.low, bloom: true } });
		await undo();
		expect(loadQuality(vStorage)).toEqual({ tier: 'low', custom: null });
		root.querySelector<HTMLButtonElement>('[data-quality-reset]')!.click();
		await nextTick();
		expect(loadQuality(vStorage)).toBeNull();
	});
});

describe('ステータスバー', () => {
	const field = (label: string) => root.querySelector<HTMLElement>(`[data-label="${label}"]`);
	const set = async (label: string, value: unknown) => {
		field(label)!.dispatchEvent(new CustomEvent('update', { detail: value }));
		await nextTick();
	};

	test('種類を選んで追加し、値を変え、削除できる。連合しないサーバーでは連合を出さない', async () => {
		await open('statusbar');
		expect(root.querySelector('[data-empty]')).not.toBeNull();
		await vi.waitFor(() => expect(mocks.api).toHaveBeenCalled());
		await nextTick();
		root.querySelector<HTMLButtonElement>('[data-statusbar-add]')!.click();
		const items = mocks.os.popupMenu.mock.calls[0][0] as { text: string; action: () => void }[];
		expect(items.map(item => item.text)).toEqual(['RSS', 'リスト']);
		items[0].action();
		await nextTick();
		expect(prefer.s.statusbars).toMatchObject([{ type: 'rss', name: 'NEWS', black: false, size: 'medium', props: { shuffle: true, refreshIntervalSec: 120 } }]);

		await set('ラベル', 'ニュース');
		await set('更新間隔', 0);
		await set('シャッフル', false);
		expect(prefer.s.statusbars).toMatchObject([{ name: 'ニュース', props: { shuffle: false, refreshIntervalSec: 120 } }]);
		await set(i18n.ts.type, 'userList');
		expect(prefer.s.statusbars[0].props).not.toHaveProperty('url');
		await set('リスト', 'l1');
		expect(prefer.s.statusbars[0].props.userListId).toBe('l1');

		root.querySelector<HTMLButtonElement>('[data-statusbar-remove]')!.click();
		await nextTick();
		expect(prefer.s.statusbars).toEqual([]);
	});
});
