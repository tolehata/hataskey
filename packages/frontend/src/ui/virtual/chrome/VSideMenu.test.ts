/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_LEFT_ISLAND, V_WORLD, createVActions, createVLeftIsland, registerActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import { personLook } from '../person-look.js';
import VChrome from './VChrome.vue';
import VLeftIsland from './VLeftIsland.vue';
import VSideMenu from './VSideMenu.vue';
import type { App } from 'vue';
import type { VLeftIsland as VLeftIslandHub } from '../inject.js';
import type { SideMenuButton, SideMenuProfile } from '../data/side-menu.js';
import type { VEmitter, VFrame, VPerson, VWorldEvents } from '../world-types.js';
import { store } from '@/store.js';

/** 無ければ投げる（テストの中で、要素などが無いことを `!` で黙らせない） */
function must<T>(v: T | null | undefined): T {
	if (v == null) throw new Error('見つからない');
	return v;
}

const mocks = vi.hoisted(() => ({
	read: vi.fn(),
	popupMenu: vi.fn(),
	popupAsyncWithDialog: vi.fn(async (..._args: unknown[]) => ({ dispose: () => {} })),
	getAccountMenu: vi.fn(async () => [{ type: 'label', text: 'me' }]),
	openInstanceMenu: vi.fn(),
	storeSet: vi.fn(async () => {}),
	faces: [] as Array<{ id: string; size: number; image: unknown; canvas: HTMLCanvasElement }>,
	loadAvatar: vi.fn(),
	/** 本物の os.popups（積まれている小窓）。popupMenu・ランチパッドの偽物が積む */
	popups: { value: [] as Array<{ id: number }> },
	popupId: 0,
}));
// 並びは本物の保存の読み手（data/side-menu.ts。そちらの試しで確かめる）の代わりに、試しの並びを返す
vi.mock('../data/side-menu.js', () => ({
	SIDE_MENU_STORAGE_KEYS: ['hataSideStudioUiS', 'hataSideStudio'],
	readSideMenu: mocks.read,
	sideMenuWidgetRoute: (kind: string) => (kind === 'flowers' ? '/hatask' : null),
}));
vi.mock('@/os.js', async () => {
	const { ref: vueRef } = await import('vue');
	mocks.popups = vueRef<Array<{ id: number }>>([]) as unknown as typeof mocks.popups;
	return { popupMenu: mocks.popupMenu, popupAsyncWithDialog: mocks.popupAsyncWithDialog, popups: mocks.popups };
});
const staff = vi.hoisted(() => ({ me: null as { isAdmin: boolean; isModerator: boolean } | null }));
vi.mock('@/i.js', () => ({ get $i() { return staff.me; } }));
vi.mock('@/accounts.js', () => ({ getAccountMenu: mocks.getAccountMenu }));
vi.mock('@/ui/_common_/common.js', () => ({ openInstanceMenu: mocks.openInstanceMenu }));
vi.mock('@/instance.js', () => ({ instance: { name: 'Test server' } }));
vi.mock('@/components/MkLaunchPad.vue', () => ({ default: { name: 'MkLaunchPadStub', render: () => null } }));
vi.mock('@/store.js', async () => {
	const { ref: vueRef } = await import('vue');
	const realtimeMode = vueRef(true);
	return { store: { r: { realtimeMode }, s: { get realtimeMode() { return realtimeMode.value; } }, set: mocks.storeSet } };
});
// 顔は景色の drawAvatar で描く（描き手がないので、呼ばれた人と大きさだけを控える）
vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string; image?: unknown }, size: number, canvas: HTMLCanvasElement) => {
		mocks.faces.push({ id: person.id, size, image: person.image ?? null, canvas });
		return canvas;
	},
}));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: mocks.loadAvatar }));

// ── happy-dom は大きさを測らないので、ResizeObserver は手で呼ぶ偽物、getBoundingClientRect は class ごとの決まった値にする ──
class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}
type Box = { left: number; top: number; width: number; height: number };
const BOXES: Array<[string, Box]> = [
	['lc-row', { left: 12, top: 12, width: 250, height: 50 }],
	['lc-cap', { left: 11, top: 11, width: 0, height: 0 }],
	['top-right', { left: 800, top: 16, width: 208, height: 42 }],
];
const rectOf = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b }) as DOMRect;

