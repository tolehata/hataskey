/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お気に入りのページ（設計 6.5.2。モック ui/favorites-page.js の柱と選ぶ画面の写し）。
// 柱は、本物の Hatask のホームを、選んだ 4 枚までのカードだけのスマホの 1 列で描く（HatagoesPane の homeLayout）。
// 選んだカードの並びは輪の項目の cards に書き（ringEntry）、中のホームの値は UI V の端末の保存（vStorage）にだけ書く。
// 選ぶ画面はモックの形のまま：✓ で保存して組み直し、× と Esc で捨てる。5 枚目は入らない。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { V_ACTIONS, createVActions, registerActions } from '../inject.js';
import { glassSkinClass } from '../glass/index.js';
import { PAGE_PATHS } from '../pages.js';
import { favoriteName } from '../data/favorites-cards.js';
import { fillPlan } from '../logic/fav-fill.js';
import VFavoritesPage from './VFavoritesPage.vue';
import type { App, VNode } from 'vue';
import type { VRingEntry } from '../world-types.js';
import { defaultHataskHomeLayout, hataskCompactCards } from '@/utility/hatask-home-layout.js';
import type { HataskCompactCard, HataskHomeLayout } from '@/utility/hatask-home-layout.js';

/** 無ければ投げる（テストの中で、要素などが無いことを `!` で黙らせない） */
function must<T>(v: T | null | undefined): T {
	if (v == null) throw new Error('見つからない');
	return v;
}

type PaneRecord = { props: Record<string, unknown>; emit: (ev: string, ...args: unknown[]) => void; unmounted: boolean };

const mocks = vi.hoisted(() => ({
	panes: [] as PaneRecord[],
	/** 本物のホームの形を描くとき（柱を伸ばす試し）。null ならただの箱 */
	home: null as ((make: typeof h) => VNode) | null,
	homePrefs: 0,
	api: vi.fn(() => new Promise(() => {})),
	me: { id: 'me', isAdmin: false, isModerator: false, policies: {} } as object | null,
	paneProps: ['app', 'path', 'active', 'monochrome', 'appearance', 'launcherApps', 'wide', 'newLook', 'lookChosen', 'windowed', 'homeLayout', 'saveHomeLayout', 'homeEditing', 'darkSync', 'feedHeader', 'feedCase', 'feedOverlay', 'hatadyLookActions', 'hatadyLookRow2', 'hatadyLookPop'],
}));

// 本物のペインの代わりに、受け取った値と知らせの口を記録する
vi.mock('@/components/hatagoes/HatagoesPane.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount } = await import('vue');
	return { default: defineComponent({
		name: 'HatagoesPane',
		props: mocks.paneProps,
		emits: ['navigate', 'register', 'unregister', 'appearance', 'exit', 'leave', 'openLauncherScreen', 'openAllApps', 'shellNavigate', 'notifications', 'settings'],
		setup(props, { emit }) {
			const rec: PaneRecord = { props, emit: (ev, ...args) => (emit as (e: string, ...a: unknown[]) => void)(ev, ...args), unmounted: false };
			mocks.panes.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => (mocks.home ? mocks.home(el) : el('div', { class: 'pane-stub' }));
		},
	}) };
});
// 本物のホームの並び（サーバーの homeV4）は読まない・書かない
vi.mock('@/utility/hatagoes-preferences.js', () => ({
	useHatagoesPreferences: () => {
		mocks.homePrefs++;
		throw new Error('the real home layout must not be used');
	},
}));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: {} } }));
// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（glass/dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));

/** 本物のスマホの 1 列（HataskNewHome.vue の HTN_COMPACT_MOBILE） */
const MOBILE: HataskCompactCard[] = ['carousel', 'quick', 'login', 'quake', 'weekly', 'meal', 'rsvp', 'next', 'stats', 'plan', 'focus', 'widgets', 'todo', 'pair', 'support', 'feed', 'notices', 'tools'];
const SAVED = 'hataUiV:favorites-home';

const openRoute = vi.fn();
const state = reactive({ cards: ['todo', 'calendar', 'feeling', 'flowers'] as string[] | null, portrait: false, active: true });
const entries: Array<Partial<VRingEntry>> = [];
const exits: number[] = [];
let app: App | undefined;
let host: HTMLElement;

async function mount(o: Partial<typeof state> = {}) {
	Object.assign(state, o);
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openRoute, toast: vi.fn() });
	app = createApp({ render: () => h(VFavoritesPage, { ...state, onRingEntry: (p: Partial<VRingEntry>) => entries.push(p), onExit: () => exits.push(1) }) });
	app.provide(V_ACTIONS, actions);
	app.mount(host);
	await flush();
}

