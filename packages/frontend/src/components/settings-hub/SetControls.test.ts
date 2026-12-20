/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, shallowRef } from 'vue';
import type { SettingRow } from '@/settings/catalog.js';
import type { SettingDef, SettingStore } from '@/settings/types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({ popupMenu: vi.fn(), misskeyApi: vi.fn() }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), popupMenu: mocks.popupMenu }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.misskeyApi }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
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
const { default: SetRows } = await import('./SetRows.vue');
const { default: SetChips } = await import('./SetChips.vue');

const defs = settingDefs as Map<string, SettingDef>;
const own = new Set<string>();
let changer: ReturnType<typeof createSettingChanger>;
let sets: unknown[];
let root: HTMLElement;
let unmount = () => {};

/** 覚えておくだけの保存先。書いた値を sets に控える */
function memory<T>(initial: T): SettingStore<T> {
	const value = shallowRef(initial);
	const store: SettingStore<T> = {
		get: () => value.value,
		set: async next => {
			sets.push(next);
			value.value = next;
		},
		reset: () => store.set(initial),
		initial: () => initial,
		snapshot: () => {
			const before = value.value;
			return () => store.set(before);
		},
		prefKeys: [],
	};
	return store;
}

function add(def: Partial<SettingDef> & Pick<SettingDef, 'key' | 'kind'>): SettingDef {
	const full: SettingDef = { page: 'timeline/note', label: `${def.key}の名前`, store: null, resettable: false, ...def };
	own.add(full.key);
	defs.set(full.key, full);
	return full;
}

beforeEach(async () => {
	holder.prefer = await createPreferFixture().boot();
	sets = [];
	mocks.popupMenu.mockReset();
	mocks.misskeyApi.mockReset();
});
afterEach(() => {
	unmount();
	unmount = () => {};
	for (const key of own) defs.delete(key);
	own.clear();
	vi.restoreAllMocks();
});

async function mount(...rows: SettingRow[]): Promise<void> {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(SetRows, { rows }) });
	changer = createSettingChanger();
	app.provide(settingChangerKey, changer);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	// Vue は、要素を作ったのと同じミリ秒の click を捨てる
	await new Promise(resolve => window.setTimeout(resolve, 2));
}

