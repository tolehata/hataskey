/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import type { PreferencesManager } from '@/preferences/manager.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());

const { pageOf } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: SetRows } = await import('@/components/settings-hub/SetRows.vue');
const { useHubFocus } = await import('./use-hub-focus.js');

const fixture = createPreferFixture();
const scroller = ref<HTMLElement | null>(null);
const closed = ref(false);
let hub: ReturnType<typeof useHubFocus>;
let scrollTo: ReturnType<typeof vi.fn>;
let unmount = () => {};

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const prefer: PreferencesManager = await fixture.boot();
	holder.prefer = prefer;
	// 「リノートの前に確認」の reveal を閉じ、「引用」を切り替えられなくする
	await prefer.commit('renoteQuoteButtonSeparation', false);
	setActiveUi('default');
	closed.value = false;
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({
		setup() {
			hub = useHubFocus(scroller);
			return () => h('main', { ref: scroller, inert: closed.value }, pageOf('timeline/buttons')!.groups.map(group => h(SetRows, { rows: group.rows })));
		},
	});
	app.provide(settingChangerKey, createSettingChanger());
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	scrollTo = vi.fn();
	scroller.value!.scrollTo = scrollTo as never;
	// 見えている所は 100〜500px。上の 100px と下の 50px は、ほかの物に隠れる
	place(scroller.value!, 100, 400);
	vi.spyOn(window, 'getComputedStyle').mockReturnValue({ scrollMarginTop: '100px', scrollMarginBottom: '50px' } as CSSStyleDeclaration);
});
afterEach(() => {
	unmount();
	setActiveUi(undefined);
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function place(el: Element, top: number, height: number): void {
	el.getBoundingClientRect = () => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top }) as DOMRect;
}

const item = (key: string) => scroller.value!.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
const marked = () => [...scroller.value!.querySelectorAll<HTMLElement>('[data-hub-mark]')].map(el => el.dataset.setting);
const focused = () => window.document.activeElement?.closest<HTMLElement>('[data-setting]')?.dataset.setting;

describe('focusSetting', () => {
	test('本文の scrollTo だけで見える範囲の中央に出し、フォーカスを移し、1 回だけ枠で示す', async () => {
		const into = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
		scroller.value!.scrollTop = 40;
		place(item('btnSub'), 700, 100);
		expect(await hub.focusSetting('btnSub')).toBe(true);
		// 見える範囲 200〜450 の中央 325 に、項目の中央 750 が来る
		expect(scrollTo.mock.calls).toEqual([[{ top: 40 + 425 }]]);
		expect(into).not.toHaveBeenCalled();
		expect(focused()).toBe('btnSub');
		expect(marked()).toEqual(['btnSub']);
		await hub.focusSetting('hoverOnly');
		expect(marked()).toEqual(['hoverOnly']);
		vi.advanceTimersByTime(3000);
		expect(marked()).toEqual([]);
	});

	test('見える範囲より高い項目は、頭から見せる', async () => {
		place(item('btnSub'), 700, 400);
		await hub.focusSetting('btnSub');
		expect(scrollTo.mock.calls).toEqual([[{ top: 500 }]]);
	});

	test('閉じている reveal の中の項目は、開くための親の項目を示す', async () => {
		expect(await hub.focusSetting('renoteConfirm')).toBe(true);
		expect(focused()).toBe('separateQuote');
		expect(marked()).toEqual(['separateQuote']);
	});

	test('検索の板を閉じた直後でも、閉じている間の inert と取り違えない', async () => {
		closed.value = true;
		await nextTick();
		closed.value = false;
		expect(await hub.focusSetting('btnSub')).toBe(true);
		expect(focused()).toBe('btnSub');
	});

	test('今は切り替えられない項目も示す。フォーカスは「…」に移す', async () => {
		expect(item('btnQuote').querySelector('button')!.disabled).toBe(true);
		expect(await hub.focusSetting('btnQuote')).toBe(true);
		expect(marked()).toEqual(['btnQuote']);
		expect(window.document.activeElement?.getAttribute('aria-haspopup')).toBe('menu');
	});

	test('無い鍵は false', async () => {
		expect(await hub.focusSetting('imgNewTab')).toBe(false);
		expect(await hub.focusSetting('nothing')).toBe(false);
		expect(scrollTo).not.toHaveBeenCalled();
	});
});

describe('returnToSetting', () => {
	test('フォーカスだけを戻し、枠は出さない。見えていれば本文を動かさない', async () => {
		place(item('btnSub').querySelector('button')!, 300, 100);
		expect(await hub.returnToSetting('btnSub')).toBe(true);
		expect(focused()).toBe('btnSub');
		expect(marked()).toEqual([]);
		expect(scrollTo).not.toHaveBeenCalled();
		place(item('btnSub').querySelector('button')!, 120, 100);
		await hub.returnToSetting('btnSub');
		expect(scrollTo).toHaveBeenCalledTimes(1);
	});

	test('触れない項目には移さない', async () => {
		expect(await hub.returnToSetting('btnQuote')).toBe(false);
		expect(await hub.returnToSetting('renoteConfirm')).toBe(false);
	});
});