const flush = async () => { for (let i = 0; i < 4; i++) await nextTick(); };
const root = () => host.firstElementChild as HTMLElement;
const pane = () => mocks.panes.filter(p => !p.unmounted).at(-1)!;
const layout = () => pane().props.homeLayout as HataskHomeLayout;
const btn = (cls: string) => host.querySelector<HTMLButtonElement>(`.fav-head .${cls}`)!;
/** ページの一番下の「編集」（ペンの絵と字のカプセル） */
const editBtn = () => host.querySelector<HTMLButtonElement>('.fav-foot .fav-edit');
const editor = () => host.querySelector<HTMLElement>('.fav-editor')!;
const dialog = () => host.querySelector<HTMLElement>('.fav-ed');
const slotIds = () => [...host.querySelectorAll<HTMLElement>('.fav-ed-rows > [data-fav]')].map(s => s.dataset.fav);
const thumbIds = () => [...host.querySelectorAll<HTMLElement>('.fav-ed-tray > .fav-thumb')].map(t => t.dataset.fav);
const slotBtn = (id: string, sel: string) => host.querySelector<HTMLButtonElement>(`.fav-ed-rows > [data-fav="${id}"] ${sel}`)!;
const thumb = (id: string) => host.querySelector<HTMLElement>(`.fav-ed-tray > [data-fav="${id}"]`)!;
const full = () => host.querySelector<HTMLElement>('.fav-ed-full')!;

async function open() {
	must(editBtn()).click();
	await flush();
}

async function press(el: HTMLElement) {
	el.click();
	await flush();
}

beforeEach(() => {
	mocks.panes.length = 0;
	mocks.home = null;
	mocks.homePrefs = 0;
	mocks.api.mockClear();
	openRoute.mockClear();
	entries.length = 0;
	exits.length = 0;
	state.cards = ['todo', 'calendar', 'feeling', 'flowers'];
	state.portrait = false;
	state.active = true;
	window.localStorage.removeItem(SAVED);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	window.localStorage.removeItem(SAVED);
});