const button = (menuId: string, icon: string, label: string, o: Partial<SideMenuButton> = {}): SideMenuButton => ({ type: 'button', id: `b-${menuId}`, menuId, icon, label, shape: 'rounded', size: 'normal', showLabel: true, ...o });
const PROFILE: SideMenuProfile = {
	columns: 1,
	nodes: [
		{ type: 'group', id: 'g1', name: '基本機能', showName: true, columns: 2, masonry: false, children: [
			button('timeline', 'ti ti-home', 'タイムライン'),
			button('notifications', 'ti ti-bell', '通知'),
			button('announcements', 'ti ti-speakerphone', 'お知らせ'),
		] },
		{ type: 'group', id: 'g2', name: '', showName: true, columns: 3, masonry: true, children: [
			button('drive', 'ti ti-cloud', 'ドライブ', { shape: 'circle', size: 'large' }),
			{ type: 'widget', id: 'w1', kind: 'flowers', label: 'お花', shape: 'pill', size: 'normal' },
		] },
		button('earthquake', 'ti ti-activity', '地震・津波情報', { showLabel: false }),
		button('help', 'ti ti-help-circle', 'ヘルプ'),
	],
};
const ME: VPerson = { id: 'me', name: 'わたし', handle: '@me', avatarUrl: 'https://example.test/me.webp', muted: false, ...personLook('me') };

const state = reactive({ me: ME as VPerson | null, unread: 0, announcementsUnread: false });
const items: Array<[string, MouseEvent]> = [];
const menuRef = ref<InstanceType<typeof VSideMenu> | null>(null);
const openRoute = vi.fn();
const openComposer = vi.fn();
let app: App | undefined;
let host: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };
let island: VLeftIslandHub;
let unlistenEsc: () => void;

