/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPreferFixture } from '@/settings/test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { SettingGroup, SettingRow } from '@/settings/catalog.js';
import type { SettingDef } from '@/settings/types.js';
import type { MenuButton, MenuItem, MenuLabel, MenuSwitch } from '@/types/menu.js';

// 項目の定義・保存先・変更の受け口は本物を使い、外に出る物（メニュー・API・クラウド）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	popupMenu: vi.fn(),
	select: vi.fn(),
	misskeyApi: vi.fn(),
	copyToClipboard: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: mocks.select, popupMenu: mocks.popupMenu }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } } }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copyToClipboard }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.misskeyApi }));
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

const { hasShownRows, isSettingShown, isUiAvailable, settingCategories, settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { store } = await import('@/store.js');
const { i18n } = await import('@/i18n.js');
const { default: SetRows } = await import('./SetRows.vue');

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let real: ReturnType<typeof createSettingChanger>;
let change: ReturnType<typeof vi.fn<typeof real.change>>;
let reset: ReturnType<typeof vi.fn<typeof real.reset>>;
let root: HTMLElement;
let unmount = () => {};
/** 開いているメニューを閉じる */
let closeMenu = () => {};

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	await store.set('tl', store.def.tl.default);
	setActiveUi('default');
	real = createSettingChanger();
	change = vi.fn(real.change);
	reset = vi.fn(real.reset);
	// MkModal と同じに、開いている間は元のボタンを押せなくし、閉じるときに auto を書き残す
	mocks.popupMenu.mockImplementation((_items: MenuItem[], anchor: HTMLElement) => new Promise<void>(resolve => {
		anchor.style.pointerEvents = 'none';
		closeMenu = () => {
			anchor.style.pointerEvents = 'auto';
			resolve();
		};
	}));
});
afterEach(() => {
	unmount();
	unmount = () => {};
	setActiveUi(undefined);
	window.localStorage.removeItem('ui');
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

/** groups を渡すと、ページと同じく組ごとに並べる（UI の組の中では、項目の uis を見ない） */
async function mount(rows: SettingRow[], groups?: readonly SettingGroup[]): Promise<void> {
	unmount();
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => groups == null ? h(SetRows, { rows }) : groups.map(group => h(SetRows, { rows: group.rows, anyUi: group.ui != null })) });
	app.provide(settingChangerKey, { ...real, change, reset });
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	// Vue は、要素を作ったのと同じミリ秒の click を捨てる
	await new Promise(resolve => window.setTimeout(resolve, 2));
}

function def(key: string): SettingDef {
	return settingDefs.get(key)!;
}

const item = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
const toggle = (key: string) => item(key).querySelector<HTMLButtonElement>('[role="switch"]')!;
const radios = (key: string) => [...item(key).querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const checked = (key: string) => radios(key).map(radio => radio.getAttribute('aria-checked'));
const tools = (key: string) => item(key).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
const inert = (el: Element) => el.hasAttribute('inert') && el.getAttribute('inert') !== 'false';
/** 保存の結果と、そのあとの描き直しを待つ */
const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));

const imgNewTab: SettingRow = { as: 'tiles', items: [{ key: 'imgNewTab', icon: 'ti ti-external-link' }] };
const absTime: SettingRow = { as: 'pictures', key: 'absTimeMode', label: '日時', art: { rel: { text: 'a' }, date: { icon: 'ti ti-x', twice: true }, abs: { rects: [[1, 2, 3, 4, 'accent']] } } };