describe('VFavoritesPage：柱', () => {
	test('選んだ 4 枚までのカードだけを 1 列に並べた homeLayout を、本物のホームのペイン（スマホの並び・夜の見た目）に渡す', async () => {
		await mount();
		const p = pane().props;
		expect(p.app).toBe('hatask');
		expect(p.path).toBe('/hatask');
		expect(p.wide).toBe(false);
		expect(p.newLook).toBe('night');
		expect(p.active).toBe(true);
		// 本物のスマホの 1 列は、選んだカードだけを選んだ順に出す（Next Task・This Week・Hataskey App も選ばなければ出ない）
		expect(hataskCompactCards(MOBILE, layout())).toEqual(['todo', 'next', 'weekly', 'pair']);
		// おはなだけを選んだので、組の Hatady は隠す。ウィジェットは選んでいない
		expect(layout().hidden).toContain('reading');
		expect(layout().widgets).toEqual([]);
		// 暗いガラスの外枠（倍率は zoom）の中に描く
		const frame = host.querySelector<HTMLElement>('.fav-cards > .fav-scale')!;
		expect(frame.classList.contains(glassSkinClass)).toBe(true);
		expect(frame.style.zoom).toBe('1.1');
		expect(frame.querySelector('.pane-stub')).not.toBeNull();
		// 本物のホームの並び（homeV4）は読まない
		expect(mocks.homePrefs).toBe(0);
	});

	test('輪の項目の cards が null なら、既定の 4 枚（logic/favorites.js の FAVORITE_DEFAULT）', async () => {
		await mount({ cards: null });
		expect(hataskCompactCards(MOBILE, layout())).toEqual(['next', 'todo', 'weekly', 'pair']);
	});

	test('輪の項目の cards が変わったら並びを組み直す（ペインは作り直さない）', async () => {
		await mount();
		state.cards = ['stats', 'frequent'];
		await flush();
		expect(hataskCompactCards(MOBILE, layout())).toEqual(['stats', 'tools']);
		expect(mocks.panes).toHaveLength(1);
	});

	test('saveHomeLayout は UI V の値（vStorage）にだけ保存し、本物のホームの並びを変えない', async () => {
		await mount({ cards: ['widgets', 'todo'] });
		expect(layout().widgets).toEqual(defaultHataskHomeLayout().widgets);
		const next = { ...layout(), widgetData: { memo: { text: 'やること' } } };
		await (pane().props.saveHomeLayout as (l: HataskHomeLayout) => Promise<void>)(next);
		await flush();
		const saved = JSON.parse(window.localStorage.getItem(SAVED)!);
		expect(saved.widgetData).toEqual({ memo: { text: 'やること' } });
		// 選んだカードの並び・only は保存しない
		expect(saved).not.toHaveProperty('only');
		expect(saved.hidden).toEqual([]);
		// 中のホームには新しいウィジェットの設定が戻る
		expect(layout().widgetData).toEqual({ memo: { text: 'やること' } });
		// サーバー（本物のホームの並び）へは何も送らない。輪の項目も変えない
		expect(mocks.api).not.toHaveBeenCalled();
		expect(mocks.homePrefs).toBe(0);
		expect(entries).toEqual([]);
	});

	test('UI V の値に保存があれば、それを土台にする', async () => {
		window.localStorage.setItem(SAVED, JSON.stringify({ ...defaultHataskHomeLayout(), widgets: ['rss'], widgetData: { rss: { url: 'x' } } }));
		await mount({ cards: ['widgets'] });
		expect(layout().widgets).toEqual(['rss']);
		expect(layout().widgetData).toEqual({ rss: { url: 'x' } });
	});

	test('見出し：星の絵と Favorite。「表示を選ぶ」のボタンはなく、× と ✓ は選んでいる間だけ', async () => {
		await mount();
		const head = host.querySelector<HTMLElement>('.fav-head')!;
		expect(head.querySelector(':scope > i.ti.ti-star')!.getAttribute('aria-hidden')).toBe('true');
		expect(head.querySelector('.fav-title')!.textContent).toBe('Favorite');
		// 編集の入口は下の「編集」だけ（利用者の決め）
		expect(head.querySelector('.fav-adjust')).toBeNull();
		expect(head.querySelector('i.ti-adjustments-horizontal')).toBeNull();
		expect(btn('fav-cancel').getAttribute('aria-label')).toBe('やめる');
		expect(btn('fav-cancel').querySelector('i.ti.ti-x')).not.toBeNull();
		expect(btn('fav-ok').getAttribute('aria-label')).toBe('決める');
		expect(btn('fav-ok').querySelector('i.ti.ti-check')).not.toBeNull();
		for (const b of [btn('fav-cancel'), btn('fav-ok')]) expect([...b.classList]).toEqual(expect.arrayContaining(['glass-btn', 'icon-btn']));
		// 選んでいる間だけ × と ✓（CSS の .fav.editing）
		expect(root().classList.contains('editing')).toBe(false);
		await open();
		expect(root().classList.contains('editing')).toBe(true);
	});

	test('ページの一番下に、ペンの絵と「編集」の字のガラスのボタンがある。押すと選ぶ画面が開く', async () => {
		await mount();
		const foot = must(host.querySelector<HTMLElement>('.fav-foot'));
		const edit = must(editBtn());
		expect(edit).not.toBeNull();
		// カードの並び（柱）より後ろ＝ページの一番下
		const kids = [...root().children];
		expect(kids.indexOf(foot)).toBeGreaterThan(kids.indexOf(must(host.querySelector('.fav-scroll'))));
		expect(must(edit.textContent).trim()).toBe('編集');
		expect(must(edit.querySelector('i.ti.ti-pencil')).getAttribute('aria-hidden')).toBe('true');
		expect([...edit.classList]).toEqual(expect.arrayContaining(['glass-btn']));
		expect(edit.getAttribute('aria-haspopup')).toBe('dialog');
		expect(edit.getAttribute('aria-expanded')).toBe('false');
		expect(dialog()).toBeNull();
		await press(edit);
		expect(dialog()).not.toBeNull();
		expect(editor().hidden).toBe(false);
		expect(edit.getAttribute('aria-expanded')).toBe('true');
	});

	test('選んでいる間は下の「編集」を隠し（hidden）、閉じると戻る', async () => {
		await mount();
		expect(must(host.querySelector<HTMLElement>('.fav-foot')).hidden).toBe(false);
		await open();
		expect(must(host.querySelector<HTMLElement>('.fav-foot')).hidden).toBe(true);
		await press(btn('fav-cancel'));
		expect(must(host.querySelector<HTMLElement>('.fav-foot')).hidden).toBe(false);
	});

	test('大きさは写しの倍率（--fz：横長 1.1・縦長 2）', async () => {
		await mount();
		expect(root().dataset.page).toBe('favorites');
		expect(root().style.getPropertyValue('--fz')).toBe('1.1');
		state.portrait = true;
		await flush();
		expect(root().style.getPropertyValue('--fz')).toBe('2');
		expect(host.querySelector<HTMLElement>('.fav-cards > .fav-scale')!.style.zoom).toBe('2');
	});

	test('板の外へ出る道は、アプリの板と同じ受け方（VActions.openRoute）。exit は親へ', async () => {
		await mount();
		pane().emit('navigate', '/hatady');
		expect(openRoute).toHaveBeenCalledWith(PAGE_PATHS.hatady);
		pane().emit('shellNavigate', '/hatask?tab=mood');
		expect(openRoute).toHaveBeenLastCalledWith(PAGE_PATHS.mood);
		pane().emit('exit');
		expect(exits).toHaveLength(1);
	});
});