function unmountAll() {
	app?.unmount();
	app = undefined;
	host.remove();
}

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	island = createVLeftIsland();
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openRoute, openComposer });
	app = createApp({
		render: () => h(VChrome, { onSide: () => menuRef.value?.toggle() }, {
			left: () => h(VLeftIsland),
			default: () => h(VSideMenu, { ref: menuRef, ...state, onItem: (it: SideMenuButton, ev: MouseEvent) => items.push([it.menuId, ev]) }),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, actions);
	app.provide(V_LEFT_ISLAND, island);
	app.mount(host);
}

const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
const cap = () => chrome().querySelector<HTMLElement>(':scope > .lc-cap')!;
const sideBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-side')!;
const menu = () => cap().querySelector<HTMLElement>('.li-body > #side-menu')!;
const scrim = () => chrome().querySelector<HTMLButtonElement>(':scope > button.sm-scrim')!;
const itemBtn = (menuId: string) => menu().querySelector<HTMLButtonElement>(`button.sm-item[data-menu-id="${menuId}"]`)!;
const fixed = () => [...menu().querySelectorAll<HTMLButtonElement>('.sm-nav > button.sm-item')];
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };
const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/** 積まれている小窓（本物の os.popups）を増やす・全部閉じる */
const addPopup = () => { mocks.popups.value = [...mocks.popups.value, { id: ++mocks.popupId }]; };
const clearPopups = () => { mocks.popups.value = []; };
/** 左メニューの板（島の胴）の四角。小窓の背景を押した所が板の上か外（幕の所）かを分ける */
const BOARD: Box = { left: 12, top: 70, width: 300, height: 500 };
/** 押す。既定の場所は板の上（小窓の外・板の中）。幕の所は pointerAtScrim */
const pointerDown = (target: Element, x = 100, y = 200) => target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
const pointerAtScrim = (target: Element) => pointerDown(target, 900, 700);

async function openMenu() {
	sideBtn().click();
	await nextTick();
	frames(16);
	// 板の四角（happy-dom は全部 0 を返すので、左メニューの板だけ決めた四角にする）
	Object.defineProperty(menu(), 'getBoundingClientRect', { configurable: true, value: () => rectOf(BOARD) });
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		const hit = BOXES.find(([cls]) => this.classList.contains(cls));
		return rectOf(hit ? hit[1] : { left: 0, top: 0, width: 0, height: 0 });
	});
	Object.assign(state, { me: ME, unread: 0, announcementsUnread: false });
	items.length = 0;
	mocks.read.mockReset().mockImplementation(() => PROFILE);
	mocks.popupMenu.mockReset();
	mocks.popupAsyncWithDialog.mockReset().mockImplementation(async (..._args: unknown[]) => ({ dispose: () => {} }));
	mocks.popups.value = [];
	mocks.popupId = 0;
	mocks.getAccountMenu.mockClear();
	mocks.openInstanceMenu.mockReset();
	mocks.storeSet.mockClear();
	mocks.faces.length = 0;
	mocks.loadAvatar.mockReset().mockResolvedValue(null);
	openRoute.mockReset();
	openComposer.mockReset();
	store.r.realtimeMode.value = true;
	unlistenEsc = listenEsc(window);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	unlistenEsc();
	escStack.close('side-menu');
	escStack.close('side-submenu');
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('左上の ≡ から開く左メニュー（side-menu.js）', () => {
	test('≡ は左メニューを指し、開いている間は ≡ そのものが × になる（morph・ti-x）', () => {
		mount();
		const b = sideBtn();
		expect(b.getAttribute('aria-controls')).toBe('side-menu');
		expect(b.getAttribute('aria-expanded')).toBe('false');
		expect(b.classList.contains('morph')).toBe(true);
		const x = b.querySelector(':scope > i.morph-x')!;
		expect(x.classList.contains('ti')).toBe(true);
		expect(x.classList.contains('ti-x')).toBe(true);
		expect(x.getAttribute('aria-hidden')).toBe('true');
		expect(b.dataset.closeLabel).toBe('サイドメニューを閉じる');
		// 置き場はモックの nav の根（li-panel は島が足す）
		expect(menu().tagName).toBe('NAV');
		expect(menu().classList.contains('sm')).toBe(true);
		expect(menu().getAttribute('aria-label')).toBe('サイドメニュー');
		// 後ろの幕は #v-chrome の直下（押せない・読み上げない）
		const s = scrim();
		expect(s.type).toBe('button');
		expect(s.tabIndex).toBe(-1);
		expect(s.getAttribute('aria-hidden')).toBe('true');
		expect(s.classList.contains('on')).toBe(false);
	});

	test('押すと左上の島の胴が左メニューになり、≡ が × になる（aria-expanded="true"・「サイドメニューを閉じる」）。幕が出る', async () => {
		mount();
		await openMenu();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		expect(sideBtn().getAttribute('aria-label')).toBe('サイドメニューを閉じる');
		expect(sideBtn().title).toBe('サイドメニューを閉じる');
		expect(island.kind).toBe('menu');
		expect(menu().inert).toBe(false);
		expect(cap().classList.contains('open')).toBe(true);
		expect(scrim().classList.contains('on')).toBe(true);
		expect(mocks.read).toHaveBeenCalledTimes(1);
	});

	test('並びは本物の drawerNav と同じ：サーバーの名前、HataSideStudio の並び、区切り、もっと！・設定・リアルタイム、下にノートとアカウント', async () => {
		mount();
		await openMenu();
		const kids = [...menu().children].map(e => ['sm-logo-row', 'sm-scroll', 'sm-bottom'].find(c => e.classList.contains(c)));
		expect(kids).toEqual(['sm-logo-row', 'sm-scroll', 'sm-bottom']);
		const logoRow = menu().querySelector(':scope > .sm-logo-row')!;
		const logo = logoRow.querySelector<HTMLButtonElement>(':scope > button.sm-logo')!;
		expect(logo.type).toBe('button');
		expect(logo.querySelector(':scope > span.sm-logo-wrap > span.sm-logo-sub')!.textContent).toBe('ここは');
		expect(logo.querySelector(':scope > span.sm-logo-wrap > span.sm-logo-text')!.textContent).toBe('Test server');
		// 頭はサーバーのボタンだけ（タイムラインの表示のボタンは、タイムラインのページの頭へ移した）
		expect([...logoRow.children]).toEqual([logo]);
		expect(menu().querySelector('.sm-logo-action, .ti-adjustments')).toBeNull();

		const scroll = menu().querySelector(':scope > .sm-scroll')!;
		expect([...scroll.children].map(e => ['sm-studio', 'sm-divider', 'sm-nav'].find(c => e.classList.contains(c)))).toEqual(['sm-studio', 'sm-divider', 'sm-nav']);
		const studio = scroll.querySelector<HTMLElement>(':scope > .sm-studio')!;
		expect(studio.style.getPropertyValue('--sm-columns')).toBe('1');
		expect([...studio.querySelectorAll('button.sm-item')].map(b => (b as HTMLElement).dataset.menuId)).toEqual(['timeline', 'notifications', 'announcements', 'drive', 'earthquake', 'help']);
		expect(fixed().map(b => b.querySelector('.sm-label')!.textContent)).toEqual(['もっと！', '設定', 'リアルタイム']);
		expect(fixed().map(b => b.querySelector('.sm-icon')!.className.split(' ').filter(c => c.startsWith('ti')).join(' '))).toEqual(['ti ti-dots', 'ti ti-settings', 'ti ti-bolt']);

		const bottom = menu().querySelector(':scope > .sm-bottom')!;
		const post = bottom.querySelector<HTMLButtonElement>(':scope > button.sm-post')!;
		expect(post.querySelector(':scope > i.ti.ti-pencil')!.getAttribute('aria-hidden')).toBe('true');
		expect(post.querySelector(':scope > span')!.textContent).toBe('ノート');
		const account = bottom.querySelector<HTMLButtonElement>(':scope > button.sm-account')!;
		expect(account.getAttribute('aria-label')).toBe('アカウント（@me）');
		expect(account.querySelector(':scope > canvas.sm-avatar')).not.toBeNull();
		expect(account.querySelector(':scope > span.sm-username')!.textContent).toBe('@me');
		// 顔は景色と同じ描き方（56px）
		expect(mocks.faces.filter(f => f.id === 'me').map(f => f.size)).toContain(56);
	});

	test('グループ・ボタン・ウィジェットの形（data-shape・data-size・列・石組み・名前を出さないボタンは読み上げとツールチップに）', async () => {
		mount();
		await openMenu();
		const groups = [...menu().querySelectorAll<HTMLElement>('.sm-studio > .sm-group')];
		expect(groups).toHaveLength(2);
		expect(groups[0].querySelector(':scope > .sm-group-title')!.textContent).toBe('基本機能');
		const grid = groups[0].querySelector<HTMLElement>(':scope > .sm-grid')!;
		expect(grid.dataset.columns).toBe('2');
		expect(grid.style.getPropertyValue('--sm-columns')).toBe('2');
		expect(grid.hasAttribute('data-masonry')).toBe(false);
		// 名前が空のグループは題を出さない
		expect(groups[1].querySelector('.sm-group-title')).toBeNull();
		expect(groups[1].querySelector<HTMLElement>(':scope > .sm-grid')!.dataset.masonry).toBe('on');

		const slot = grid.querySelector<HTMLElement>(':scope > .sm-slot')!;
		expect(slot.dataset.shape).toBe('rounded');
		const tl = slot.querySelector<HTMLButtonElement>(':scope > button.sm-item.sm-btn')!;
		expect(tl.type).toBe('button');
		expect(tl.dataset).toMatchObject({ shape: 'rounded', size: 'normal', menuId: 'timeline' });
		const icon = tl.querySelector(':scope > i.sm-icon')!;
		expect(icon.classList.contains('ti')).toBe(true);
		expect(icon.classList.contains('ti-home')).toBe(true);
		expect(icon.getAttribute('aria-hidden')).toBe('true');
		expect(tl.querySelector(':scope > span.sm-label')!.textContent).toBe('タイムライン');
		expect(tl.hasAttribute('aria-label')).toBe(false);

		// 丸の形（名前は隠れる）と、名前を出さないボタンは、名前を読み上げとツールチップに
		const drive = itemBtn('drive');
		expect(drive.dataset).toMatchObject({ shape: 'circle', size: 'large' });
		expect(drive.getAttribute('aria-label')).toBe('ドライブ');
		expect(drive.title).toBe('ドライブ');
		const eq = itemBtn('earthquake');
		expect(eq.querySelector('.sm-label')).toBeNull();
		expect(eq.getAttribute('aria-label')).toBe('地震・津波情報');
		expect(menu().querySelector<HTMLElement>('.sm-studio > .sm-slot')!.dataset.shape).toBe('rounded');

		// ウィジェットは絵と名前の札（中身は描かない）
		const w = groups[1].querySelector<HTMLElement>('.sm-widget')!;
		expect(w.dataset.shape).toBe('pill');
		const wb = w.querySelector<HTMLButtonElement>(':scope > button.sm-widget-btn')!;
		expect(wb.type).toBe('button');
		expect(wb.querySelector(':scope > i.ti.ti-layout-dashboard')!.getAttribute('aria-hidden')).toBe('true');
		expect(wb.querySelector(':scope > span > b')!.textContent).toBe('—');
		expect(wb.querySelector(':scope > span > small')!.textContent).toBe('お花');
	});

	test('通知は未読の数（99 より多いと 99+）、お知らせは未読の点', async () => {
		state.unread = 3;
		state.announcementsUnread = true;
		mount();
		await openMenu();
		expect(itemBtn('notifications').querySelector(':scope > span.sm-badge')!.textContent).toBe('3');
		expect(itemBtn('announcements').querySelector(':scope > span.sm-dot')).not.toBeNull();
		expect(itemBtn('timeline').querySelector('.sm-badge, .sm-dot')).toBeNull();
		state.unread = 120;
		state.announcementsUnread = false;
		await nextTick();
		expect(itemBtn('notifications').querySelector('.sm-badge')!.textContent).toBe('99+');
		expect(itemBtn('announcements').querySelector('.sm-dot')).toBeNull();
		state.unread = 0;
		await nextTick();
		expect(itemBtn('notifications').querySelector('.sm-badge')).toBeNull();
	});

	test('項目を押すと静かに閉じてから、その項目を知らせる', async () => {
		mount();
		await openMenu();
		itemBtn('drive').focus();
		itemBtn('drive').click();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(scrim().classList.contains('on')).toBe(false);
		expect(items.map(([id]) => id)).toEqual(['drive']);
		expect(items[0][1]).toBeInstanceOf(MouseEvent);
	});

	test('ウィジェットの札を押すと閉じて、行き先があればその画面を開く（VActions.openRoute）', async () => {
		mount();
		await openMenu();
		menu().querySelector<HTMLButtonElement>('.sm-widget-btn')!.click();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/hatask');
	});

	test('開くたびに並びを読み直す。開いている間にほかのタブで並べ替えたら（storage）描き直す', async () => {
		mount();
		await openMenu();
		sideBtn().click();
		await nextTick();
		mocks.read.mockImplementation(() => ({ columns: 1, nodes: [button('drive', 'ti ti-cloud', 'ドライブ')] }));
		await openMenu();
		expect(mocks.read).toHaveBeenCalledTimes(2);
		expect([...menu().querySelectorAll('.sm-studio button.sm-item')].map(b => (b as HTMLElement).dataset.menuId)).toEqual(['drive']);
		mocks.read.mockImplementation(() => ({ columns: 2, nodes: [button('timeline', 'ti ti-home', 'タイムライン')] }));
		window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
		await nextTick();
		expect(mocks.read).toHaveBeenCalledTimes(2);
		window.dispatchEvent(new StorageEvent('storage', { key: 'hataSideStudioUiS' }));
		await nextTick();
		expect(mocks.read).toHaveBeenCalledTimes(3);
		expect([...menu().querySelectorAll('.sm-studio button.sm-item')].map(b => (b as HTMLElement).dataset.menuId)).toEqual(['timeline']);
		expect(menu().querySelector<HTMLElement>('.sm-studio')!.style.getPropertyValue('--sm-columns')).toBe('2');
	});

	test('開いたら、島が伸びてから最初の項目へフォーカス（220ms）', async () => {
		vi.useFakeTimers();
		mount();
		await openMenu();
		frames(400);
		vi.advanceTimersByTime(219);
		expect(window.document.activeElement).not.toBe(itemBtn('timeline'));
		vi.advanceTimersByTime(1);
		expect(window.document.activeElement).toBe(itemBtn('timeline'));
	});

	test('もう一度押す・Esc で閉じ、フォーカスは ≡ へ戻る', async () => {
		mount();
		await openMenu();
		itemBtn('timeline').focus();
		sideBtn().click();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(sideBtn().getAttribute('aria-label')).toBe('サイドメニュー');
		expect(window.document.activeElement).toBe(sideBtn());

		await openMenu();
		itemBtn('timeline').focus();
		press(itemBtn('timeline'), 'Escape');
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(sideBtn());

		await openMenu();
		sideBtn().blur();
		press(window.document.body, 'Escape');
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(sideBtn());
		expect(escStack.size).toBe(0);
	});

	test('後ろの幕を押すと閉じる（メニューの中にフォーカスがあれば ≡ へ戻す）。外を押すと静かに閉じる（カプセルの中は外に数えない）', async () => {
		mount();
		await openMenu();
		pointerDown(menu());
		pointerDown(sideBtn());
		pointerDown(scrim());
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		itemBtn('timeline').focus();
		scrim().click();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(sideBtn());

		await openMenu();
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		itemBtn('timeline').focus();
		pointerDown(elsewhere);
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(scrim().classList.contains('on')).toBe(false);
		expect(window.document.activeElement).not.toBe(sideBtn());
	});

	test('ほかの押して開くもの（人の一覧・操作盤）を開くと、左メニューは静かに閉じる', async () => {
		mount();
		await openMenu();
		const roster = island.panel('roster', { exclusive: true });
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		elsewhere.focus();
		roster.want({ w: 300, h: 400 });
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(scrim().classList.contains('on')).toBe(false);
		expect(window.document.activeElement).toBe(elsewhere);
		expect(escStack.size).toBe(0);
	});

	test('胴の幅は 264px まで（画面の 76%）', async () => {
		mount();
		await openMenu();
		expect(menu().style.width).toBe(`${Math.min(264, Math.round(window.innerWidth * 0.76))}px`);
		// 画面の大きさが変わったら、開いている間は幅を合わせ直す
		const before = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 300 });
		try {
			window.dispatchEvent(new Event('resize'));
			frames(16);
			expect(menu().style.width).toBe('228px');
		} finally {
			if (before) Object.defineProperty(window, 'innerWidth', before);
			else delete (window as { innerWidth?: number }).innerWidth;
		}
	});

	test('ノートは浮かぶ投稿欄を開く（VActions.openComposer）。設定は本物の設定の画面（openRoute）', async () => {
		mount();
		await openMenu();
		menu().querySelector<HTMLButtonElement>('.sm-post')!.click();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		expect(openComposer).toHaveBeenCalledTimes(1);
		await openMenu();
		fixed()[1].click();
		await nextTick();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/settings');
		expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
	});

	test('もっと！は本物のランチパッド、アカウントは本物のアカウントのメニュー、サーバーの名前はサーバーのメニュー（押したボタンに出す）。どれも左メニューは開いたまま', async () => {
		mocks.popupMenu.mockImplementation(async () => { addPopup(); });
		mocks.popupAsyncWithDialog.mockImplementation(async () => { addPopup(); return { dispose: () => {} }; });
		mocks.openInstanceMenu.mockImplementation(() => { addPopup(); });
		mount();
		await openMenu();
		const more = fixed()[0];
		more.click();
		await nextTick();
		await vi.waitFor(() => expect(mocks.popupAsyncWithDialog).toHaveBeenCalledTimes(1));
		expect(mocks.popupAsyncWithDialog.mock.calls[0][1]).toEqual({ anchorElement: more });
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		// 小窓の外を押して閉じる
		pointerDown(window.document.body);
		clearPopups();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');

		const account = must(menu().querySelector<HTMLButtonElement>('.sm-account'));
		account.click();
		await vi.waitFor(() => expect(mocks.popupMenu).toHaveBeenCalledTimes(1));
		expect(mocks.getAccountMenu).toHaveBeenCalledExactlyOnceWith({ withExtraOperation: true });
		expect(mocks.popupMenu).toHaveBeenCalledWith([{ type: 'label', text: 'me' }], account);
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		// 小窓の外を押して閉じる
		pointerDown(window.document.body);
		clearPopups();
		await nextTick();
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');

		const logo = menu().querySelector<HTMLButtonElement>('.sm-logo')!;
		logo.click();
		expect(mocks.openInstanceMenu).toHaveBeenCalledTimes(1);
		expect(mocks.openInstanceMenu.mock.calls[0][0]).toBeInstanceOf(MouseEvent);
		expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
	});

	describe('小窓（サブメニュー）を開いても、左メニューは閉じずに残す', () => {
		const accountBtn = () => must(menu().querySelector<HTMLButtonElement>('.sm-account'));
		const submenu = () => {
			const el = window.document.createElement('div');
			el.setAttribute('role', 'menu');
			const row = window.document.createElement('button');
			el.append(row);
			window.document.body.append(el);
			return { el, row };
		};

		async function openAccountMenu() {
			mocks.popupMenu.mockImplementation(async () => { addPopup(); });
			mount();
			await openMenu();
			accountBtn().focus();
			accountBtn().click();
			await vi.waitFor(() => expect(mocks.popupMenu).toHaveBeenCalledTimes(1));
		}

		test('アカウントの行を押しても、左メニューは開いたまま（幕・× も残る）。小窓の分の Esc の層が積まれる', async () => {
			await openAccountMenu();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			expect(scrim().classList.contains('on')).toBe(true);
			expect(escStack.size).toBe(2);
		});

		test('小窓の項目を選んで閉じると、左メニューも閉じる（選んだ項目が別の画面を開くため）', async () => {
			await openAccountMenu();
			const { row } = submenu();
			pointerDown(row);
			row.click();
			clearPopups();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(scrim().classList.contains('on')).toBe(false);
			expect(escStack.size).toBe(0);
		});

		test('小窓の外を押して閉じても、左メニューは開いたまま残り、押した項目へフォーカスが戻る', async () => {
			await openAccountMenu();
			const outside = window.document.createElement('div');
			window.document.body.append(outside);
			outside.focus();
			pointerDown(outside);
			clearPopups();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			expect(scrim().classList.contains('on')).toBe(true);
			expect(window.document.activeElement).toBe(accountBtn());
			expect(escStack.size).toBe(1);
		});

		test('Esc 1 回で小窓だけが閉じる（左メニューは残り、フォーカスは項目へ）。もう 1 回で左メニューが閉じる', async () => {
			await openAccountMenu();
			press(window.document.body, 'Escape');
			await nextTick();
			expect(mocks.popups.value).toEqual([]);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			expect(window.document.activeElement).toBe(accountBtn());
			expect(escStack.size).toBe(1);
			press(window.document.body, 'Escape');
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(escStack.size).toBe(0);
		});

		test('小窓が開いている間の外の押しでは、左メニューを閉じない（小窓の外を押すのは小窓を閉じる押し）', async () => {
			await openAccountMenu();
			const outside = window.document.createElement('div');
			window.document.body.append(outside);
			pointerDown(outside);
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		});

		test('並びの項目のうち、小窓を開くもの（ヘルプ）も開いたまま。画面へ移るもの（ドライブ）は今までどおり閉じる', async () => {
			mount();
			await openMenu();
			itemBtn('help').click();
			// 親（virtual.vue）が項目の行き先として小窓を開く
			addPopup();
			expect(items.map(([id]) => id)).toEqual(['help']);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			pointerDown(window.document.body);
			clearPopups();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			itemBtn('drive').click();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		});

		test('小窓が開いている間に左メニューの板の外（幕の所）を押して閉じたら、左メニューも閉じる', async () => {
			await openAccountMenu();
			const backdrop = window.document.createElement('div');
			window.document.body.append(backdrop);
			pointerAtScrim(backdrop);
			clearPopups();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(scrim().classList.contains('on')).toBe(false);
			expect(escStack.size).toBe(0);
		});

		test('左メニューの板の上（小窓の外）を押して閉じたら、左メニューは残る', async () => {
			await openAccountMenu();
			const backdrop = window.document.createElement('div');
			window.document.body.append(backdrop);
			pointerDown(backdrop, BOARD.left + 10, BOARD.top + 10);
			clearPopups();
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			expect(escStack.size).toBe(1);
		});

		test('項目がダイアログを開いても（メニューの小窓が残っているうちに別の小窓が増える）、メニューが閉じたら左メニューも閉じる', async () => {
			await openAccountMenu();
			const menuId = mocks.popups.value[0].id;
			const { row } = submenu();
			pointerDown(row);
			row.click();
			// 本物の MkMenu は fn を呼んでから閉じる：先にダイアログが積まれ、メニューは消える動きのあとで抜ける
			addPopup();
			mocks.popups.value = mocks.popups.value.filter(p => p.id !== menuId);
			await nextTick();
			expect(mocks.popups.value).toHaveLength(1);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(escStack.size).toBe(0);
		});

		test('あとから増えた知らせ（toast）は小窓に数えない。Esc が抜くのもメニューの小窓だけ', async () => {
			await openAccountMenu();
			const menuId = mocks.popups.value[0].id;
			addPopup();
			const toastId = mocks.popups.value[1].id;
			press(window.document.body, 'Escape');
			await nextTick();
			expect(mocks.popups.value.map(p => p.id)).toEqual([toastId]);
			expect(menuId).not.toBe(toastId);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
		});

		test('小窓が開かなかったとき（待っても何も積まれない）は、今までどおり閉じる', async () => {
			vi.useFakeTimers();
			mocks.popupMenu.mockImplementation(async () => {});
			mount();
			await openMenu();
			accountBtn().click();
			await vi.advanceTimersByTimeAsync(10);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('true');
			await vi.advanceTimersByTimeAsync(4100);
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(escStack.size).toBe(0);
		});

		test('小窓を開いたまま左メニューが閉じられても（扉が閉まり始めた）、見張りと Esc の層を残さない', async () => {
			await openAccountMenu();
			expect(escStack.size).toBe(2);
			must(menuRef.value).close({ quiet: true });
			await nextTick();
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
			expect(escStack.size).toBe(0);
		});
	});

	describe('コントロールパネル（管理者・モデレーターだけ。UI S の左メニューと同じ条件）', () => {
		const panel = () => menu().querySelector<HTMLButtonElement>('button[data-admin-panel]');
		afterEach(() => { staff.me = null; });

		test.each([['管理者', { isAdmin: true, isModerator: false }], ['モデレーター', { isAdmin: false, isModerator: true }]])('%sには、仕切りを挟んで「コントロールパネル」（ti-dashboard）の段が出る', async (_n, me) => {
			staff.me = me;
			mount();
			await openMenu();
			const b = must(panel());
			expect(b).not.toBeNull();
			expect(b.textContent).toContain('コントロールパネル');
			expect(b.querySelector('i.ti-dashboard')).not.toBeNull();
			expect(b.previousElementSibling === null && must(must(b.parentElement).previousElementSibling).classList.contains('sm-divider')).toBe(true);
		});

		test('どちらでもない人・ログインしていない人には出ない', async () => {
			staff.me = { isAdmin: false, isModerator: false };
			mount();
			await openMenu();
			expect(panel()).toBeNull();
			expect(menu().querySelectorAll('.sm-divider')).toHaveLength(1);
			unmountAll();
			staff.me = null;
			mount();
			await openMenu();
			expect(panel()).toBeNull();
		});

		test('押すと /admin を開いて、左メニューを閉じる', async () => {
			staff.me = { isAdmin: true, isModerator: false };
			mount();
			await openMenu();
			must(panel()).click();
			await nextTick();
			expect(openRoute).toHaveBeenCalledExactlyOnceWith('/admin');
			expect(sideBtn().getAttribute('aria-expanded')).toBe('false');
		});
	});

	test('リアルタイムは本物の切り替え（store の realtimeMode を変えて読み込み直す）。今の値は active・aria-pressed・絵・つまみに出る', async () => {
		const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
		mount();
		await openMenu();
		const rt = fixed()[2];
		expect(rt.classList.contains('active')).toBe(true);
		expect(rt.getAttribute('aria-pressed')).toBe('true');
		expect(rt.querySelector(':scope > span.sm-toggle')!.classList.contains('on')).toBe(true);
		store.r.realtimeMode.value = false;
		await nextTick();
		expect(rt.classList.contains('active')).toBe(false);
		expect(rt.getAttribute('aria-pressed')).toBe('false');
		expect(rt.querySelector('.sm-icon')!.classList.contains('ti-bolt-off')).toBe(true);
		expect(rt.querySelector('.sm-toggle')!.classList.contains('on')).toBe(false);
		rt.click();
		await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
		expect(mocks.storeSet).toHaveBeenCalledExactlyOnceWith('realtimeMode', true);
	});

	test('ログインしていなければアカウントを出さない', async () => {
		state.me = null;
		mount();
		await openMenu();
		expect(menu().querySelector('.sm-account')).toBeNull();
		expect(menu().querySelector('.sm-post')).not.toBeNull();
	});

	test('外れると置き場と幕を返し、Esc の積み重ねを外す', async () => {
		mount();
		await openMenu();
		const node = menu();
		const s = scrim();
		app!.unmount();
		app = undefined;
		expect(node.isConnected).toBe(false);
		expect(s.isConnected).toBe(false);
		expect(escStack.size).toBe(0);
	});
});