describe('スイッチの札', () => {
	test('role="switch" で、短い名前を見せていても、読み上げは正式な名前', async () => {
		await mount([{ as: 'tiles', items: [{ key: 'fRenote', icon: 'ti ti-repeat', label: '短い名前' }] }]);
		expect(toggle('fRenote').getAttribute('aria-label')).toBe(def('fRenote').label);
		expect(toggle('fRenote').textContent!.trim()).toBe('短い名前');
		expect(toggle('fRenote').getAttribute('aria-checked')).toBe('true');
	});

	test.each([false, true])('押すと変更を 1 回だけ頼み、表示も変わる（small = %s）', async small => {
		await mount([{ ...imgNewTab, small } as SettingRow]);
		toggle('imgNewTab').click();
		expect(change).toHaveBeenCalledTimes(1);
		expect(change).toHaveBeenCalledWith(def('imgNewTab'), true);
		await settle();
		expect(prefer.s.imageNewTab).toBe(true);
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('true');
	});

	test('ほかの所で変えた値にも付いていく', async () => {
		await mount([imgNewTab]);
		await prefer.commit('imageNewTab', true);
		await nextTick();
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('true');
	});

	test('保存できなければ、元の表示に戻る', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await prefer.enableSync('imageNewTab');
		await mount([imgNewTab]);
		// 失敗が届く時を、ここで決める。押した直後の表示より先に届くと、順番を確かめられない
		let fail = () => {};
		fixture.cloudSet = () => new Promise((_, reject) => { fail = () => reject(new Error('offline')); });
		toggle('imgNewTab').click();
		await vi.waitFor(() => expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('true'));
		await settle();
		fail();
		await vi.waitFor(() => expect(real.notice.value?.kind).toBe('failed'));
		await nextTick();
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('false');
	});

	test('enabled() が false の間は押せない', async () => {
		await prefer.commit('renoteQuoteButtonSeparation', false);
		await mount([{ as: 'tiles', small: true, items: [{ key: 'btnQuote', icon: 'ti ti-quote' }] }]);
		expect(toggle('btnQuote').disabled).toBe(true);
		toggle('btnQuote').click();
		expect(change).not.toHaveBeenCalled();
		await prefer.commit('renoteQuoteButtonSeparation', true);
		await nextTick();
		expect(toggle('btnQuote').disabled).toBe(false);
	});

	test.each([
		[['fRenote', 'fNsfw', 'fReply'], '2'],
		[['fRenote', 'fNsfw', 'fFiles', 'infinite', 'gap', 'bubble'], '3'],
		[['fRenote', 'fNsfw', 'fFiles', 'infinite', 'gap', 'bubble', 'nyaize'], '4'],
	])('1 行の枚数は、出している項目だけで決める %s', async (keys, columns) => {
		setActiveUi('simple'); // fReply は出ない
		await mount([{ as: 'tiles', items: keys.map(key => ({ key, icon: 'ti ti-x' })) }]);
		expect((item('fRenote').parentElement as HTMLElement).style.getPropertyValue('--k')).toBe(columns);
	});
});