describe('VFavoritesPage：選ぶ画面', () => {
	test('表示を選ぶで開き、選んだカードを点線の枠に、残りを見本に並べる。最初の動かせるボタンへフォーカス', async () => {
		await mount();
		expect(editor().hidden).toBe(true);
		await open();
		expect(editor().hidden).toBe(false);
		expect(dialog()!.getAttribute('role')).toBe('dialog');
		expect(dialog()!.getAttribute('aria-label')).toBe('表示を選ぶ');
		expect(dialog()!.hasAttribute('data-swipe-ignore')).toBe(true);
		const caps = [...host.querySelectorAll('.fav-ed-cap')].map(p => p.firstChild!.textContent);
		expect(caps).toEqual(['お気に入りに出すカード', 'ほかのカード']);
		expect(slotIds()).toEqual(['todo', 'calendar', 'feeling', 'flowers']);
		expect(thumbIds()).toEqual(['quick', 'login', 'meal', 'stats', 'plan', 'focus', 'widgets', 'reading', 'feed', 'notices', 'frequent']);
		// 枠：本物の並べ替えと同じ点線の枠に、帯（つまみ・名前・上下・外す）
		const slot = host.querySelector<HTMLElement>('.fav-ed-rows > [data-fav="todo"]')!;
		expect(slot.dataset.editing).toBe('true');
		expect(slot.dataset.homeSlot).toBe('todo');
		const bar = slot.querySelector<HTMLElement>('.home-slot-head > .card-bar[data-home-card-bar]')!;
		expect(bar.querySelector(':scope > i.ti.ti-grip-vertical')).not.toBeNull();
		expect(bar.querySelector('.card-bar-label')!.textContent).toBe(favoriteName('todo'));
		const up = slotBtn('todo', '[data-move="up"]');
		expect(up.getAttribute('aria-label')).toBe(`${favoriteName('todo')}を上へ`);
		expect(up.title).toBe('上へ');
		expect(up.disabled).toBe(true);
		expect(slotBtn('todo', '[data-move="down"]').getAttribute('aria-label')).toBe(`${favoriteName('todo')}を下へ`);
		expect(slotBtn('todo', '[data-remove]').getAttribute('aria-label')).toBe(`${favoriteName('todo')}をお気に入りから外す`);
		expect(slotBtn('todo', '[data-remove]').querySelector('i.ti.ti-minus')).not.toBeNull();
		expect(slotBtn('flowers', '[data-move="down"]').disabled).toBe(true);
		// 見本の帯：名前と＋（入れる）
		const add = thumb('stats').querySelector<HTMLButtonElement>('[data-add]')!;
		expect(add.getAttribute('aria-label')).toBe(`${favoriteName('stats')}をお気に入りに入れる`);
		expect(add.title).toBe('入れる');
		// いちばん上の行は「上へ」が押せないので「下へ」
		expect(window.document.activeElement).toBe(slotBtn('todo', '[data-move="down"]'));
	});

	test('見本は名前と絵（本物のカードはここでは描かない）。見本の箱 .fav-peek・.fav-thumb-mini は inert', async () => {
		await mount();
		await open();
		const peek = host.querySelector<HTMLElement>('.fav-ed-rows > [data-fav="calendar"] .home-slot-body[data-slot-body] > .fav-peek')!;
		expect(peek.inert).toBe(true);
		expect(peek.querySelector('i.ti.ti-calendar')).not.toBeNull();
		expect(peek.textContent).toContain(favoriteName('calendar'));
		const body = thumb('quick').querySelector<HTMLElement>('.fav-thumb-body')!;
		expect(body.inert).toBe(true);
		expect(body.querySelector('.fav-thumb-mini i.ti.ti-apps')).not.toBeNull();
		// 本物のホームのペインは柱の 1 つだけ
		expect(mocks.panes).toHaveLength(1);
	});

	test('上へ・下へ・外す・入れるで並びを変え、✓ で輪の項目の cards に書いて閉じる（フォーカスは表示を選ぶへ）', async () => {
		await mount();
		await open();
		await press(slotBtn('todo', '[data-move="down"]'));
		expect(slotIds()).toEqual(['calendar', 'todo', 'feeling', 'flowers']);
		expect(window.document.activeElement).toBe(slotBtn('todo', '[data-move="down"]'));
		await press(slotBtn('flowers', '[data-move="up"]'));
		expect(slotIds()).toEqual(['calendar', 'todo', 'flowers', 'feeling']);
		await press(slotBtn('feeling', '[data-remove]'));
		expect(slotIds()).toEqual(['calendar', 'todo', 'flowers']);
		expect(window.document.activeElement).toBe(slotBtn('calendar', '[data-remove]'));
		expect(thumbIds()).toContain('feeling');
		await press(thumb('stats').querySelector<HTMLButtonElement>('[data-add]')!);
		expect(slotIds()).toEqual(['calendar', 'todo', 'flowers', 'stats']);
		expect(window.document.activeElement).toBe(slotBtn('stats', '[data-remove]'));
		// まだ保存しない（覚えている並びの写しだけを変える）
		expect(entries).toEqual([]);
		expect(hataskCompactCards(MOBILE, layout())).toEqual(['todo', 'next', 'weekly', 'pair']);
		await press(btn('fav-ok'));
		expect(entries).toEqual([{ cards: ['calendar', 'todo', 'flowers', 'stats'] }]);
		expect(editor().hidden).toBe(true);
		expect(dialog()).toBeNull();
		expect(window.document.activeElement).toBe(editBtn());
	});

	test('見本の箱を押しても入る', async () => {
		await mount({ cards: ['todo'] });
		await open();
		await press(thumb('meal'));
		expect(slotIds()).toEqual(['todo', 'meal']);
	});

	test('× と Esc では捨てる（輪の項目は変えない）。Esc はこのページの中で押したときだけ', async () => {
		await mount();
		await open();
		await press(slotBtn('todo', '[data-remove]'));
		await press(btn('fav-cancel'));
		expect(entries).toEqual([]);
		expect(editor().hidden).toBe(true);
		expect(window.document.activeElement).toBe(editBtn());
		// 開き直すと、覚えている並びのまま
		await open();
		expect(slotIds()).toEqual(['todo', 'calendar', 'feeling', 'flowers']);
		// ページの外（ほかの板）の Esc は奪わない
		window.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(editor().hidden).toBe(false);
		await press(slotBtn('todo', '[data-remove]'));
		const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		slotBtn('calendar', '[data-remove]').dispatchEvent(esc);
		await flush();
		expect(esc.defaultPrevented).toBe(true);
		expect(editor().hidden).toBe(true);
		expect(entries).toEqual([]);
		expect(window.document.activeElement).toBe(editBtn());
	});

	test('5 枚目は入らない（「4 枚まで」の知らせ・aria-disabled）', async () => {
		await mount();
		await open();
		expect(full().hidden).toBe(false);
		expect(full().getAttribute('role')).toBe('status');
		expect(full().textContent).toBe('4 枚まで');
		for (const id of thumbIds()) {
			expect(thumb(id!).getAttribute('aria-disabled')).toBe('true');
			expect(thumb(id!).querySelector<HTMLButtonElement>('[data-add]')!.disabled).toBe(true);
		}
		await press(thumb('stats'));
		expect(slotIds()).toHaveLength(4);
		// 1 枚外すと、また入れられる
		await press(slotBtn('todo', '[data-remove]'));
		expect(full().hidden).toBe(true);
		expect(thumb('stats').getAttribute('aria-disabled')).toBe('false');
	});

	test('全部外すと、空の案内を出し、✓ は押せない', async () => {
		await mount({ cards: ['todo'] });
		await open();
		expect(btn('fav-ok').disabled).toBe(false);
		await press(slotBtn('todo', '[data-remove]'));
		expect(slotIds()).toEqual([]);
		expect(host.querySelector('.fav-ed-rows > .fav-ed-empty')!.textContent).toBe('下のカードを押すと、ここに並びます');
		expect(btn('fav-ok').disabled).toBe(true);
		// フォーカスは、外すボタンがなければ最初の入れるボタンへ
		expect(window.document.activeElement).toBe(thumb('quick').querySelector('[data-add]'));
	});

	test('帯をつかんで動かす', async () => {
		await mount();
		await open();
		const bar = host.querySelector<HTMLElement>('.fav-ed-rows > [data-fav="todo"] .card-bar')!;
		bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientY: 0 }));
		expect(host.querySelector<HTMLElement>('.fav-ed-rows > [data-fav="todo"]')!.hasAttribute('data-dragging')).toBe(true);
		bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 50 }));
		bar.dispatchEvent(new PointerEvent('pointerup', {}));
		await flush();
		expect(slotIds()).toEqual(['calendar', 'feeling', 'flowers', 'todo']);
		expect(window.document.activeElement).toBe(slotBtn('todo', '[data-move="up"]'));
		expect(entries).toEqual([]);
	});

	test('縦横が変わったら、覚えずに閉じる', async () => {
		await mount();
		await open();
		await press(slotBtn('todo', '[data-remove]'));
		state.portrait = true;
		await flush();
		expect(editor().hidden).toBe(true);
		expect(entries).toEqual([]);
	});

	test('板を離れたら（active でなくなる）覚えずに閉じ、離れていく板の中へフォーカスは戻さない', async () => {
		await mount();
		await open();
		const outside = window.document.createElement('button');
		window.document.body.append(outside);
		outside.focus();
		state.active = false;
		await flush();
		expect(editor().hidden).toBe(true);
		expect(window.document.activeElement).toBe(outside);
		expect(entries).toEqual([]);
		outside.remove();
	});
});

