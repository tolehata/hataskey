/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import type { MenuButton, MenuItem } from '@/types/menu.js';
import type { SettingCategory, SettingRow } from '@/settings/catalog.js';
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

const { collectPlaces, hasShownRows, settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { staged } = await import('@/settings/staged.js');
const { default: SetRows } = await import('./SetRows.vue');
const { openPanelKey } = await import('./open-panel.js');

const defs = settingDefs as Map<string, SettingDef>;
const own = new Set<string>();
const openPanel = vi.fn();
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
	openPanel.mockReset();
	mocks.popupMenu.mockReset();
	mocks.misskeyApi.mockReset();
});
afterEach(() => {
	staged.discard();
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
	app.provide(settingChangerKey, createSettingChanger());
	app.provide(openPanelKey, openPanel);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	// Vue は、要素を作ったのと同じミリ秒の click を捨てる
	await new Promise(resolve => window.setTimeout(resolve, 2));
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));
const item = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
const field = (key: string) => item(key).querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
const button = (name: string, within: ParentNode = root) => [...within.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;

function type(key: string, text: string, init: InputEventInit = {}): void {
	field(key).value = text;
	field(key).dispatchEvent(new InputEvent('input', { bubbles: true, ...init }));
}

function press(el: HTMLElement, key: string, init: KeyboardEventInit = {}): void {
	el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
}

describe('入力欄', () => {
	const row: SettingRow = { as: 'fields', items: [{ key: 'name', icon: 'ti ti-user', label: '名前' }] };

	test('その場で保存する欄は、フォーカスが外れるか Enter で 1 回だけ保存する', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>('旗') });
		await mount(row);
		expect(field('name').value).toBe('旗');
		expect(field('name').getAttribute('aria-label')).toBe('nameの名前');
		expect(item('name').textContent).toContain('名前');
		type('name', '旗 太郎');
		await settle();
		expect(sets).toEqual([]);
		press(field('name'), 'Enter');
		await settle();
		expect(sets).toEqual(['旗 太郎']);
		field('name').dispatchEvent(new FocusEvent('blur'));
		type('name', '');
		field('name').dispatchEvent(new FocusEvent('blur'));
		await settle();
		// 空の字は null
		expect(sets).toEqual(['旗 太郎', null]);
		expect(field('name').value).toBe('');
	});

	test('日本語入力の途中の Enter では保存しない', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>(null) });
		await mount(row);
		type('name', 'はた', { isComposing: true });
		press(field('name'), 'Enter', { isComposing: true });
		press(field('name'), 'Enter', { keyCode: 229 });
		await settle();
		expect(sets).toEqual([]);
		expect(field('name').value).toBe('はた');
	});

	test('ほかのサーバーに送信される欄は、打つたびにためて、通信しない。元の字に戻すと、ためた物から外れる', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>(''), federated: { patch: value => ({ name: value }) } });
		await mount(row);
		type('name', 'は');
		type('name', 'はた');
		const def = defs.get('name')!;
		expect(staged.valueOf(def)).toBe('はた');
		await settle();
		expect(field('name').value).toBe('はた');
		expect(item('name').querySelector('[data-pending]')).not.toBeNull();
		// 変換の途中の字は、決まるまでためない
		type('name', 'はたｓ', { isComposing: true });
		expect(staged.valueOf(def)).toBe('はた');
		await settle();
		expect(field('name').value).toBe('はたｓ');
		field('name').value = 'はた鯖';
		field('name').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
		expect(staged.valueOf(def)).toBe('はた鯖');
		type('name', '');
		expect(staged.has('name')).toBe(false);
		expect(sets).toEqual([]);
		expect(mocks.misskeyApi).not.toHaveBeenCalled();
	});

	test('欄の種類・長さの上限・例は、定義から渡す', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>('2000-01-02'), field: { type: 'date', maxLength: 50, placeholder: '例' } });
		add({ key: 'bio', kind: 'area', store: memory<string | null>('a\nb'), field: { maxLength: 1500 } });
		await mount({ as: 'fields', items: [...(row as Extract<SettingRow, { as: 'fields' }>).items, { key: 'bio', icon: 'ti ti-file-text' }] });
		expect([...['type', 'maxlength', 'placeholder'].map(name => field('name').getAttribute(name)), field('name').value]).toEqual(['date', '50', '例', '2000-01-02']);
		expect([field('bio').tagName, field('bio').getAttribute('maxlength'), field('bio').value]).toEqual(['TEXTAREA', '1500', 'a\nb']);
		// 改行の Enter では保存しない
		type('bio', 'a\nb\n');
		press(field('bio'), 'Enter');
		await settle();
		expect(sets).toEqual([]);
	});

	test('打ちかけの日付は、空として保存しない。離れると元の値に戻る', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>('2000-01-02'), field: { type: 'date' }, federated: { patch: value => ({ birthday: value }) } });
		await mount(row);
		const validity = vi.spyOn(field('name'), 'validity', 'get').mockReturnValue({ badInput: true } as ValidityState);
		type('name', '');
		expect(staged.has('name')).toBe(false);
		await settle();
		expect(field('name').value).toBe('');
		field('name').dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(field('name').value).toBe('2000-01-02');
		validity.mockReturnValue({ badInput: false } as ValidityState);
		type('name', '');
		expect(staged.valueOf(defs.get('name')!)).toBeNull();
	});

	test('打ったまま画面が閉じても、失わない', async () => {
		add({ key: 'name', kind: 'text', store: memory<string | null>(null) });
		await mount(row);
		type('name', '旗');
		unmount();
		unmount = () => {};
		expect(sets).toEqual(['旗']);
	});

	test('欄の中の長押しは、字を選ぶ操作なので「…」を開かない', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			add({ key: 'name', kind: 'text', store: memory<string | null>(null), resettable: true });
			const mounting = mount(row);
			vi.advanceTimersByTime(5);
			await mounting;
			for (const [el, times] of [[field('name'), 0], [item('name'), 1]] as const) {
				el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerType: 'touch' }));
				vi.advanceTimersByTime(600);
				expect(mocks.popupMenu).toHaveBeenCalledTimes(times);
			}
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('数の入力欄', () => {
	const row: SettingRow = { as: 'fields', items: [{ key: 'gap', icon: 'ti ti-clock' }] };

	test('number field keeps the value in range', async () => {
		add({ key: 'gap', kind: 'text', store: memory<number>(12), field: { type: 'number', unit: '秒' }, range: { min: 5, max: 1800, step: 1 } });
		await mount(row);
		expect(field('gap').type).toBe('number');
		expect(field('gap').getAttribute('inputmode')).toBe('numeric');
		const input = field('gap') as HTMLInputElement;
		expect([input.min, input.max, input.step]).toEqual(['5', '1800', '1']);
		// 単位は欄の右に出す
		expect(item('gap').textContent).toContain('秒');
		type('gap', '3');
		field('gap').dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(sets).toEqual([5]);
		expect(field('gap').value).toBe('5');
		type('gap', '2000');
		press(field('gap'), 'Enter');
		await settle();
		expect(sets).toEqual([5, 1800]);
		// 数でない字は保存せず、元の値を出す
		const validity = vi.spyOn(field('gap'), 'validity', 'get').mockReturnValue({ badInput: true } as ValidityState);
		type('gap', '');
		field('gap').dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(sets).toEqual([5, 1800]);
		expect(field('gap').value).toBe('1800');
		validity.mockReturnValue({ badInput: false } as ValidityState);
		// 空にしても保存しない
		type('gap', '');
		field('gap').dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(sets).toEqual([5, 1800]);
		expect(field('gap').value).toBe('1800');
		// 刻みに合わない値は、近い刻みに寄せる
		type('gap', '12.4');
		field('gap').dispatchEvent(new FocusEvent('blur'));
		await settle();
		expect(sets).toEqual([5, 1800, 12]);
	});
});