describe('1 つを選ぶ項目', () => {
	/** 絵の無い項目は、字だけの SetSegment になる */
	const rows: [string, SettingRow][] = [['絵', absTime], ['字だけ', { as: 'pictures', key: 'absTimeMode', label: '日時' }]];

	test.each(rows)('%s：radiogroup と radio で、読み上げは正式な名前', async (_, row) => {
		await mount([row]);
		expect(item('absTimeMode').querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBe(def('absTimeMode').label);
		expect(radios('absTimeMode').map(radio => radio.textContent!.trim())).toEqual(expect.arrayContaining([expect.stringContaining(def('absTimeMode').options![0].label)]));
		expect(checked('absTimeMode')).toEqual(['true', 'false', 'false']);
	});

	test.each(rows)('%s：押すと変更を 1 回だけ頼む', async (_, row) => {
		await mount([row]);
		radios('absTimeMode')[2].click();
		expect(change).toHaveBeenCalledTimes(1);
		expect(change).toHaveBeenCalledWith(def('absTimeMode'), 'abs');
		await settle();
		expect(checked('absTimeMode')).toEqual(['false', 'false', 'true']);
	});

	test.each(rows)('%s：矢印キーで選択とフォーカスが隣に移り、端で反対側に回る', async (_, row) => {
		await mount([row]);
		const press = async (key: string) => {
			const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
			window.document.activeElement!.dispatchEvent(event);
			await settle();
			expect(event.defaultPrevented).toBe(true);
			const at = checked('absTimeMode').indexOf('true');
			expect(window.document.activeElement).toBe(radios('absTimeMode')[at]);
			expect(radios('absTimeMode').map(radio => radio.tabIndex)).toEqual([0, 1, 2].map(i => i === at ? 0 : -1));
			return at;
		};
		expect(radios('absTimeMode').map(radio => radio.tabIndex)).toEqual([0, -1, -1]);
		radios('absTimeMode')[0].focus();
		expect(await press('ArrowLeft')).toBe(2);
		expect(await press('ArrowRight')).toBe(0);
		expect(await press('ArrowDown')).toBe(1);
		expect(await press('ArrowUp')).toBe(0);
		expect(change).toHaveBeenCalledTimes(4);
	});

	test('ブラウザーの操作（Alt と矢印で戻るなど）は奪わない', async () => {
		await mount([absTime]);
		const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
		radios('absTimeMode')[0].dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(change).not.toHaveBeenCalled();
	});

	test.each([
		['絵', { as: 'pictures', key: 'noteSpacing', art: { moderate: { text: 'a' }, wide: { text: 'b' } } }],
		['字だけ', { as: 'pictures', key: 'noteSpacing' }],
	] as [string, SettingRow][])('%s：enabled() が false なら、どの選択肢も押せない', async (_, row) => {
		window.localStorage.setItem('ui', 'deck');
		await mount([row]);
		expect(radios('noteSpacing').map(radio => radio.disabled)).toEqual([true, true]);
		radios('noteSpacing')[1].click();
		expect(change).not.toHaveBeenCalled();
	});
});

describe('行', () => {
	test('caution は、警告の絵と注意の文を、読み上げにも注記として出す。注意だけの並びは描かない', async () => {
		const caution: SettingRow = { as: 'caution', lines: ['注意その 1', '注意その 2'] };
		await mount([caution]);
		expect(root.querySelector('[role="note"]')).toBeNull();
		await mount([imgNewTab, caution]);
		const note = root.querySelector('[role="note"]')!;
		expect(note.querySelector('.ti-alert-triangle')?.getAttribute('aria-hidden')).toBe('true');
		expect([...note.querySelectorAll('p')].map(p => p.textContent)).toEqual(['注意その 1', '注意その 2']);
	});

	test('note は、出ている項目の説明だけを、控えめな枠に出す。同じ文は 1 行にまとめ、文が 2 つ以上なら名前を添える', async () => {
		const lines = () => [...root.querySelectorAll('[data-tone="note"] p')].map(p => [p.querySelector('b')?.textContent ?? null, p.textContent]);
		await mount([imgNewTab, { as: 'note', items: [{ key: 'imgNewTab', text: '同じ文' }, { key: 'rawThumb', text: '同じ文' }, { key: 'noSuchKey', text: '出ない文' }] }]);
		expect(root.querySelector('[data-tone="note"] .ti-info-circle')).not.toBeNull();
		expect(lines()).toEqual([[null, '同じ文']]);
		await mount([imgNewTab, { as: 'note', items: [{ key: 'imgNewTab', text: '文 1' }, { key: 'rawThumb', label: '短い名前', text: '文 2' }] }]);
		expect(lines()).toEqual([[def('imgNewTab').label, `${def('imgNewTab').label}文 1`], ['短い名前', '短い名前文 2']]);
		await mount([imgNewTab, { as: 'note', items: [{ key: 'noSuchKey', text: '出ない文' }] }]);
		expect(root.querySelector('[role="note"]')).toBeNull();
	});

	test('以前の設定画面の負荷・通信・公開範囲の説明を、ページに戻している', () => {
		const notes = (rows: readonly SettingRow[]): string[] => rows.flatMap(row => row.as === 'note' ? row.items.map(item => item.key) : 'rows' in row ? notes(row.rows) : []);
		const keys = settingCategories.flatMap(c => c.pages).flatMap(p => p.groups).flatMap(g => notes(g.rows));
		expect(new Set(keys)).toEqual(new Set(['animation', 'realtime', 'hqPlaceholder', 'stickyIcons', 'pageCache', 'blur', 'blurModal', 'pushClear', 'publicReactions', 'locked', 'online', 'noCrawle', 'noAi', 'htTz', 'msEyeAt', 'msLine', 'msConsent']));
		for (const key of keys) expect(settingDefs.has(key), key).toBe(true);
	});

	test('注意を持つ札にだけ警告の印を付ける', async () => {
		await mount([{ as: 'tiles', items: [{ key: 'weatherFx', icon: 'ti ti-cloud-rain' }, { key: 'imgNewTab', icon: 'ti ti-external-link' }] }]);
		expect(item('weatherFx').querySelector('[data-set-caution]')).not.toBeNull();
		expect(item('imgNewTab').querySelector('[data-set-caution]')).toBeNull();
		await mount([{ as: 'pictures', key: 'animImages', art: { always: { icon: 'ti ti-player-play' } } }, absTime]);
		expect(item('animImages').querySelector('h3 [data-set-caution]')).not.toBeNull();
		expect(item('absTimeMode').querySelector('[data-set-caution]')).toBeNull();
	});

	test('reveal は、親がオフの間だけ inert', async () => {
		await mount([{ as: 'reveal', when: 'imgNewTab', rows: [{ as: 'tiles', items: [{ key: 'rawThumb', icon: 'ti ti-photo' }] }] }]);
		const reveal = () => {
			let el: Element | null = item('rawThumb');
			while (el != null && !el.hasAttribute('data-open')) el = el.parentElement;
			return el!;
		};
		expect(inert(reveal())).toBe(true);
		await prefer.commit('imageNewTab', true);
		await nextTick();
		expect(inert(reveal())).toBe(false);
	});

	test('links は run を呼ぶだけで、変更も「…」も無い', async () => {
		mocks.misskeyApi.mockResolvedValue([]);
		mocks.select.mockResolvedValue({ canceled: true });
		await mount([{ as: 'links', items: [{ key: 'pinnedList', icon: 'ti ti-pin' }] }]);
		expect(item('pinnedList').textContent).toContain(def('pinnedList').label);
		expect(tools('pinnedList')).toBeNull();
		item('pinnedList').querySelector('button')!.click();
		await settle();
		expect(mocks.select).toHaveBeenCalledTimes(1);
		expect(change).not.toHaveBeenCalled();
	});

	// Hataskey UI では、どれも効かない
	const hidden: SettingRow[] = [
		{ as: 'tiles', items: [{ key: 'fReply', icon: 'ti ti-x' }, { key: 'fCats', icon: 'ti ti-x' }] },
		{ as: 'links', items: [{ key: 'pinnedList', icon: 'ti ti-x' }] },
		{ as: 'reveal', when: 'imgNewTab', rows: [{ as: 'two', rows: [{ as: 'tiles', items: [{ key: 'fCats', icon: 'ti ti-x' }] }] }] },
	];

	test('出す項目の無い行は、要素を 1 つも出さない', async () => {
		setActiveUi('simple');
		await mount(hidden);
		expect(root.childElementCount).toBe(0);
		await mount([...hidden, imgNewTab]);
		expect(root.firstElementChild!.childElementCount).toBe(1);
	});

	test('hasShownRows は、入れ子の中まで見て、閉じている reveal も数える', () => {
		setActiveUi('simple');
		expect(hasShownRows([])).toBe(false);
		expect(hasShownRows(hidden)).toBe(false);
		expect(prefer.s.imageNewTab).toBe(false);
		expect(hasShownRows([{ as: 'reveal', when: 'imgNewTab', rows: [{ as: 'two', rows: [...hidden, absTime] }] }])).toBe(true);
		setActiveUi('default');
		expect(hasShownRows(hidden)).toBe(true);
	});
});

describe('項目の「…」', () => {
	const openTools = async (key: string): Promise<MenuItem[]> => {
		tools(key)!.click();
		await nextTick();
		return mocks.popupMenu.mock.lastCall![0];
	};
	const texts = (items: MenuItem[]) => items.map(i => 'text' in i ? i.text : null).filter(text => text != null);
	const resets = (items: MenuItem[]) => items.filter((i): i is MenuButton => 'text' in i && i.text === i18n.ts.resetToDefaultValue);

	test('キーボードで止まれて、名前があり、ほかのボタンの中に無い', async () => {
		await mount([imgNewTab, absTime]);
		for (const key of ['imgNewTab', 'absTimeMode']) {
			expect(tools(key)!.tabIndex).toBe(0);
			expect(tools(key)!.getAttribute('aria-label')).toContain(def(key).label);
			expect(tools(key)!.parentElement!.closest('button')).toBeNull();
		}
	});

	test('開いている間はボタンが × に変わり、閉じると戻る', async () => {
		await mount([imgNewTab]);
		expect(tools('imgNewTab')!.getAttribute('aria-expanded')).toBe('false');
		await openTools('imgNewTab');
		expect(mocks.popupMenu.mock.lastCall![1]).toBe(tools('imgNewTab'));
		expect(tools('imgNewTab')!.getAttribute('aria-expanded')).toBe('true');
		expect(tools('imgNewTab')!.querySelector('.ti-x')).not.toBeNull();
		closeMenu();
		await settle();
		expect(tools('imgNewTab')!.getAttribute('aria-expanded')).toBe('false');
		expect(tools('imgNewTab')!.querySelector('.ti-dots')).not.toBeNull();
		// 見えていないボタンが押せるまま残らない
		expect(tools('imgNewTab')!.style.pointerEvents).toBe('');
	});

	test('初期値に戻すのは受け口を通り、元に戻せる', async () => {
		await prefer.commit('imageNewTab', true);
		await mount([imgNewTab]);
		const items = await openTools('imgNewTab');
		expect(texts(items)).toEqual([i18n.ts.copyPreferenceId, i18n.ts.resetToDefaultValue, i18n.ts.overrideByAccount, i18n.ts.syncBetweenDevices]);
		resets(items)[0].action(new MouseEvent('click'));
		await settle();
		expect(reset).toHaveBeenCalledTimes(1);
		expect(reset).toHaveBeenCalledWith(def('imgNewTab'));
		expect(toggle('imgNewTab').getAttribute('aria-checked')).toBe('false');
		await real.notice.value!.undo!();
		expect(prefer.s.imageNewTab).toBe(true);
	});

	test('保存先の鍵が無ければ「初期値に戻す」だけ', async () => {
		await mount([{ as: 'tiles', items: [{ key: 'fRenote', icon: 'ti ti-repeat' }] }]);
		expect(texts(await openTools('fRenote'))).toEqual([i18n.ts.resetToDefaultValue]);
	});

	test('resettable が false なら「初期値に戻す」を出さない。ほかに入れる物も無ければ、「…」ごと出さず、長押しでも開かない', async () => {
		for (const key of ['imgNewTab', 'fRenote']) {
			def(key).resettable = false;
			onTestFinished(() => { delete def(key).resettable; });
		}
		await mount([imgNewTab, { as: 'tiles', items: [{ key: 'fRenote', icon: 'ti ti-repeat' }] }]);
		expect(texts(await openTools('imgNewTab'))).toEqual([i18n.ts.copyPreferenceId, i18n.ts.overrideByAccount, i18n.ts.syncBetweenDevices]);
		closeMenu();
		expect(tools('fRenote')).toBeNull();
		mocks.popupMenu.mockClear();
		vi.useFakeTimers();
		toggle('fRenote').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true }));
		vi.advanceTimersByTime(1000);
		expect(mocks.popupMenu).not.toHaveBeenCalled();
	});

	test('2 つの鍵の組は、「初期値に戻す」を 1 つにし、残りを以前の名前の下に分ける', async () => {
		await prefer.commit('enableAbsoluteTime', true);
		await prefer.commit('enableMarkByDate', true);
		await mount([absTime]);
		const items = await openTools('absTimeMode');
		const rest = [i18n.ts.copyPreferenceId, i18n.ts.overrideByAccount, i18n.ts.syncBetweenDevices];
		expect(texts(items)).toEqual([i18n.ts.resetToDefaultValue, i18n.ts.enableAbsoluteTime, ...rest, i18n.ts.enableMarkByDate, ...rest]);
		expect(items.filter((i): i is MenuLabel => 'type' in i && i.type === 'label')).toHaveLength(2);
		// 見出しの下にあるのは、その鍵の操作
		(items.filter(i => 'text' in i && i.text === i18n.ts.copyPreferenceId)[1] as MenuButton).action(new MouseEvent('click'));
		expect(mocks.copyToClipboard).toHaveBeenCalledWith('enableMarkByDate');
		(items.filter(i => 'text' in i && i.text === i18n.ts.overrideByAccount)[0] as MenuSwitch).ref.value = true;
		await nextTick();
		expect(prefer.isAccountOverrided('enableAbsoluteTime')).toBe(true);
		expect(prefer.isAccountOverrided('enableMarkByDate')).toBe(false);
		resets(items)[0].action(new MouseEvent('click'));
		await settle();
		expect(reset).toHaveBeenCalledTimes(1);
		expect(def('absTimeMode').store!.get()).toBe('rel');
	});

	test('2 つ以上の鍵でできている項目には、鍵ごとの以前の名前がある', () => {
		for (const d of settingDefs.values()) {
			if (d.store == null || d.store.prefKeys.length < 2) continue;
			expect(d.store.prefKeys.map(key => d.prefNames?.[key]), d.key).toEqual(d.store.prefKeys.map(() => expect.stringMatching(/./)));
		}
	});
});