describe('VFavoritesPage：柱を枠いっぱいに使う（モックの fit・FILL_CSS、logic/fav-fill.js）', () => {
	type Watch = { cb: () => void; targets: Array<[Node, unknown]>; disconnected: boolean };
	type Kid = 'head' | 'row' | 'body' | 'note' | 'art';
	const resizeWatches: Watch[] = [];
	const mutationWatches: Watch[] = [];
	const frames = new Map<number, FrameRequestCallback>();
	let nextFrame = 1;
	const GEO = ['offsetHeight', 'clientHeight', 'getBoundingClientRect'] as const;
	const saved = new Map<string, PropertyDescriptor | undefined>();

	/** 見張りの偽物（呼ばれた口と、見ている相手を記録する） */
	const fakeObserver = (list: Watch[]) => class {
		w: Watch;
		constructor(cb: () => void) {
			this.w = { cb, targets: [], disconnected: false };
			list.push(this.w);
		}

		observe(target: Node, opts?: unknown) { this.w.targets.push([target, opts]); }
		unobserve() { /* 使わない */ }
		disconnect() { this.w.disconnected = true; }
		takeRecords() { return []; }
	};
	/** 次のコマで呼ぶ処理を、全部呼ぶ（そのあと描き直しも待つ） */
	const runFrames = async () => {
		const queued = [...frames.values()];
		frames.clear();
		for (const cb of queued) cb(0);
		await flush();
	};
	const kidNode = (make: typeof h, kid: Kid, i: number) =>
		kid === 'head' ? make('div', { class: 'head' }, [make('h2', 'Title')])
		: kid === 'row' ? make('div', { class: 'row', 'data-h': 30 })
		: kid === 'art' ? make('img', { 'data-kyu-art': '' })
		: make('div', { class: `${kid}-${i}`, 'data-h': 40 });

	/**
	 * 本物のホームの形（ペインの中の Hatask の送る入れ物 → スマホの根 → [data-shell-mobile] → 列 → カード）。
	 * 高さは data-h（offsetHeight）・data-ch（clientHeight）、画面の上の位置は data-top（getBoundingClientRect）
	 */
	function fakeHome(listH: number, cards: Array<{ h: number; kids: Kid[] }>, o: { scrollerH?: number; listTop?: number } = {}) {
		mocks.home = make => make('div', { class: 'pane-stub', style: 'overflow-y: auto', 'data-ch': o.scrollerH ?? 1000 }, [
			make('div', { class: 'hg-new-home', 'data-layout': 'mobile' }, [
				make('div', { 'data-shell-mobile': '' }, [
					make('div', { class: 'col', 'data-h': listH, 'data-top': o.listTop ?? 0 }, cards.map((card, n) =>
						make('div', { 'data-kyu-card': 'after', class: `card card-${n}`, 'data-h': card.h }, card.kids.map((kid, i) => kidNode(make, kid, i))))),
				]),
			]),
		]);
	}

	const list = () => host.querySelector<HTMLElement>('[data-shell-mobile] > .col')!;
	const items = () => [...list().children] as HTMLElement[];
	const scroller = () => host.querySelector<HTMLElement>('.fav-scroll')!;
	const watchOf = (all: Watch[], el: Element) => all.find(w => w.targets.some(([t]) => t === el));

	beforeEach(() => {
		resizeWatches.length = 0;
		mutationWatches.length = 0;
		frames.clear();
		vi.stubGlobal('ResizeObserver', fakeObserver(resizeWatches));
		vi.stubGlobal('MutationObserver', fakeObserver(mutationWatches));
		vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
			const id = nextFrame++;
			frames.set(id, cb);
			return id;
		});
		vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
		for (const name of GEO) saved.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
		const attr = (name: string) => ({ configurable: true, get(this: HTMLElement) { return Number(this.getAttribute(name) ?? 0); } });
		Object.defineProperty(HTMLElement.prototype, 'offsetHeight', attr('data-h'));
		Object.defineProperty(HTMLElement.prototype, 'clientHeight', attr('data-ch'));
		Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', { configurable: true, value(this: HTMLElement) {
			const top = Number(this.getAttribute('data-top') ?? 0);
			return { top, bottom: top, height: 0, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
		} });
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		for (const name of GEO) {
			const d = saved.get(name);
			if (d) Object.defineProperty(HTMLElement.prototype, name, d);
			else Reflect.deleteProperty(HTMLElement.prototype, name);
		}
		Reflect.deleteProperty(window.document, 'fonts');
	});

	test('カードが枠の下まで届かないときは、fillPlan のとおりに伸ばす印を付ける（カードの高さの割合・行は 1.75 倍まで・下に 16px）', async () => {
		fakeHome(400, [
			{ h: 200, kids: ['head', 'row', 'row', 'row'] },
			{ h: 180, kids: ['art', 'head', 'body', 'note'] },
		]);
		await mount();
		await runFrames();
		const plan = fillPlan({ avail: 1000, natural: 400, pad: 16 });
		expect(plan).toEqual({ fill: true, minHeight: 984 });
		expect(list().hasAttribute('data-fav-list')).toBe(true);
		expect(list().hasAttribute('data-fill')).toBe(true);
		expect(list().style.minHeight).toBe('984px');
		expect(list().style.marginBottom).toBe('16px');
		// 伸ばす分はカードの高さの割合
		expect(items().map(i => i.hasAttribute('data-fav-item'))).toEqual([true, true]);
		expect(items().map(i => i.style.getPropertyValue('--fav-grow'))).toEqual(['200', '180']);
		// 同じ形の行が並ぶカード：見出しは上に残し、行を高くする（最後の行が下の空きを受け持つ）。行は元の高さの 1.75 倍まで
		const [todo, other] = items();
		expect([...todo.children].map(k => (k as HTMLElement).dataset.favPart ?? '')).toEqual(['', 'grow', 'grow', 'grow end']);
		expect((todo.children[1] as HTMLElement).style.getPropertyValue('--fav-max')).toBe(`${Math.round(30 * 1.75)}px`);
		// 見出しのあるカード：見出しを上に残し、残りを下の空きの真ん中に。飾りの絵（data-kyu-art）は数えない
		expect([...other.children].map(k => (k as HTMLElement).dataset.favPart ?? '')).toEqual(['', 'end', '', 'end']);
		// 送るものがないので、柱の上下の薄れを消す
		expect(scroller().hasAttribute('data-fill')).toBe(true);
	});

	test('カードが枠の下まで届くときは伸ばさない', async () => {
		fakeHome(990, [{ h: 990, kids: ['head', 'row', 'row'] }]);
		await mount();
		await runFrames();
		expect(fillPlan({ avail: 1000, natural: 990, pad: 16 })).toEqual({ fill: false });
		expect(list().hasAttribute('data-fill')).toBe(false);
		expect(list().style.minHeight).toBe('');
		expect(list().style.marginBottom).toBe('');
		expect(scroller().hasAttribute('data-fill')).toBe(false);
	});

	test('列の上にあるものの分は、使える高さから引く', async () => {
		fakeHome(400, [{ h: 400, kids: ['head', 'row', 'row'] }], { listTop: 20 });
		await mount();
		await runFrames();
		expect(fillPlan({ avail: 980, natural: 400, pad: 16 })).toEqual({ fill: true, minHeight: 964 });
		expect(list().style.minHeight).toBe('964px');
	});

	test('柱の大きさが変わったら（ResizeObserver）測り直す', async () => {
		fakeHome(400, [{ h: 400, kids: ['head', 'row', 'row'] }]);
		await mount();
		await runFrames();
		expect(list().hasAttribute('data-fill')).toBe(true);
		expect(scroller().hasAttribute('data-fill')).toBe(true);
		const watch = watchOf(resizeWatches, scroller());
		expect(watch).toBeDefined();
		// 柱が低くなって、カードが下まで届いた
		host.querySelector('.pane-stub')!.setAttribute('data-ch', '410');
		watch!.cb();
		expect(frames.size).toBe(1);
		await runFrames();
		expect(list().hasAttribute('data-fill')).toBe(false);
		expect(scroller().hasAttribute('data-fill')).toBe(false);
	});

	test('ペインの中のカードが変わったら（MutationObserver・カードの入れ物の下を全部）測り直す。1 コマに 1 回だけ', async () => {
		fakeHome(990, [{ h: 600, kids: ['head', 'row', 'row'] }, { h: 378, kids: ['head', 'body'] }]);
		await mount();
		await runFrames();
		expect(list().hasAttribute('data-fill')).toBe(false);
		const cards = host.querySelector('.fav-cards')!;
		const watch = watchOf(mutationWatches, cards);
		expect(watch?.targets).toEqual([[cards, { childList: true, subtree: true }]]);
		// 後から読み込まれたカードが減って、短くなった
		items()[0].remove();
		list().setAttribute('data-h', '378');
		watch!.cb();
		watch!.cb();
		expect(frames.size).toBe(1);
		await runFrames();
		expect(list().hasAttribute('data-fill')).toBe(true);
		expect(list().style.minHeight).toBe('984px');
		expect(items().map(i => i.style.getPropertyValue('--fav-grow'))).toEqual(['378']);
	});

	test('字の形が届いたら測り直す', async () => {
		const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
		Object.defineProperty(window.document, 'fonts', { configurable: true, value: fonts });
		fakeHome(400, [{ h: 400, kids: ['head', 'row', 'row'] }]);
		await mount();
		await runFrames();
		list().setAttribute('data-h', '995');
		fonts.dispatchEvent(new Event('loadingdone'));
		expect(frames.size).toBe(1);
		await runFrames();
		expect(list().hasAttribute('data-fill')).toBe(false);
	});

	test('外すときに、見張りを外し、待っている測り直しも捨てる', async () => {
		const fonts = Object.assign(new EventTarget(), { ready: new Promise<void>(() => {}) });
		Object.defineProperty(window.document, 'fonts', { configurable: true, value: fonts });
		fakeHome(400, [{ h: 400, kids: ['head', 'row', 'row'] }]);
		await mount();
		const rw = watchOf(resizeWatches, scroller())!;
		const mw = watchOf(mutationWatches, host.querySelector('.fav-cards')!)!;
		expect(frames.size).toBe(1);
		app!.unmount();
		app = undefined;
		expect(rw.disconnected).toBe(true);
		expect(mw.disconnected).toBe(true);
		expect(frames.size).toBe(0);
		fonts.dispatchEvent(new Event('loadingdone'));
		expect(frames.size).toBe(0);
	});
});