describe('1 色の行', () => {
	test('single color reads and writes one color', async () => {
		const { singleColor } = await import('@/settings/stores.js');
		const inner = memory('#000000');
		const store = singleColor(inner);
		expect(store.get()).toEqual(['#000000']);
		expect(store.initial()).toEqual(['#000000']);
		await store.set(['#ff0000']);
		expect(sets).toEqual(['#ff0000']);
		expect(inner.get()).toBe('#ff0000');
		expect(store.get()).toEqual(['#ff0000']);
		await store.reset();
		expect(inner.get()).toBe('#000000');
	});
});

describe('1 行の選択', () => {
	const row: SettingRow = { as: 'select', key: 'accept', icon: 'ti ti-mood-happy', label: '受け取る' };
	const options = [{ value: null, label: 'すべて' }, { value: 'likeOnly', label: 'いいねのみ' }];
	const select = () => item('accept').querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;

	test('今の値の名前のボタンを押すとメニューが開き、選んだ値に印が付く。選ぶと保存する', async () => {
		add({ key: 'accept', kind: 'select', store: memory<string | null>(null), options });
		let close = () => {};
		mocks.popupMenu.mockImplementation(() => new Promise<void>(resolve => { close = resolve; }));
		await mount(row);
		expect(select().textContent!.trim()).toBe('すべて');
		expect(select().getAttribute('aria-label')).toBe('acceptの名前: すべて');
		const arrow = select().querySelector('i')!.className;
		select().click();
		await nextTick();
		expect(select().getAttribute('aria-expanded')).toBe('true');
		expect(select().querySelector('i')!.className).not.toBe(arrow);
		const [items, anchor] = mocks.popupMenu.mock.calls[0] as [MenuItem[], HTMLElement];
		expect(anchor).toBe(select());
		expect((items as MenuButton[]).map(({ type: kind, text, active }) => [kind, text, active])).toEqual([[undefined, 'すべて', true], [undefined, 'いいねのみ', false]]);
		(items[1] as MenuButton).action(new MouseEvent('click'));
		close();
		await settle();
		expect(sets).toEqual(['likeOnly']);
		expect(select().textContent!.trim()).toBe('いいねのみ');
		expect(select().getAttribute('aria-expanded')).toBe('false');
	});

	test('選択肢に無い値は、その値のまま出す。無いときは「未設定」', async () => {
		add({ key: 'accept', kind: 'select', store: memory<string | null>('xx'), options: options.slice(1), enabled: () => false });
		await mount(row);
		expect(select().textContent!.trim()).toBe('xx');
		expect(select().disabled).toBe(true);
		await defs.get('accept')!.store!.set(null);
		await nextTick();
		expect(select().textContent!.trim()).toBe('未設定');
	});
});