describe('長押し', () => {
	const point = (type: string, init: PointerEventInit = {}) => {
		toggle('imgNewTab').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 10, clientY: 10, bubbles: true, cancelable: true, ...init }));
	};
	beforeEach(async () => {
		await mount([imgNewTab]);
		vi.useFakeTimers();
	});

	test('「…」を開き、離したときに来る click では値を変えない', async () => {
		point('pointerdown');
		vi.advanceTimersByTime(499);
		expect(mocks.popupMenu).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
		expect(mocks.popupMenu.mock.lastCall![1]).toBe(tools('imgNewTab'));
		point('pointerup');
		// 止めないと、指の下に出たメニューの背景に click が届き、開いたとたんに閉じる
		const touchend = new Event('touchend', { bubbles: true, cancelable: true });
		toggle('imgNewTab').dispatchEvent(touchend);
		expect(touchend.defaultPrevented).toBe(true);
		toggle('imgNewTab').click();
		expect(change).not.toHaveBeenCalled();
		// 閉じたあとは、ふつうに押せる
		closeMenu();
		await vi.advanceTimersByTimeAsync(0);
		toggle('imgNewTab').click();
		expect(change).toHaveBeenCalledTimes(1);
	});

	test.each([
		['短く押した', () => { vi.advanceTimersByTime(200); point('pointerup'); }],
		['スクロールした', () => { point('pointermove', { clientY: 30 }); }],
		['端末がスクロールを始めた', () => { point('pointercancel'); }],
		['2 本目の指が触れた', () => { point('pointerdown', { pointerId: 2, isPrimary: false }); }],
	])('%sときは開かず、ふつうに押せる', (_, act) => {
		point('pointerdown');
		act();
		vi.advanceTimersByTime(1000);
		expect(mocks.popupMenu).not.toHaveBeenCalled();
		toggle('imgNewTab').click();
		expect(change).toHaveBeenCalledTimes(1);
	});

	test('指がわずかに揺れても続ける', () => {
		point('pointerdown');
		point('pointermove', { clientX: 13 });
		vi.advanceTimersByTime(500);
		expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
	});

	test('マウスの長押しと、途中で消えた項目では開かない', () => {
		point('pointerdown', { pointerType: 'mouse' });
		vi.advanceTimersByTime(1000);
		point('pointerdown');
		unmount();
		vi.advanceTimersByTime(1000);
		expect(mocks.popupMenu).not.toHaveBeenCalled();
	});
});