/** 保存の結果と描き直しを待つ。Vue は、要素を作ったのと同じミリ秒の click を捨てるので、少し間を空ける */
const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const item = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
const button = (name: string) => [...root.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;

function press(el: Element, key: string, type = 'keydown'): void {
	el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
}

const pressed = (key: string) => [...item(key).querySelectorAll('[aria-pressed]')].map(el => el.getAttribute('aria-pressed'));

describe('つまみ', () => {
	const row: SettingRow = { as: 'range', key: 'size', low: { text: 'A' }, high: { icon: 'ti ti-x' } };
	const input = () => item('size').querySelector('input')!;
	const size = (initial: number, more: Partial<SettingDef> = {}) => add({ key: 'size', kind: 'range', store: memory(initial), range: { min: 1, max: 12, step: 1, format: value => `${value}px` }, ...more });

	function slide(value: number, ...types: ('input' | 'change')[]): void {
		input().value = String(value);
		for (const type of types) input().dispatchEvent(new Event(type, { bubbles: true }));
	}

	test('端から端まで動かしても、保存は離したときの 1 回。「元に戻す」で、動かす前の値に戻る', async () => {
		size(3);
		await mount(row);
		for (let i = 1; i <= 10; i++) slide(i, 'input');
		await settle();
		expect(sets).toEqual([]);
		expect(item('size').textContent).toContain('10px');
		expect(input().getAttribute('aria-valuetext')).toBe('10px');
		slide(10, 'change');
		await settle();
		expect(sets).toEqual([10]);
		await changer.notice.value!.undo!();
		await settle();
		expect(sets).toEqual([10, 3]);
		expect(input().value).toBe('3');
	});

	test('矢印キーは、押すごとに 1 回ずつ保存する。押し続けたら、離したときの 1 回', async () => {
		size(3);
		await mount(row);
		const arrow = (value: number) => {
			press(input(), 'ArrowRight');
			slide(value, 'input', 'change');
		};
		arrow(4);
		press(input(), 'ArrowRight', 'keyup');
		arrow(5);
		press(input(), 'ArrowRight', 'keyup');
		await settle();
		expect(sets).toEqual([4, 5]);
		for (const value of [6, 7, 8]) arrow(value);
		await settle();
		expect(sets).toEqual([4, 5]);
		press(input(), 'ArrowRight', 'keyup');
		await settle();
		expect(sets).toEqual([4, 5, 8]);
		// 押したまま、ほかへ移ったとき
		arrow(9);
		input().dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(sets).toEqual([4, 5, 8, 9]);
	});

	test('スクロールに替わって pointercancel が来たら、動かした分を捨てる。遅れて change が来ても保存しない', async () => {
		size(3);
		await mount(row);
		slide(9, 'input');
		await settle();
		input().dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
		input().dispatchEvent(new Event('change', { bubbles: true }));
		await settle();
		expect([input().value, item('size').textContent, sets]).toEqual(['3', expect.stringContaining('3px'), []]);
	});

	test.each(['blur', 'pointerup'])('change が来ないまま %s で終わったら、動かした分を捨てて、保存先の値を見せる', async type => {
		const { store } = size(3);
		await mount(row);
		slide(9, 'input');
		await settle();
		input().dispatchEvent(new Event(type, { bubbles: true }));
		await settle();
		expect([input().value, sets]).toEqual(['3', []]);
		await store!.set(7);
		await settle();
		expect([input().value, item('size').textContent]).toEqual(['7', expect.stringContaining('7px')]);
	});

	test('pointerup のあとに change が来れば、保存する', async () => {
		size(3);
		await mount(row);
		slide(9, 'input');
		input().dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		slide(9, 'change');
		await settle();
		expect([input().value, sets]).toEqual(['9', [9]]);
	});

	test.each([[30, '12'], [-5, '1'], [Number.NaN, '1']])('%s は範囲に収めて見せる', async (value, shown) => {
		size(value);
		await mount(row);
		expect(input().value).toBe(shown);
		expect(item('size').textContent).toContain(`${shown}px`);
	});

	test('範囲の外の値は、収めてから保存する', async () => {
		size(3);
		await mount(row);
		input().max = '100';
		slide(30, 'input', 'change');
		await settle();
		expect(sets).toEqual([12]);
	});

	test('右端の数字を押すと初期値に戻る。戻せない項目では、押せない字', async () => {
		size(3, { resettable: true });
		await mount(row);
		slide(9, 'input', 'change');
		await settle();
		button('初期値に戻す: sizeの名前').click();
		await settle();
		expect(sets).toEqual([9, 3]);
		unmount();
		size(3);
		await mount(row);
		expect(item('size').querySelector('button')).toBeNull();
		expect(item('size').textContent).toContain('3px');
	});
});

describe('いくつでも選べる札', () => {
	const row: SettingRow = { as: 'chips', key: 'places', icon: 'ti ti-photo', icons: { a: 'ti ti-home', b: 'ti ti-user', c: 'ti ti-x' } };
	const options = ['a', 'b', 'c'].map(value => ({ value, label: value.toUpperCase() })) as never;

	test('値は選択肢の順。0 個も選べて、選択肢に無い値は残す', async () => {
		add({ key: 'places', kind: 'chips', store: memory(['c', 'old']), options });
		await mount(row);
		expect(pressed('places')).toEqual(['false', 'false', 'true']);
		button('A').click();
		await settle();
		expect(pressed('places')).toEqual(['true', 'false', 'true']);
		button('C').click();
		button('A').click();
		await settle();
		expect(sets).toEqual([['a', 'c', 'old'], ['a', 'old'], ['old']]);
		expect(pressed('places')).toEqual(['false', 'false', 'false']);
	});

	test('keepOne では、残りが 1 つのとき、その札は外せない', async () => {
		const def = add({ key: 'places', kind: 'chips', store: memory(['a', 'b']), options });
		root = window.document.createElement('div');
		window.document.body.append(root);
		const app = createApp({ render: () => h(SetChips, { def, icon: 'ti ti-photo', icons: row.icons, keepOne: true }) });
		changer = createSettingChanger();
		app.provide(settingChangerKey, changer);
		app.mount(root);
		unmount = () => {
			app.unmount();
			root.remove();
		};
		await new Promise(resolve => window.setTimeout(resolve, 2));
		button('A').click();
		await settle();
		expect(sets).toEqual([['b']]);
		expect(pressed('places')).toEqual(['false', 'true', 'false']);
		expect(button('B').disabled).toBe(true);
		button('B').click();
		await settle();
		expect(sets).toEqual([['b']]);
	});

	test('locked の選択肢は押せず、理由を見せる', async () => {
		add({ key: 'places', kind: 'chips', store: memory(['b']), options, locked: value => value === 'b' ? '常に表示' : null });
		await mount(row);
		const locked = [...item('places').querySelectorAll('button')][1];
		expect([locked.disabled, locked.textContent, locked.getAttribute('aria-pressed')]).toEqual([true, 'B常に表示', 'true']);
	});
});

test('1 つを選ぶ項目でも、locked の選択肢は押せず、矢印キーでも飛ばす', async () => {
	const options = ['a', 'b', 'c'].map(value => ({ value, label: value.toUpperCase() }));
	add({ key: 'font', kind: 'segment', store: memory('a'), options, locked: value => value === 'b' ? '未登録' : null });
	for (const art of [undefined, { a: { text: 'a' } }]) {
		sets = [];
		await mount({ as: 'pictures', key: 'font', art });
		const radios = [...item('font').querySelectorAll<HTMLButtonElement>('[role="radio"]')];
		expect(radios.map(radio => radio.disabled)).toEqual([false, true, false]);
		expect(radios[1].textContent).toContain('未登録');
		press(radios[0], 'ArrowRight');
		await settle();
		expect(sets).toEqual(['c']);
		press(radios[2], 'ArrowLeft');
		await settle();
		unmount();
	}
});

describe('並べ替え', () => {
	const items = () => ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, label: id.toUpperCase(), icon: 'ti ti-x' }));
	const order = (initial: string[], more: Partial<Extract<SettingRow, { as: 'order' }>> = {}) => {
		add({ key: 'tabs', kind: 'order', store: memory(initial), resettable: true });
		return mount({ as: 'order', key: 'tabs', icon: 'ti ti-menu-2', items, ...more });
	};
	const cards = () => [...item('tabs').querySelectorAll<HTMLElement>('[data-order-id]')];
	const shown = () => cards().map(card => card.dataset.orderId);
	const grip = (id: string) => cards().find(card => card.dataset.orderId === id)!.querySelector<HTMLElement>('[data-set-grip]')!;
	const hideButton = (name: string) => button(`「${name}」を非表示`);
	const addButton = (name: string) => button(`「${name}」を追加`);

	test('矢印キーで動かす。選択肢に無い id は、値の中の場所を変えない。動かしたことを読み上げ、フォーカスは付いていく', async () => {
		await order(['a', 'x', 'b']);
		expect(shown()).toEqual(['a', 'b']);
		grip('b').focus();
		press(grip('b'), 'ArrowLeft');
		await settle();
		expect(sets).toEqual([['b', 'x', 'a']]);
		expect(shown()).toEqual(['b', 'a']);
		expect(window.document.activeElement).toBe(grip('b'));
		expect(item('tabs').querySelector('[role="status"]')!.textContent).toBe('Bを1番目に移動しました');
		press(grip('b'), 'ArrowUp');
		await settle();
		expect(sets).toHaveLength(1);
		press(grip('b'), 'ArrowDown');
		await settle();
		expect(sets.at(-1)).toEqual(['a', 'x', 'b']);
	});

	/** 札をつかむ。返す関数で、番号の場所に放す。Sortable と同じ順に知らせる */
	function grab(id: string) {
		type Handlers = Record<'onStart' | 'onUpdate' | 'onEnd', (ev: unknown) => void>;
		const list = item('tabs').querySelector('ul')!;
		const { options } = (list as unknown as { __draggable_component__: { _sortable: { options: Handlers } } }).__draggable_component__._sortable;
		const card = cards().find(el => el.dataset.orderId === id)!;
		const oldIndex = cards().indexOf(card);
		options.onStart({ item: card });
		return (to: number) => {
			if (card.isConnected) list.insertBefore(card, cards().filter(el => el !== card)[to] ?? null);
			const newIndex = card.isConnected ? cards().indexOf(card) : oldIndex;
			const ev = { item: card, from: list, oldIndex, newIndex };
			if (newIndex !== oldIndex) options.onUpdate(ev);
			options.onEnd(ev);
		};
	}

	test('つかんで動かしたときも、保存は 1 回', async () => {
		await order(['a', 'x', 'b', 'c']);
		grab('a')(2);
		await settle();
		expect(sets).toEqual([['b', 'x', 'c', 'a']]);
		expect(shown()).toEqual(['b', 'c', 'a']);
	});

	test.each<[string[], number, string[]]>([
		[['b', 'a', 'c'], 2, ['b', 'c', 'a']],
		[['b', 'a', 'c'], 1, ['b', 'a', 'c']],
		[['b', 'c', 'a'], 0, ['a', 'b', 'c']],
		[['b', 'c', 'd'], 2, ['b', 'c', 'd']],
		[['a', 'b'], 2, ['b', 'a']],
	])('a をつかんでいる間に、ほかの所で %j に変わっても、a だけが動く。無くなっていたら何もしない', async (outside, to, result) => {
		await order(['a', 'b', 'c']);
		const drop = grab('a');
		await defs.get('tabs')!.store!.set(outside);
		await settle();
		drop(to);
		await settle();
		expect(sets.at(-1)).toEqual(result);
		expect(shown()).toEqual(result);
	});

	test('× で外して下の段に移し、押すと末尾に入る。フォーカスは残った札に移る', async () => {
		await order(['a', 'b', 'c']);
		hideButton('B').click();
		await settle();
		expect(shown()).toEqual(['a', 'c']);
		expect(window.document.activeElement).toBe(grip('c'));
		addButton('B').click();
		await settle();
		expect(sets).toEqual([['a', 'c'], ['a', 'c', 'b']]);
		expect(window.document.activeElement).toBe(grip('b'));
	});

	test('max に達したら、足せない', async () => {
		await order(['a', 'b', 'c', 'd'], { max: 4 });
		expect(item('tabs').textContent).toContain('4/4');
		expect(addButton('E').disabled).toBe(true);
		hideButton('A').click();
		await settle();
		expect(item('tabs').textContent).toContain('3/4');
		expect(addButton('E').disabled).toBe(false);
	});

	test('見えない id で上限に達していても、足した物を捨てない。見えない物から外す', async () => {
		// x・y は今は選べない機能（ロールで見えない画面など）。見えているのは 2 つ
		await order(['x', 'a', 'y', 'b'], { max: 4 });
		expect(addButton('C').disabled).toBe(false);
		addButton('C').click();
		await settle();
		expect(sets.at(-1)).toEqual(['a', 'y', 'b', 'c']);
		expect(shown()).toEqual(['a', 'b', 'c']);
	});

	test('fixed と、最後の 1 枚には × が無い', async () => {
		await order(['a', 'b', 'c'], { fixed: ['a'] });
		expect(hideButton('A')).toBeUndefined();
		hideButton('B').click();
		await settle();
		hideButton('C').click();
		await settle();
		expect(shown()).toEqual(['a']);
		unmount();
		await order(['b']);
		expect(hideButton('B')).toBeUndefined();
	});

	test('取っ手の長押しでは、項目のメニューを開かない', async () => {
		await order(['a', 'b']);
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			for (const [target, times] of [[grip('a'), 0], [cards()[0], 1]] as const) {
				target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', isPrimary: true }));
				vi.advanceTimersByTime(600);
				expect(mocks.popupMenu).toHaveBeenCalledTimes(times);
			}
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('色', () => {
	const row: SettingRow = { as: 'colors', key: 'colors', icons: ['ti ti-world', 'ti ti-home'], labels: ['公開', 'ホーム'] };
	const inputs = () => [...item('colors').querySelectorAll('input')];

	function pick(index: number, value: string, type: string): void {
		const input = inputs()[index];
		Object.defineProperty(input, 'value', { value, configurable: true, writable: true });
		input.dispatchEvent(new Event(type, { bubbles: true }));
	}

	test('選び終えたときに 1 回だけ保存する。名前が付いている', async () => {
		add({ key: 'colors', kind: 'color', store: memory(['#111111', '#222222']) });
		await mount(row);
		expect(inputs().map(input => input.getAttribute('aria-label'))).toEqual(['colorsの名前: 公開', 'colorsの名前: ホーム']);
		for (const value of ['#333333', '#444444']) pick(1, value, 'input');
		await settle();
		expect(sets).toEqual([]);
		expect(inputs()[1].parentElement!.style.getPropertyValue('--c')).toBe('#444444');
		pick(1, '#444444', 'change');
		await settle();
		expect(sets).toEqual([['#111111', '#444444']]);
	});

	test('保存した値が短いときは、欠けた所を初期値で埋める', async () => {
		const store = { ...memory<string[]>(['#111111']), initial: () => ['#aaaaaa', '#bbbbbb'] };
		add({ key: 'colors', kind: 'color', store });
		await mount(row);
		expect(inputs()[1].value).toBe('#bbbbbb');
		pick(0, '#333333', 'change');
		await settle();
		expect(sets).toEqual([['#333333', '#bbbbbb']]);
	});

	test('指の長押しで「…」を開く。そのあと指を離しても、色の窓は開かない', async () => {
		add({ key: 'colors', kind: 'color', store: memory(['#111111', '#222222']), resettable: true });
		await mount(row);
		mocks.popupMenu.mockReturnValue(new Promise(() => {}));
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			inputs()[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', isPrimary: true }));
			vi.advanceTimersByTime(600);
		} finally {
			vi.useRealTimers();
		}
		expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
		for (const type of ['touchend', 'click']) {
			const ev = new Event(type, { bubbles: true, cancelable: true });
			inputs()[0].dispatchEvent(ev);
			expect(ev.defaultPrevented, type).toBe(true);
		}
	});

	test.each(['', 'red', '#123', '#12345g'])('「%s」は保存しない', async value => {
		add({ key: 'colors', kind: 'color', store: memory(['#111111', '#222222']) });
		await mount(row);
		pick(0, value, 'change');
		await settle();
		expect(sets).toEqual([]);
	});
});

describe('UI の縮図', () => {
	const ui = (key: string, id: string) => item(key).querySelector<HTMLButtonElement>(`[data-ui="${id}"]`)!;

	test('いくつでも選べる形では、値は UI の順の配列。選べない UI は、理由を見せて押せない', async () => {
		add({ key: 'rss', kind: 'chips', store: memory(['s']), locked: value => value === 'v' ? '非対応' : null });
		await mount({ as: 'uis', key: 'rss', icon: 'ti ti-rss' });
		expect(pressed('rss')).toEqual(['false', 'true', 'false', 'false', 'false']);
		ui('rss', 'simple').click();
		await settle();
		expect(sets).toEqual([['simple', 's']]);
		expect(ui('rss', 'v').disabled).toBe(true);
		expect(ui('rss', 'v').textContent).toContain('非対応');
	});

	test('single は 1 つだけ選び、値は UiId。矢印キーはフォーカスだけを移す', async () => {
		add({ key: 'ui', kind: 'select', store: memory('s'), locked: value => value === 'c' ? '利用できません' : null });
		await mount({ as: 'uis', key: 'ui', icon: 'ti ti-layout', single: true });
		expect(item('ui').querySelector('[aria-checked="true"]')).toBe(ui('ui', 's'));
		ui('ui', 's').focus();
		press(ui('ui', 's'), 'ArrowRight');
		await settle();
		expect(window.document.activeElement).toBe(ui('ui', 'v'));
		expect(sets).toEqual([]);
		ui('ui', 'v').click();
		await settle();
		expect(sets).toEqual(['v']);
	});

	test('縮図の部品を渡すと、UI と場所を渡して描く', async () => {
		add({ key: 'rss', kind: 'chips', store: memory([]) });
		const art = defineComponent({ props: ['ui', 'part'], setup: props => () => h('img', { alt: '', 'data-art': `${props.ui}:${props.part}` }) });
		await mount({ as: 'uis', key: 'rss', icon: 'ti ti-rss', art, part: 'rss' });
		expect([...item('rss').querySelectorAll<HTMLElement>('[data-art]')].map(el => el.dataset.art)).toEqual(['simple:rss', 's:rss', 'c:rss', 'v:rss', 'misskey:rss']);
	});
});