describe('VFavoritesPage：CSS（モック favorites-page.js・index.html 506〜531 行）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VFavoritesPage.vue'), 'utf8');

	/** この部品の CSS（module の規則を、素の class 名のまま。:global は外す）を文書に足す。部品は module と素の名前の両方の class を持つので当たる */
	function injectStyle() {
		const scss = /<style lang="scss" module>([\s\S]*?)<\/style>/.exec(src)![1];
		const css = sass.compileString(scss, { url: pathToFileURL(resolve(process.cwd(), 'src/ui/virtual/chrome/VFavoritesPage.scss')) }).css;
		const style = window.document.createElement('style');
		style.textContent = css.replace(/:global\(([^)]*)\)/g, '$1');
		window.document.head.append(style);
		return style;
	}

	test('選ぶ画面には、柱のカードと同じ左右 16px の余白がある（描いた要素の計算した値）', async () => {
		const style = injectStyle();
		try {
			await mount();
			await open();
			const cs = window.getComputedStyle(dialog()!);
			expect([cs.paddingLeft, cs.paddingRight]).toEqual(['16px', '16px']);
			expect([cs.paddingTop, cs.paddingBottom]).toEqual(['2px', '22px']);
		} finally {
			style.remove();
		}
	});

	test('柱を伸ばす規則（FILL_CSS）・伸ばしている間は薄れを消す・本物のホームの根の上下の余白を外す', () => {
		expect(src).toMatch(/\.fav-cards :global\(\[data-fav-list\]\[data-fill\] > \[data-fav-item\]\) \{ flex-grow: var\(--fav-grow, 1\); \}/);
		expect(src).toMatch(/\.fav-cards :global\(\[data-fav-list\]\[data-fill\] \[data-fav-part~="grow"\]\) \{ flex-grow: 1; max-height: var\(--fav-max, none\); \}/);
		expect(src).toMatch(/\.fav-cards :global\(\[data-fav-list\]\[data-fill\] \[data-fav-part~="start"\]\) \{ margin-top: auto; \}/);
		expect(src).toMatch(/\.fav-cards :global\(\[data-fav-list\]\[data-fill\] \[data-fav-part~="end"\]\) \{ margin-bottom: auto; \}/);
		expect(src).toMatch(/\.fav-scroll\[data-fill\] \{ -webkit-mask-image: none; mask-image: none; \}/);
		expect(src).toMatch(/\.fav-cards :global\(\.hg-new-home\[data-layout='mobile'\]\) \{ padding-top: 0; padding-bottom: 0; \}/);
	});

	test('見出し・ボタン・送る入れ物・選ぶ画面の値と時間', () => {
		expect(src).toMatch(/\.fav-head \{ flex: none; display: flex; align-items: center; gap: calc\(9px \* var\(--fz, 1\.1\)\);/);
		expect(src).toMatch(/\.fav-head \.fav-ok \{ color: #2a1a0e; background: linear-gradient\(#ffd9a8, #ffb878\);/);
		expect(src).toMatch(/\.fav:not\(\.editing\) :is\(\.fav-cancel, \.fav-ok\) \{ display: none; \}/);
		expect(src).toMatch(/\.fav-editor \{[^}]*animation: fav-in \.22s ease;/);
		expect(src).toMatch(/\.fav-ed-rows > \.home-slot \{ background: color-mix\(in srgb, var\(--hl-bg\) 35%, transparent\); transition: transform \.22s cubic-bezier\(\.2,\.75,\.2,1\), box-shadow \.22s, opacity \.2s; \}/);
		expect(src).toMatch(/\.fav-thumb-body \{ height: 92px;/);
		expect(src).toMatch(/\.fav-peek \{ max-height: 150px;/);
	});
});