describe('本物のページ', () => {
	const pages = settingCategories.flatMap(category => category.pages);
	/** 選択肢を並べて見せる項目。ほかの選択は、1 行の中のメニューに入る */
	const pictures = new Set(pages.flatMap(page => page.groups).flatMap(group => group.rows).flatMap(row => row.as === 'reveal' || row.as === 'two' ? row.rows : [row]).flatMap(row => row.as === 'pictures' ? [row.key] : []));

	test.each(['default', 'simple', 'hataskey3', 'code', 'virtual'].flatMap(ui => pages.map(page => [ui, page.path, page] as const)))('%s の %s は、出す項目を 1 回ずつ描く', async (ui, path, page) => {
		setActiveUi(ui);
		window.localStorage.setItem('ui', ui);
		await mount([], page.groups.filter(group => group.ui == null || isUiAvailable(group.ui)));
		// tabSwipe は、Hataskey UI と UI S の組の両方に置く。1 つの UI では片方しか見えないので、数は 1 つに数える
		const drawn = [...new Set([...root.querySelectorAll<HTMLElement>('[data-setting]')].map(el => el.dataset.setting))];
		// ほかのページにも添えている項目。添えた所では、今の UI で効くかを見る
		const added: Record<string, string[]> = {
			'timeline/note': ['squareAvatars'], 'ui/parts': ['rssAt'], 'privacy/visibility': ['defaultNoteVisibility'], 'privacy/dm': ['chatEnter'], 'post/form': ['sFormPos'], 'notify/display': ['vFloat'], 'notify/push': ['email'], 'notify/sound': ['vSound', 'vVol'], 'data/backup': ['watermarkSync'],
			'apps/hatask': ['htTodo', 'htShared', 'htMood', 'htMoodTime'], 'apps/hatady': ['rcv_hatady'], 'apps/hatafeed': ['rcv_hatafeed'], 'apps/quake': ['eqNotify', 'eqMode', 'eqMin'], 'apps/mascot': ['msNotify', 'msReplaceToast'],
		};
		// 保存せず、書き出し・読み込みの確認の中で聞くスイッチは、ページに行が無い
		const asked = ['impReplies', 'expNoMute', 'expNoIdle'];
		const shown = [...settingDefs.values()].filter(d => asked.includes(d.key) ? false : d.page === path ? isSettingShown(d) : added[path]?.includes(d.key) === true && isSettingShown(d, false));
		expect(drawn.sort()).toEqual(shown.map(d => d.key).sort());
		for (const d of shown) {
			if (d.kind === 'switch') expect(toggle(d.key).getAttribute('aria-label')).toBe(d.label);
			else if (d.options != null && pictures.has(d.key)) expect(radios(d.key)).toHaveLength(d.options.length);
		}
	});
});