describe('ワードの一覧', () => {
	const row: SettingRow = { as: 'words', key: 'words', icon: 'ti ti-fold', label: '折りたたむ', placeholder: 'ワードを追加' };
	const chips = () => [...item('words').querySelectorAll('li')].map(li => li.textContent!.trim());
	const alert = () => item('words').querySelector('[role="alert"]');
	const addButton = () => button('追加', item('words'));

	test('保存できなければ、打った字を欄に戻す。その間に打った字は消さない', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const replies = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
		const store = memory<unknown>(['a']);
		const write = store.set;
		let count = 0;
		add({ key: 'words', kind: 'custom', store: { ...store, set: async value => {
			await write(value);
			await replies[count++]?.promise;
		} } });
		await mount(row);
		for (const [i, typed, left] of [[0, '', '長い語'], [1, '別の語', '別の語']] as const) {
			type('words', '長い語');
			press(field('words'), 'Enter');
			await settle();
			expect(field('words').value).toBe('');
			if (typed !== '') type('words', typed);
			replies[i].reject(new Error());
			count = 2;
			await settle();
			count = 1;
			expect([chips(), field('words').value]).toEqual([['a'], left]);
		}
	});

	test('足しても消しても、ほかの語の形と順番は変わらない', async () => {
		add({ key: 'words', kind: 'custom', store: memory<unknown>([['a', 'b'], '/c d/i', ['e']]) });
		await mount(row);
		expect(chips()).toEqual(['a b', '/c d/i', 'e']);
		type('words', 'f g');
		press(field('words'), 'Enter');
		await settle();
		expect(field('words').value).toBe('');
		type('words', '/h/');
		addButton().click();
		await settle();
		expect(sets.at(-1)).toEqual([['a', 'b'], '/c d/i', ['e'], ['f', 'g'], '/h/']);
		button('「e」を削除').focus();
		button('「e」を削除').click();
		await settle();
		expect(sets.at(-1)).toEqual([['a', 'b'], '/c d/i', ['f', 'g'], '/h/']);
		// 消したあとは、続けて消せるように、次の語のボタンへ。最後の 1 語まで消したら入力欄へ
		expect(window.document.activeElement).toBe(button('「f g」を削除'));
		for (const name of ['/h/', 'f g', '/c d/i', 'a b']) {
			button(`「${name}」を削除`).click();
			await settle();
		}
		expect(sets.at(-1)).toEqual([]);
		expect(window.document.activeElement).toBe(field('words'));
	});

	test('日本語入力の途中の Enter では足さない。空も足さない', async () => {
		add({ key: 'words', kind: 'custom', store: memory<unknown>([]) });
		await mount(row);
		type('words', 'はた', { isComposing: true });
		press(field('words'), 'Enter', { isComposing: true });
		press(field('words'), 'Enter', { keyCode: 229 });
		type('words', '  ');
		press(field('words'), 'Enter');
		addButton().click();
		await settle();
		expect(sets).toEqual([]);
	});

	test('壊れた正規表現は足さず、欄のすぐ下に理由を出し、入力は残す。打ち直すと消える', async () => {
		add({ key: 'words', kind: 'custom', store: memory<unknown>([]) });
		await mount(row);
		type('words', '/(/');
		press(field('words'), 'Enter');
		await settle();
		expect(sets).toEqual([]);
		expect(field('words').value).toBe('/(/');
		expect(alert()!.textContent).toMatch(/正規表現エラー.*\S/s);
		expect(field('words').getAttribute('aria-invalid')).toBe('true');
		expect(field('words').getAttribute('aria-describedby')).toBe(alert()!.id);
		type('words', '/(a)/');
		await settle();
		expect(alert()!.textContent!.trim()).toBe('');
		expect(field('words').getAttribute('aria-invalid')).toBe('false');
	});

	test('同じ形の語は足さず、そのことを示す', async () => {
		add({ key: 'words', kind: 'custom', store: memory<unknown>([['a', 'b']]) });
		await mount(row);
		type('words', ' a  b ');
		press(field('words'), 'Enter');
		await settle();
		expect(sets).toEqual([]);
		expect(alert()!.textContent!.trim()).toBe('すでに追加されています');
		type('words', 'b a');
		press(field('words'), 'Enter');
		await settle();
		expect(sets).toEqual([[['a', 'b'], ['b', 'a']]]);
	});

	test('plain なら、字のまま 1 語ずつ', async () => {
		add({ key: 'words', kind: 'custom', store: memory<unknown>(['a.example']) });
		await mount({ ...row, plain: true } as SettingRow);
		for (const word of [' /(/ ', 'x y', 'a.example']) {
			type('words', word);
			press(field('words'), 'Enter');
			await settle();
		}
		expect(sets.at(-1)).toEqual(['a.example', '/(/', 'x y']);
		expect(chips()).toEqual(['a.example', '/(/', 'x y']);
	});
});

