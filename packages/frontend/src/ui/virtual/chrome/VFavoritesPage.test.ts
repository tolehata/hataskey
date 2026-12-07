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
import VFavoritesPage from './VFavoritesPage.vue';
import type { App } from 'vue';
import type { VRingEntry } from '../world-types.js';
import { defaultHataskHomeLayout, hataskCompactCards } from '@/utility/hatask-home-layout.js';
import type { HataskCompactCard, HataskHomeLayout } from '@/utility/hatask-home-layout.js';

type PaneRecord = { props: Record<string, unknown>; emit: (ev: string, ...args: unknown[]) => void; unmounted: boolean };

const mocks = vi.hoisted(() => ({
	panes: [] as PaneRecord[],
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
			return () => el('div', { class: 'pane-stub' });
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
const editor = () => host.querySelector<HTMLElement>('.fav-editor')!;
const dialog = () => host.querySelector<HTMLElement>('.fav-ed');
const slotIds = () => [...host.querySelectorAll<HTMLElement>('.fav-ed-rows > [data-fav]')].map(s => s.dataset.fav);
const thumbIds = () => [...host.querySelectorAll<HTMLElement>('.fav-ed-tray > .fav-thumb')].map(t => t.dataset.fav);
const slotBtn = (id: string, sel: string) => host.querySelector<HTMLButtonElement>(`.fav-ed-rows > [data-fav="${id}"] ${sel}`)!;
const thumb = (id: string) => host.querySelector<HTMLElement>(`.fav-ed-tray > [data-fav="${id}"]`)!;
const full = () => host.querySelector<HTMLElement>('.fav-ed-full')!;

async function open() {
	btn('fav-adjust').click();
	await flush();
}

async function press(el: HTMLElement) {
	el.click();
	await flush();
}

beforeEach(() => {
	mocks.panes.length = 0;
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

	test('見出し：星の絵と Favorite、右に「表示を選ぶ」（aria-haspopup・aria-expanded）。× と ✓ は選んでいる間だけ', async () => {
		await mount();
		const head = host.querySelector<HTMLElement>('.fav-head')!;
		expect(head.querySelector(':scope > i.ti.ti-star')!.getAttribute('aria-hidden')).toBe('true');
		expect(head.querySelector('.fav-title')!.textContent).toBe('Favorite');
		const adjust = btn('fav-adjust');
		expect(adjust.getAttribute('aria-label')).toBe('表示を選ぶ');
		expect(adjust.title).toBe('表示を選ぶ');
		expect(adjust.getAttribute('aria-haspopup')).toBe('dialog');
		expect(adjust.getAttribute('aria-expanded')).toBe('false');
		expect(adjust.querySelector('i.ti.ti-adjustments-horizontal')).not.toBeNull();
		expect(btn('fav-cancel').getAttribute('aria-label')).toBe('やめる');
		expect(btn('fav-cancel').querySelector('i.ti.ti-x')).not.toBeNull();
		expect(btn('fav-ok').getAttribute('aria-label')).toBe('決める');
		expect(btn('fav-ok').querySelector('i.ti.ti-check')).not.toBeNull();
		for (const b of [adjust, btn('fav-cancel'), btn('fav-ok')]) expect([...b.classList]).toEqual(expect.arrayContaining(['glass-btn', 'icon-btn']));
		// 選んでいる間だけ × と ✓（CSS の .fav.editing）
		expect(root().classList.contains('editing')).toBe(false);
		await open();
		expect(root().classList.contains('editing')).toBe(true);
		expect(adjust.getAttribute('aria-expanded')).toBe('true');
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
		expect(window.document.activeElement).toBe(btn('fav-adjust'));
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
		expect(window.document.activeElement).toBe(btn('fav-adjust'));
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
		expect(window.document.activeElement).toBe(btn('fav-adjust'));
	});

	test('表示を選ぶをもう一度押しても捨てて閉じる', async () => {
		await mount();
		await open();
		await press(slotBtn('todo', '[data-remove]'));
		await press(btn('fav-adjust'));
		expect(editor().hidden).toBe(true);
		expect(entries).toEqual([]);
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

	test('見出し・ボタン・送る入れ物・選ぶ画面の値と時間', () => {
		expect(src).toMatch(/\.fav-head \{ flex: none; display: flex; align-items: center; gap: calc\(9px \* var\(--fz, 1\.1\)\);/);
		expect(src).toMatch(/\.fav-head \.fav-ok \{ color: #2a1a0e; background: linear-gradient\(#ffd9a8, #ffb878\);/);
		expect(src).toMatch(/\.fav:not\(\.editing\) :is\(\.fav-cancel, \.fav-ok\), \.fav\.editing \.fav-adjust \{ display: none; \}/);
		expect(src).toMatch(/\.fav-editor \{[^}]*animation: fav-in \.22s ease;/);
		expect(src).toMatch(/\.fav-ed-rows > \.home-slot \{ background: color-mix\(in srgb, var\(--hl-bg\) 35%, transparent\); transition: transform \.22s cubic-bezier\(\.2,\.75,\.2,1\), box-shadow \.22s, opacity \.2s; \}/);
		expect(src).toMatch(/\.fav-thumb-body \{ height: 92px;/);
		expect(src).toMatch(/\.fav-peek \{ max-height: 150px;/);
	});
});