describe('同じ選択肢が並ぶ項目', () => {
	const row: SettingRow = {
		as: 'choices',
		options: [{ value: 'private', icon: 'ti ti-user' }, { value: 'followers', icon: 'ti ti-users' }, { value: 'public', icon: 'ti ti-world' }],
		items: [{ key: 'following', icon: 'ti ti-user-share' }, { key: 'reactions', icon: 'ti ti-heart', label: 'リアクション', map: { private: false, public: true } }],
	};
	const radios = (key: string) => [...item(key).querySelectorAll<HTMLButtonElement>('[role="radio"]')];
	const checked = (key: string) => radios(key).map(radio => `${radio.textContent!.trim()}:${radio.getAttribute('aria-checked')}`);

	test('項目ごとに、選べる物だけを並べ、map の値で読み書きする', async () => {
		add({ key: 'following', kind: 'segment', store: memory<string>('followers'), options: [{ value: 'public', label: '全員' }, { value: 'followers', label: 'フォロワー' }, { value: 'private', label: '自分' }] });
		add({ key: 'reactions', kind: 'segment', store: memory<boolean>(true), options: [{ value: false, label: '自分' }, { value: true, label: '全員' }] });
		await mount(row);
		expect(checked('following')).toEqual(['自分:false', 'フォロワー:true', '全員:false']);
		expect(checked('reactions')).toEqual(['自分:false', '全員:true']);
		expect(item('reactions').querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBe('reactionsの名前');
		radios('reactions')[0].click();
		await settle();
		expect(sets).toEqual([false]);
		expect(checked('reactions')).toEqual(['自分:true', '全員:false']);
		press(radios('following')[1], 'ArrowRight');
		await settle();
		expect(sets.at(-1)).toBe('public');
		expect(window.document.activeElement).toBe(radios('following')[2]);
	});

	test('出せない項目は並べず、1 つも無ければ行ごと出さない', async () => {
		add({ key: 'following', kind: 'segment', store: memory<string>('public'), options: [], when: () => false });
		expect(hasShownRows([row])).toBe(false);
		await mount(row);
		expect(root.querySelector('[data-setting]')).toBeNull();
	});
});

describe('次の操作を開く項目', () => {
	test('nav はパネルを開き、action はその場で動く。短い名前・今の値・危険な操作の色を渡せる', async () => {
		const run = vi.fn(async () => {});
		const def = add({ key: 'email', kind: 'nav', panel: async () => ({}) });
		add({ key: 'close', kind: 'action', run });
		await mount({ as: 'links', items: [{ key: 'email', icon: 'ti ti-mail', label: 'メール', value: () => 'a@example.com' }, { key: 'close', icon: 'ti ti-user-x', danger: true }] });
		const [email, close] = root.querySelectorAll('button');
		expect(email.textContent).toContain('メール');
		expect(email.textContent).toContain('a@example.com');
		expect(item('close').hasAttribute('data-danger')).toBe(true);
		expect(item('email').hasAttribute('data-danger')).toBe(false);
		email.click();
		expect(openPanel.mock.calls).toEqual([[def]]);
		expect(run).not.toHaveBeenCalled();
		close.click();
		expect(run).toHaveBeenCalledTimes(1);
		expect(openPanel).toHaveBeenCalledTimes(1);
	});
});

test('custom は、渡した部品を定義と一緒に描く', async () => {
	const def = add({ key: 'days', kind: 'custom', store: memory<number>(3) });
	const component = defineComponent({ props: { def: { type: Object, required: true } }, setup: props => () => h('p', { 'data-custom': props.def.key }) });
	await mount({ as: 'custom', key: 'days', icon: 'ti ti-x', component });
	expect(root.querySelector('[data-custom]')!.getAttribute('data-custom')).toBe('days');
	def.when = () => false;
	expect(hasShownRows([{ as: 'custom', key: 'days', icon: 'ti ti-x', component }])).toBe(false);
});

test('足した種類の行も、検索から場所が分かる', () => {
	const rows: SettingRow[] = [
		{ as: 'fields', items: [{ key: 'a', icon: '', label: 'A' }] },
		{ as: 'select', key: 'b', icon: '', label: 'B' },
		{ as: 'words', key: 'c', icon: '', placeholder: '' },
		{ as: 'choices', options: [], items: [{ key: 'd', icon: '', label: 'D' }] },
		{ as: 'custom', key: 'e', icon: 'ti ti-x', component: {} },
		{ as: 'links', items: [{ key: 'f', icon: '', label: 'F' }] },
	];
	const category = { id: 'x', label: '', icon: '', hue: 0, pages: [{ path: 'x/y', label: '', icon: '', groups: [{ rows }] }] } satisfies SettingCategory;
	const places = collectPlaces([category], new Map('abcdef'.split('').map(key => [key, { page: 'x/y' }])));
	expect([...places].map(([key, { label }]) => [key, label])).toEqual([['a', 'A'], ['b', 'B'], ['c', undefined], ['d', 'D'], ['e', undefined], ['f', 'F']]);
});
