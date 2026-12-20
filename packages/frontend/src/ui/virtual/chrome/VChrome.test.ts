/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Teleport, createApp, defineComponent, h, inject, nextTick, reactive } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_CHROME, V_WORLD, createVActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import VChrome from './VChrome.vue';
import type { App, VNodeChild } from 'vue';
import type { VActionHandlers, VActions, VChromeApi } from '../inject.js';
import type { VEmitter, VFloor, VFrame, VWorldEvents } from '../world-types.js';

/** 無ければ投げる（テストの中で、要素などが無いことを `!` で黙らせない） */
function must<T>(v: T | null | undefined): T {
	if (v == null) throw new Error('見つからない');
	return v;
}

// 知らせの口を外したかを見るため、registerActions が返す「外す」関数が呼ばれたことを記録する（入れる・外すは本物のまま）。
// 外したあとの古い中身は、部品が外れていて何も出せないので、出したもので確かめられない
const registry = vi.hoisted(() => ({ removed: [] as string[][] }));
vi.mock('../inject.js', async importOriginal => {
	const real = await importOriginal<typeof import('../inject.js')>();
	return {
		...real,
		registerActions: (actions: VActions, partial: Partial<VActionHandlers>) => {
			const off = real.registerActions(actions, partial);
			return () => {
				registry.removed.push(Object.keys(partial));
				off();
			};
		},
	};
});

// ── jsdom（happy-dom）は大きさを測らないので、ResizeObserver は手で呼ぶ偽物にする ──
const observers: FakeResizeObserver[] = [];
class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {
		observers.push(this);
	}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}
const fireResize = () => {
	for (const o of [...observers]) if (o.targets.size) o.cb([], o as unknown as ResizeObserver);
};
const nextFrame = () => new Promise<number>(resolve => window.requestAnimationFrame(resolve));

const state = reactive({ unread: 0, sound: true, floor: 1 as VFloor, away: false, announcementsRead: false, calm: false, booting: false, viewing: false, canPost: false, addOpen: false });
/** VChrome を出しているか（外したあとの知らせの口を確かめる） */
const ui = reactive({ chrome: true });
const events: Array<[string, ...unknown[]]> = [];
let api: VChromeApi;
/** VChrome の口の外の部品が受け取った V_ACTIONS（人・カードの層と同じ立場） */
let outsideActions: VActions;
let world: { events: VEmitter<VWorldEvents> };
let app: App | undefined;
let host: HTMLElement;

/** 口を受け取り、板の中身を Teleport で板の箱へ描く（後の課題の使い方と同じ） */
const Probe = defineComponent({
	setup() {
		api = inject(V_CHROME)!;
		return () => (['a', 'b'] as const).map(k => (api.shownKey.value === k && api.sheetBody.value
			? h(Teleport, { to: api.sheetBody.value }, [h('div', { class: `content-${k}` }, [h('button', { type: 'button', class: `first-${k}` }, k)])])
			: null));
	},
});

/** VChrome の口の外（となり）に置く部品 */
const Outside = defineComponent({
	setup() {
		outsideActions = inject(V_ACTIONS)!;
		return () => h('div', { class: 'outside' });
	},
});

function mount(slots: Record<string, () => VNodeChild> = {}) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	app = createApp({
		render: () => [ui.chrome ? h(VChrome, {
			...state,
			onBell: () => events.push(['bell']),
			onSound: (on: boolean) => events.push(['sound', on]),
			onFocus: () => events.push(['focus']),
			onMenu: () => events.push(['menu']),
			onHome: () => events.push(['home']),
			onAnnouncements: () => events.push(['announcements']),
			onSide: () => events.push(['side']),
			onFloor: () => events.push(['floor']),
			onToast: (t: string) => events.push(['toast', t]),
			onPost: () => events.push(['post']),
		}, { default: () => h(Probe), ...slots }) : null, h(Outside)],
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
	app.mount(host);
}

const root = () => host.querySelector<HTMLElement>('#v-chrome')!;
const cluster = () => host.querySelector<HTMLElement>('.top-right')!;
const cap = () => host.querySelector<HTMLElement>('.lc-cap')!;
const island = () => host.querySelector<HTMLElement>('.notify-island')!;
const sheetBox = () => host.querySelector<HTMLElement>('.ni-sheet')!;
const btn = (cls: string) => host.querySelector<HTMLButtonElement>(`button.${cls}`)!;
const rowButtons = () => [...cluster().children].filter((e): e is HTMLButtonElement => e instanceof HTMLButtonElement);
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };
/** 窓の大きさが変わった（島を測り直し、並びを詰め直す） */
const measure = () => window.dispatchEvent(new Event('resize'));
const settle = async () => { await nextTick(); await nextTick(); };

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	observers.length = 0;
	events.length = 0;
	registry.removed.length = 0;
	ui.chrome = true;
	Object.assign(state, { unread: 0, sound: true, floor: 1, away: false, announcementsRead: false, calm: false, booting: false, viewing: false, canPost: false, addOpen: false });
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('右上の並び（chrome.js・notifications.js）', () => {
	test('3F での階の札と戻るボタンは屋上の庭園、2F では書斎になる', async () => {
		state.calm = true;
		mount();
		const home = btn('cap-home');
		state.floor = 3;
		await nextTick();
		expect(host.querySelector('.lc-floor-no')!.textContent).toBe('3F');
		expect(host.querySelector('.lc-floor-word')!.textContent).toBe('屋上 HATARIA');
		expect(host.querySelector('.lc-floor')!.getAttribute('aria-label')).toBe('階を移る（いまは 3F 屋上 HATARIA）');
		expect(home.title).toBe('空中庭園へ戻る');
		expect(home.getAttribute('aria-label')).toBe(home.title);
		expect(home.querySelector('.ti-plant-2')).not.toBeNull();
		state.floor = 2;
		await nextTick();
		expect(home.title).toBe('書斎へ戻る');
		expect(home.querySelector('.ti-books')).not.toBeNull();
		expect(home.getAttribute('aria-label')).toBe('書斎へ戻る');
	});

	test('モックの順・クラス名・名前で並ぶ（焚き火へ戻る・砂時計・お知らせ・鐘・音・⋯）', () => {
		mount();
		const b = rowButtons();
		const kinds = ['cap-home', 'focus-btn', 'cap-ann', 'bell', 'sound-btn', 'menu-btn'];
		expect(b.map(x => kinds.find(c => x.classList.contains(c)))).toEqual(kinds);
		expect(b.every(x => x.type === 'button' && x.classList.contains('glass-btn') && x.classList.contains('icon-btn'))).toBe(true);
		const labels = ['焚き火へ戻る', 'Focus（集中タイマー）', 'お知らせ', '通知', '音を消す', 'メニュー'];
		expect(b.map(x => x.getAttribute('aria-label'))).toEqual(labels);
		expect(b.map(x => x.title)).toEqual(labels);
		expect(b.map(x => x.querySelector('i')!.className)).toEqual(['ti ti-campfire', 'ti ti-hourglass', 'ti ti-speakerphone', 'ti ti-bell', 'ti ti-volume', 'ti ti-dots']);
		expect(b.every(x => x.querySelector('i')!.getAttribute('aria-hidden') === 'true')).toBe(true);
		expect(b.map(x => x.getAttribute('aria-haspopup'))).toEqual([null, 'dialog', 'dialog', 'dialog', null, 'dialog']);
		expect([btn('cap-ann'), btn('bell'), btn('menu-btn')].map(x => x.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false']);
		// 砂時計の中身（残り時間の札と進みの線は、動いている間だけ出る）
		expect(btn('focus-btn').querySelector('.focus-btn-time')?.getAttribute('aria-hidden')).toBe('true');
		expect(btn('focus-btn').querySelector('.focus-btn-bar')).not.toBeNull();
		// 並びはいつも島の頭に包まれる。島は並びの前（後ろに描かれる）
		expect(cluster().classList.contains('joined')).toBe(true);
		expect([...root().children].indexOf(island())).toBeLessThan([...root().children].indexOf(cluster()));
	});

	test('島はガラス（中に浮かぶ通知・知らせ・板の箱）と縁の SVG', () => {
		mount();
		const glass = island().querySelector(':scope > .ni-glass')!;
		expect(glass).not.toBeNull();
		expect(glass.querySelector(':scope > .notify-float')?.getAttribute('aria-live')).toBe('polite');
		const say = glass.querySelector(':scope > .ni-say')!;
		expect(say.getAttribute('role')).toBe('status');
		expect(say.getAttribute('aria-live')).toBe('polite');
		const box = glass.querySelector<HTMLElement>(':scope > .ni-sheet')!;
		expect(box.hidden).toBe(true);
		expect(box.inert).toBe(true);
		expect(box.hasAttribute('data-swipe-ignore')).toBe(true);
		expect(box.querySelector(':scope > .ns-head > h2')).not.toBeNull();
		expect(box.querySelector(':scope > .ns-head > .ns-tools')).not.toBeNull();
		expect(box.querySelector(':scope > .ns-rows')).not.toBeNull();
		const svg = island().querySelector(':scope > svg.ni-edge')!;
		expect(svg.getAttribute('aria-hidden')).toBe('true');
		expect(svg.querySelector('linearGradient#ni-line-grad')).not.toBeNull();
		expect(svg.querySelector('mask#ni-out')).not.toBeNull();
		expect(svg.querySelector('clipPath#ni-clip')).not.toBeNull();
		expect(svg.querySelector('.ni-shadow')?.getAttribute('filter')).toBe('url(#ni-blur)');
		expect(svg.querySelector('.ni-line')).not.toBeNull();
	});

	test('音は押すたびに絵・aria-pressed・名前が替わり、sound を出す。島が測れる前の知らせはトーストへ、測ったあとは島へ', async () => {
		mount();
		const s = btn('sound-btn');
		expect(s.getAttribute('aria-pressed')).toBe('true');
		s.click();
		expect(s.getAttribute('aria-pressed')).toBe('false');
		expect(s.getAttribute('aria-label')).toBe('音を出す');
		expect(s.title).toBe('音を出す');
		expect(s.querySelector('i')!.className).toBe('ti ti-volume-off');
		expect(events).toEqual([['sound', false], ['toast', '音を消しました']]);
		events.length = 0;
		measure();
		s.click();
		expect(s.getAttribute('aria-pressed')).toBe('true');
		expect(s.getAttribute('aria-label')).toBe('音を消す');
		expect(s.querySelector('i')!.className).toBe('ti ti-volume');
		expect(events).toEqual([['sound', true]]);
		const say = host.querySelector('.ni-say')!;
		expect(say.textContent).toBe('音を出します');
		expect(say.classList.contains('on')).toBe(true);
		// 外から音を変えたとき（メニュー）も、絵と名前が替わる
		state.sound = false;
		await nextTick();
		expect(s.getAttribute('aria-pressed')).toBe('false');
		expect(s.getAttribute('aria-label')).toBe('音を出す');
	});

	test('鐘の数：0 は隠れ、数は灯り、100 からは 99+。名前にも未読の数が入る', async () => {
		mount();
		const badge = btn('bell').querySelector<HTMLElement>(':scope > .bell-badge')!;
		expect(badge.hidden).toBe(true);
		state.unread = 5;
		await nextTick();
		expect(badge.hidden).toBe(false);
		expect(badge.textContent).toBe('5');
		expect(btn('bell').getAttribute('aria-label')).toBe('通知（未読 5 件）');
		expect(btn('bell').title).toBe('通知（未読 5 件）');
		state.unread = 120;
		await nextTick();
		expect(badge.textContent).toBe('99+');
		state.unread = 0;
		await nextTick();
		expect(badge.hidden).toBe(true);
		expect(btn('bell').getAttribute('aria-label')).toBe('通知');
	});

	test('焚き火へ戻るは、焚き火のページでは縮んで押せず、離れると away で伸びる。縮む前にフォーカスを次のボタンへ', async () => {
		mount();
		const home = btn('cap-home');
		expect(home.inert).toBe(true);
		expect(home.getAttribute('aria-hidden')).toBe('true');
		expect(home.tabIndex).toBe(-1);
		expect(cluster().classList.contains('away')).toBe(false);
		state.away = true;
		await nextTick();
		expect(home.inert).toBe(false);
		expect(home.getAttribute('aria-hidden')).toBe('false');
		expect(home.tabIndex).toBe(0);
		expect(cluster().classList.contains('away')).toBe(true);
		home.focus();
		state.away = false;
		await nextTick();
		expect(window.document.activeElement).toBe(btn('focus-btn'));
		expect(cluster().classList.contains('away')).toBe(false);
	});

	test('焚き火へ戻るを押すと home を出し、フォーカスを次の見えているボタンへ移す', async () => {
		mount();
		state.away = true;
		await nextTick();
		btn('cap-home').focus();
		btn('cap-home').click();
		expect(events).toEqual([['home']]);
		expect(window.document.activeElement).toBe(btn('focus-btn'));
	});

	test('お知らせは全部読んだら ann で伸びる。未読が戻ると縮み、フォーカスは鐘へ', async () => {
		mount();
		const ann = btn('cap-ann');
		expect(ann.inert).toBe(true);
		expect(ann.getAttribute('aria-hidden')).toBe('true');
		expect(ann.tabIndex).toBe(-1);
		expect(cluster().classList.contains('ann')).toBe(false);
		state.announcementsRead = true;
		await nextTick();
		expect(ann.inert).toBe(false);
		expect(ann.getAttribute('aria-hidden')).toBe('false');
		expect(ann.tabIndex).toBe(0);
		expect(cluster().classList.contains('ann')).toBe(true);
		ann.click();
		expect(events).toEqual([['announcements']]);
		ann.focus();
		state.announcementsRead = false;
		await nextTick();
		expect(window.document.activeElement).toBe(btn('bell'));
		expect(cluster().classList.contains('ann')).toBe(false);
	});

	test('砂時計・鐘・⋯ を押すと focus・bell・menu を出す', () => {
		mount();
		btn('focus-btn').click();
		btn('bell').click();
		btn('menu-btn').click();
		expect(events).toEqual([['focus'], ['bell'], ['menu']]);
	});

	test('砂時計の口は差し替えられる（Task 30）', () => {
		mount({ focus: () => h('button', { type: 'button', class: 'glass-btn icon-btn focus-btn live mine' }) });
		const b = rowButtons();
		expect(b[1].classList.contains('mine')).toBe(true);
		expect(host.querySelectorAll('.focus-btn')).toHaveLength(1);
	});
});

describe('左上のカプセルの殻（chrome.js）', () => {
	test('≡ と階の札。≡ と札を押すと side・floor を出す', () => {
		mount();
		const row = cap().querySelector(':scope > .lc-row')!;
		expect(cap().classList.contains('top-left')).toBe(true);
		const kids = [...row.children];
		expect(kids.map(e => e.className.split(' ').filter(c => !c.startsWith('_')).join(' '))).toEqual(['glass-btn icon-btn lc-side', 'lc-sep lc-floor-sep', 'lc-floor']);
		const side = btn('lc-side');
		expect(side.getAttribute('aria-label')).toBe('サイドメニュー');
		expect(side.title).toBe('サイドメニュー');
		expect(side.getAttribute('aria-haspopup')).toBe('true');
		expect(side.querySelector('i')!.className).toBe('ti ti-menu-2');
		expect(kids[1].getAttribute('aria-hidden')).toBe('true');
		side.click();
		btn('lc-floor').click();
		expect(events).toEqual([['side'], ['floor']]);
	});

	test('札：1F は「1F」「ラウンジ」、2F へは 160ms で字を入れ替える。名前と焚き火へ戻るの絵・名前も替わる', async () => {
		vi.useFakeTimers();
		try {
			mount();
			const fl = btn('lc-floor');
			expect(fl.getAttribute('aria-haspopup')).toBe('dialog');
			expect(fl.getAttribute('aria-expanded')).toBe('false');
			expect(fl.getAttribute('aria-controls')).toBe('elevator-panel');
			expect(fl.dataset.closeLabel).toBe('エレベーターを閉じる');
			const ic = fl.querySelector(':scope > .lc-floor-ic')!;
			expect(ic.getAttribute('aria-hidden')).toBe('true');
			expect([...ic.children].map(e => e.className.split(' ').filter(c => !c.startsWith('_')).join(' '))).toEqual(['ti ti-elevator', 'ti ti-x lc-floor-x']);
			const name = fl.querySelector<HTMLElement>(':scope > .lc-floor-name')!;
			expect(name.getAttribute('aria-hidden')).toBe('true');
			const no = name.querySelector(':scope > .lc-floor-no')!;
			const word = name.querySelector(':scope > .lc-floor-word')!;
			expect(fl.getAttribute('aria-label')).toBe('階を移る（いまは 1F ラウンジ）');
			expect(fl.title).toBe('階を移る（いまは 1F ラウンジ）');
			expect(no.textContent).toBe('1F');
			expect(word.textContent).toBe('ラウンジ');
			expect(name.classList.contains('swap')).toBe(false);
			expect(btn('cap-home').getAttribute('aria-label')).toBe('焚き火へ戻る');

			state.floor = 2;
			await nextTick();
			expect(fl.getAttribute('aria-label')).toBe('階を移る（いまは 2F 書斎）');
			expect(name.classList.contains('swap')).toBe(true);
			expect(no.textContent).toBe('1F');
			const home = btn('cap-home');
			expect(home.getAttribute('aria-label')).toBe('書斎へ戻る');
			expect(home.title).toBe('書斎へ戻る');
			expect(home.querySelector('i')!.className).toBe('ti ti-books');
			vi.advanceTimersByTime(159);
			expect(no.textContent).toBe('1F');
			vi.advanceTimersByTime(1);
			expect(no.textContent).toBe('2F');
			expect(word.textContent).toBe('書斎');
			expect(name.classList.contains('swap')).toBe(false);

			state.floor = 1;
			await nextTick();
			expect(home.getAttribute('aria-label')).toBe('焚き火へ戻る');
			expect(home.querySelector('i')!.className).toBe('ti ti-campfire');
		} finally {
			vi.useRealTimers();
		}
	});

	test('動きを減らす設定では、札の字をすぐ替える', async () => {
		state.calm = true;
		mount();
		state.floor = 2;
		await nextTick();
		expect(host.querySelector('.lc-floor-no')!.textContent).toBe('2F');
		expect(host.querySelector('.lc-floor-name')!.classList.contains('swap')).toBe(false);
	});

	test('札が開いている間（aria-expanded）は、閉じたあとの名前として取っておく', async () => {
		mount();
		const fl = btn('lc-floor');
		fl.setAttribute('aria-expanded', 'true');
		fl.setAttribute('aria-label', 'エレベーターを閉じる');
		state.floor = 2;
		await nextTick();
		expect(fl.getAttribute('aria-label')).toBe('エレベーターを閉じる');
		expect(fl.dataset.openLabel).toBe('階を移る（いまは 2F 書斎）');
	});

	test('人の所（Task 18）は札のあと、島の絵は 1 行目の前に差し込める', () => {
		mount({ people: () => h('button', { class: 'lc-people' }), left: () => h('div', { class: 'li-glass' }) });
		const row = cap().querySelector('.lc-row')!;
		expect(row.lastElementChild!.classList.contains('lc-people')).toBe(true);
		expect(row.lastElementChild!.previousElementSibling!.classList.contains('lc-floor')).toBe(true);
		expect(cap().firstElementChild!.classList.contains('li-glass')).toBe(true);
	});

	test('口から左上の箱・1 行目・右上の並びとボタンを渡し、箱に open・lifted・off-fire を付けられる', () => {
		mount();
		expect(api.cap.value).toBe(cap());
		expect(api.row.value).toBe(cap().querySelector('.lc-row'));
		expect(api.cluster.value).toBe(cluster());
		expect(api.menuButton.value).toBe(btn('menu-btn'));
		expect(api.bellButton.value).toBe(btn('bell'));
		expect(api.annButton.value).toBe(btn('cap-ann'));
		expect(api.homeButton.value).toBe(btn('cap-home'));
		expect(api.sideMenuButton.value).toBe(btn('lc-side'));
		expect(api.floorButton.value).toBe(btn('lc-floor'));
		api.setCapFlag('open', true);
		api.setCapFlag('off-fire', true);
		expect(cap().classList.contains('open')).toBe(true);
		expect(cap().classList.contains('off-fire')).toBe(true);
		api.setCapFlag('open', false);
		expect(cap().classList.contains('open')).toBe(false);
	});
});

describe('右上の島の口（notifications.js の殻）', () => {
	test('openSheet で開いたボタンが × になり、中身が板に出る。フォーカスは中身の最初のボタンへ', async () => {
		mount();
		measure();
		const menu = btn('menu-btn');
		const tucked = vi.fn();
		api.onTuck(tucked);
		api.openSheet({ key: 'a', label: 'メニュー', opener: menu });
		expect(tucked).toHaveBeenCalledTimes(1);
		expect(menu.getAttribute('aria-expanded')).toBe('true');
		expect(menu.getAttribute('aria-label')).toBe('メニューを閉じる');
		expect(menu.title).toBe('メニューを閉じる');
		expect(menu.classList.contains('morph')).toBe(true);
		expect(menu.querySelector(':scope > .morph-x')?.className).toBe('ti ti-x morph-x');
		const box = sheetBox();
		expect(box.hidden).toBe(false);
		expect(box.inert).toBe(false);
		expect(box.getAttribute('role')).toBe('dialog');
		expect(box.getAttribute('aria-label')).toBe('メニュー');
		expect(box.classList.contains('on')).toBe(true);
		expect(api.sheetOpen.value).toBe(true);
		expect(api.sheetKey.value).toBe('a');
		expect(api.sheetOpener.value).toBe(menu);
		expect(api.shownKey.value).toBe('a');
		await settle();
		expect(box.querySelector('.ns-head h2')!.textContent).toBe('メニュー');
		expect(box.querySelector('.ns-rows .content-a')).not.toBeNull();
		expect(window.document.activeElement).toBe(box.querySelector('.first-a'));
	});

	test('title・bare を渡すと、頭の題と中身の送り方が替わる', async () => {
		mount();
		measure();
		api.openSheet({ key: 'a', label: '通知', title: '通知の一覧', bare: true, opener: btn('bell') });
		await settle();
		expect(sheetBox().querySelector('.ns-head h2')!.textContent).toBe('通知の一覧');
		expect(sheetBox().querySelector('.ns-rows')!.classList.contains('bare')).toBe(true);
	});

	test('別の板を開くと、今の板が縮み終わってから次の板が開く（待ち）', async () => {
		mount();
		measure();
		const menu = btn('menu-btn');
		const bell = btn('bell');
		const closed = vi.fn();
		api.openSheet({ key: 'a', label: 'メニュー', opener: menu, onClose: closed });
		frames(1500);
		await settle();
		api.openSheet({ key: 'b', label: '通知', opener: bell });
		expect(closed).toHaveBeenCalledTimes(1);
		expect(menu.getAttribute('aria-expanded')).toBe('false');
		expect(menu.getAttribute('aria-label')).toBe('メニュー');
		expect(bell.getAttribute('aria-expanded')).toBe('false');
		expect(api.sheetOpen.value).toBe(false);
		expect(api.sheetKey.value).toBeNull();
		expect(api.sheetOpener.value).toBe(bell);
		// 前の中身は、島が縮むあいだ残る
		expect(api.shownKey.value).toBe('a');
		frames(48);
		expect(bell.getAttribute('aria-expanded')).toBe('false');
		frames(3000);
		expect(bell.getAttribute('aria-expanded')).toBe('true');
		expect(bell.getAttribute('aria-label')).toBe('通知を閉じる');
		expect(api.sheetKey.value).toBe('b');
		expect(api.shownKey.value).toBe('b');
		await settle();
		expect(sheetBox().querySelector('.ns-rows .content-b')).not.toBeNull();
		expect(sheetBox().querySelector('.ns-rows .content-a')).toBeNull();
	});

	test('動きを減らす設定では、待たずに次の板を開く', () => {
		state.calm = true;
		mount();
		measure();
		api.openSheet({ key: 'a', label: 'メニュー', opener: btn('menu-btn') });
		frames(500);
		api.openSheet({ key: 'b', label: '通知', opener: btn('bell') });
		expect(api.sheetKey.value).toBe('b');
		expect(btn('menu-btn').getAttribute('aria-expanded')).toBe('false');
		expect(btn('bell').getAttribute('aria-expanded')).toBe('true');
	});

	test('closeSheet(true) は開いたボタンへフォーカスを返す。false でも板の中にフォーカスがあれば返す', async () => {
		mount();
		measure();
		const menu = btn('menu-btn');
		const outside = window.document.createElement('button');
		window.document.body.append(outside);
		api.openSheet({ key: 'a', label: 'メニュー', opener: menu });
		await settle();
		outside.focus();
		api.closeSheet(true);
		expect(window.document.activeElement).toBe(menu);
		expect(menu.getAttribute('aria-expanded')).toBe('false');
		expect(sheetBox().inert).toBe(true);
		expect(sheetBox().classList.contains('on')).toBe(false);
		expect(api.sheetOpen.value).toBe(false);

		frames(3000);
		// 縮みきったら箱を隠し、中身を外す
		expect(sheetBox().hidden).toBe(true);
		expect(api.shownKey.value).toBeNull();
		api.openSheet({ key: 'a', label: 'メニュー', opener: menu });
		await settle();
		outside.focus();
		api.closeSheet(false);
		expect(window.document.activeElement).toBe(outside);

		frames(3000);
		api.openSheet({ key: 'a', label: 'メニュー', opener: menu });
		await settle();
		expect(window.document.activeElement).toBe(sheetBox().querySelector('.first-a'));
		api.closeSheet(false);
		expect(window.document.activeElement).toBe(menu);
	});

	test('Esc（窓のキー）は esc の積み重ねから板を閉じ、開いたボタンへフォーカスを返す。onEscape が true のときは閉じない', async () => {
		const off = listenEsc(window);
		try {
			mount();
			measure();
			const menu = btn('menu-btn');
			let inner = true;
			api.openSheet({ key: 'a', label: 'メニュー', opener: menu, onEscape: () => { if (!inner) return false; inner = false; return true; } });
			expect(escStack.size).toBe(1);
			const esc = (t: EventTarget) => t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			esc(window.document.body);
			expect(api.sheetOpen.value).toBe(true);
			esc(window.document.body);
			expect(api.sheetOpen.value).toBe(false);
			expect(window.document.activeElement).toBe(menu);
			expect(escStack.size).toBe(0);
		} finally {
			off();
		}
	});

	test('板の中で打った Esc は、板が自分で受けて閉じる（窓まで届かない）', async () => {
		const outer = vi.fn();
		window.addEventListener('keydown', outer);
		try {
			mount();
			measure();
			api.openSheet({ key: 'a', label: 'メニュー', opener: btn('menu-btn') });
			await settle();
			sheetBox().querySelector('.first-a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			expect(api.sheetOpen.value).toBe(false);
			expect(window.document.activeElement).toBe(btn('menu-btn'));
			expect(outer).not.toHaveBeenCalled();
		} finally {
			window.removeEventListener('keydown', outer);
		}
	});

	test('外を押したら閉じる。開いたボタンを押したときは閉じない', () => {
		mount();
		measure();
		api.openSheet({ key: 'a', label: 'メニュー', opener: btn('menu-btn') });
		btn('menu-btn').dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(api.sheetOpen.value).toBe(true);
		window.document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(api.sheetOpen.value).toBe(false);
	});

	test('鐘は、鐘の板が開いていれば閉じてフォーカスを返し、ほかでは bell を出す。開いている間の名前は「通知を閉じる」のまま', async () => {
		mount();
		measure();
		const bell = btn('bell');
		bell.click();
		expect(events).toEqual([['bell']]);
		api.openSheet({ key: 'bell', label: '通知', opener: bell });
		state.unread = 3;
		await nextTick();
		expect(bell.getAttribute('aria-label')).toBe('通知を閉じる');
		bell.click();
		expect(api.sheetOpen.value).toBe(false);
		expect(window.document.activeElement).toBe(bell);
		expect(events).toEqual([['bell']]);
		expect(bell.getAttribute('aria-label')).toBe('通知（未読 3 件）');
	});

	test('say は島を測る前は false、測ったあとは true で、頭の下に字を出す', () => {
		mount();
		expect(api.say('音を出します')).toBe(false);
		fireResize();
		expect(api.say('音を出します')).toBe(true);
		const say = host.querySelector('.ni-say')!;
		expect(say.textContent).toBe('音を出します');
		expect(say.classList.contains('on')).toBe(true);
	});

	test('口の外の部品が V_ACTIONS の toast を呼ぶと、島を測ったあとは島に出る（toast は出さない）', () => {
		mount();
		measure();
		outsideActions.toast('名前をコピーしました');
		const say = host.querySelector('.ni-say')!;
		expect(say.textContent).toBe('名前をコピーしました');
		expect(say.classList.contains('on')).toBe(true);
		expect(events).toEqual([]);
	});

	test('島を測る前に V_ACTIONS の toast を呼ぶと、toast を出して受け皿へ回す', () => {
		mount();
		outsideActions.toast('名前をコピーしました');
		expect(events).toEqual([['toast', '名前をコピーしました']]);
		expect(host.querySelector('.ni-say')!.textContent).toBe('');
	});

	test('VChrome が外れたら、V_ACTIONS の toast の中身も外す（呼んでも何もしない）', async () => {
		mount();
		measure();
		expect(registry.removed).toEqual([]);
		ui.chrome = false;
		await nextTick();
		expect(host.querySelector('#v-chrome')).toBeNull();
		expect(registry.removed).toEqual([['toast']]);
		expect(() => outsideActions.toast('名前をコピーしました')).not.toThrow();
		expect(events).toEqual([]);
	});

	test('tuckAway は板を閉じ、浮かぶ通知を鐘へしまう知らせを出す。ページを離れたとき・扉が閉まり始めたときも', () => {
		mount();
		measure();
		const tucked = vi.fn();
		const off = api.onTuck(tucked);
		api.openSheet({ key: 'a', label: 'メニュー', opener: btn('menu-btn') });
		api.tuckAway();
		expect(api.sheetOpen.value).toBe(false);
		expect(tucked).toHaveBeenCalledTimes(2);
		world.events.emit('pageLeave', { uid: 'fire' });
		expect(tucked).toHaveBeenCalledTimes(3);
		world.events.emit('rideStarted', { to: 2, boot: false });
		expect(tucked).toHaveBeenCalledTimes(4);
		off();
		api.tuckAway();
		expect(tucked).toHaveBeenCalledTimes(4);
	});

	test('浮かぶ通知の数（setFloats）があれば島が開き、なくなれば閉じる。胴が出ている間は body が左の縁を返す', () => {
		mount();
		measure();
		expect(api.body).toBeNull();
		api.setFloats({ count: 2, overflow: 0 });
		frames(16);
		expect(island().classList.contains('open')).toBe(true);
		frames(1000);
		expect(api.body).not.toBeNull();
		expect(typeof api.body!.left).toBe('number');
		api.setFloats({ count: 0, overflow: 0 });
		frames(16);
		expect(island().classList.contains('open')).toBe(false);
		frames(3000);
		expect(api.body).toBeNull();
	});

	test('島の輪郭を毎コマ描く（ガラスの clip-path と、縁の 4 つの path）', () => {
		mount();
		measure();
		api.setFloats({ count: 1, overflow: 0 });
		frames(500);
		const glass = island().querySelector<HTMLElement>('.ni-glass')!;
		expect(glass.style.clipPath).toMatch(/^path\(/);
		const d = island().querySelector('.ni-line')!.getAttribute('d');
		expect(d).toMatch(/^M/);
		expect(island().querySelector('.ni-shadow')!.getAttribute('d')).toBe(d);
		expect(island().querySelector('#ni-clip path')!.getAttribute('d')).toBe(d);
		expect(island().querySelector('#ni-out path')!.getAttribute('d')).toBe(d);
	});
});

describe('しばらく操作がないと薄れる（idle-fade.js）', () => {
	test('3 秒操作がないと #v-chrome に idle が付き、触れると外れる', () => {
		mount();
		frames(2900, 100);
		expect(root().classList.contains('idle')).toBe(false);
		frames(200, 100);
		expect(root().classList.contains('idle')).toBe(true);
		window.dispatchEvent(new Event('pointermove'));
		frames(16);
		expect(root().classList.contains('idle')).toBe(false);
	});

	test('島が開いている間・左上の一覧が開いている間・起動の間は薄れない', async () => {
		mount();
		measure();
		api.openSheet({ key: 'a', label: 'メニュー', opener: btn('menu-btn') });
		frames(5000, 100);
		expect(root().classList.contains('idle')).toBe(false);
		api.closeSheet(false);
		frames(4000, 100);
		api.setCapFlag('open', true);
		window.dispatchEvent(new Event('pointermove'));
		frames(5000, 100);
		expect(root().classList.contains('idle')).toBe(false);
		api.setCapFlag('open', false);
		state.booting = true;
		await nextTick();
		frames(5000, 100);
		expect(root().classList.contains('idle')).toBe(false);
		state.booting = false;
		await nextTick();
		frames(3100, 100);
		expect(root().classList.contains('idle')).toBe(true);
	});
});

describe('並びを詰める（chrome.js の fit）', () => {
	const rect = (o: Partial<DOMRect>) => ({ x: 0, y: 0, top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, ...o, toJSON() { return this; } }) as DOMRect;

	test('右上の並びが左上の 1 行目に重なるなら tight（左上も）、さらに足りなければ compact・short・mini', async () => {
		mount();
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		const word = cap().querySelector<HTMLElement>('.lc-floor-word')!;
		// 見えているボタンは砂時計・鐘・音・⋯ の 4 つ（42×4＋8×3＝192）。並びの右は 374
		cluster().getBoundingClientRect = () => rect({ left: 182, right: 374, width: 192 });
		Object.defineProperty(word, 'scrollWidth', { value: 40, configurable: true });
		let rowRight = 100;
		row.getBoundingClientRect = () => rect({ right: rowRight, width: rowRight });
		const flags = (el: HTMLElement) => ['tight', 'compact', 'short', 'mini'].filter(c => el.classList.contains(c));

		measure();
		expect(flags(cluster())).toEqual([]);
		expect(flags(cap())).toEqual([]);

		rowRight = 200;
		measure();
		expect(flags(cluster())).toEqual(['tight']);
		expect(flags(cap())).toEqual(['tight', 'compact', 'short']);

		rowRight = 300;
		fireResize();
		await nextFrame();
		expect(flags(cap())).toEqual(['tight', 'compact', 'short', 'mini']);

		rowRight = 100;
		measure();
		expect(flags(cluster())).toEqual([]);
		expect(flags(cap())).toEqual([]);
	});

	test('横から縦へ回した最初の計算で、階名と顔を畳んだ幅を使う', () => {
		state.announcementsRead = true;
		mount();
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		let right = 828;
		cluster().getBoundingClientRect = () => rect({ right });
		// 横向きのままの幅で計算すると、残り時間の横のボタンが数pxまで縮む。
		row.getBoundingClientRect = () => rect({
			right: root().classList.contains('resizing') && cap().classList.contains('mini') ? 158 : 303,
		});
		const focus = btn('focus-btn');
		focus.classList.add('live');
		focus.getBoundingClientRect = () => rect({ width: 48 });
		measure();
		right = 374;
		measure();
		expect(cluster().style.maxWidth).toBe('202px');
		expect(root().classList.contains('resizing')).toBe(false);
	});

	test('周回中の幅ゼロを採用せず、周回中に画面を回しても庭園に戻る最初の描画に間に合わせる', async () => {
		state.floor = 3;
		state.announcementsRead = true;
		mount();
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		let right = 828;
		let rowRight = 343;
		cluster().getBoundingClientRect = () => rect({ right });
		row.getBoundingClientRect = () => rect({ right: rowRight });
		measure();
		expect(cluster().style.maxWidth).toBe('471px');
		state.viewing = true;
		await nextTick();
		right = 0;
		rowRight = 0;
		measure();
		fireResize();
		await nextFrame();
		expect(cluster().style.maxWidth).toBe('471px');
		right = 304;
		rowRight = 134;
		state.viewing = false;
		await nextTick();
		expect(cluster().style.maxWidth).toBe('156px');
		expect(cluster().style.getPropertyValue('--cap-gap')).toBe('0px');
	});

	test('動きを減らす設定で参加者が一度に戻っても、その場で右のカプセルに幅を割り当て直す', () => {
		state.announcementsRead = true;
		state.calm = true;
		mount();
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		cluster().getBoundingClientRect = () => rect({ right: 304 });
		row.getBoundingClientRect = () => rect({ right: cap().classList.contains('off-fire') ? 96 : 134 });
		api.setCapFlag('off-fire', true);
		measure();
		expect(cluster().style.maxWidth).toBe('194px');
		api.setCapFlag('off-fire', false);
		expect(cluster().style.maxWidth).toBe('156px');
	});

	test('狭い端末では左右のガラスの縁を8px離し、戻る・お知らせ・残り時間・回転に追従する', async () => {
		state.announcementsRead = true;
		mount();
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		let right = 374;
		let rowRight = 161;
		cluster().getBoundingClientRect = () => rect({ right });
		row.getBoundingClientRect = () => rect({ right: rowRight, width: rowRight - 12 });
		const gap = () => cluster().style.getPropertyValue('--cap-gap');
		const checkEdges = () => {
			const max = Number.parseFloat(cluster().style.maxWidth);
			expect(right - max - 5 - (rowRight + 1)).toBeGreaterThanOrEqual(8);
		};
		measure();
		expect(cluster().style.maxWidth).toBe('199px');
		expect(gap()).toBe('2px');
		checkEdges();
		state.away = true;
		await nextTick();
		expect(gap()).toBe('0px');
		checkEdges();
		rowRight = 119.75;
		fireResize();
		await nextFrame();
		expect(gap()).toBe('2px');
		checkEdges();
		const focus = btn('focus-btn');
		focus.classList.add('live');
		focus.getBoundingClientRect = () => rect({ width: 54 });
		fireResize();
		await nextFrame();
		expect(gap()).toBe('0px');
		checkEdges();
		right = 304;
		measure();
		checkEdges();
		right = 804;
		measure();
		expect(gap()).toBe('8px');
		expect(cap().classList.contains('tight')).toBe(false);
	});

	test('見えているボタンの間に細い区切りを置く（伸び縮みする 2 つの区切りは、伸びた分だけ）', () => {
		mount();
		measure();
		const seps = [...cluster().querySelectorAll<HTMLElement>(':scope > .cap-sep')];
		expect(seps.filter(s => !s.hidden)).toHaveLength(5);
		expect(seps.every(s => s.tagName === 'I' && s.getAttribute('aria-hidden') === 'true')).toBe(true);
		// 焚き火へ戻るの右とお知らせの左は、縮んでいる間は見えない
		expect(seps[0].style.opacity).toBe('0.000');
		expect(seps[1].style.opacity).toBe('0.000');
		expect(seps[2].style.opacity).toBe('');
	});
});

describe('右下の ＋（記録する。main.js 1350〜1352・1835 行）', () => {
	const postBtn = () => root().querySelector<HTMLButtonElement>(':scope > button.post-btn');
	const fireFrame = (onFire: number) => world.events.emit('frame', { ...frameOf(16), onFire });

	test('ログインしているとき（canPost）、#v-chrome の直下に絵のボタン「記録する」を出す。押すと post を出す（追加メニューを開け閉めする）', async () => {
		state.canPost = true;
		mount();
		await settle();
		const b = postBtn()!;
		expect(b).not.toBeNull();
		expect(b.type).toBe('button');
		expect([...b.classList].filter(n => !n.startsWith('_'))).toEqual(['glass-btn', 'icon-btn', 'post-btn']);
		expect(b.getAttribute('aria-label')).toBe('記録する');
		expect(b.title).toBe('記録する');
		expect(b.getAttribute('aria-controls')).toBe('add-sheet');
		expect(b.getAttribute('aria-expanded')).toBe('false');
		expect(b.querySelector('i')!.className).toBe('ti ti-plus');
		expect(b.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
		b.click();
		expect(events).toEqual([['post']]);
	});

	test('追加メニューを開いている間（addOpen）は aria-expanded が true（絵が 45° 回って × になる）、名前は「記録メニューを閉じる」（モック ui/add-sheet.js の setOpen）', async () => {
		state.canPost = true;
		mount();
		await settle();
		state.addOpen = true;
		await settle();
		const b = postBtn()!;
		expect(b.getAttribute('aria-expanded')).toBe('true');
		expect(b.getAttribute('aria-label')).toBe('記録メニューを閉じる');
		expect(b.title).toBe('記録メニューを閉じる');
		state.addOpen = false;
		await settle();
		expect(b.getAttribute('aria-expanded')).toBe('false');
		expect(b.getAttribute('aria-label')).toBe('記録する');
	});

	test('焚き火のページ（景色のコマの onFire が 0.5 より上）では on-fire で隠し、ほかのページでは出す', async () => {
		state.canPost = true;
		mount();
		await settle();
		fireFrame(1);
		expect(must(postBtn()).classList.contains('on-fire')).toBe(true);
		fireFrame(0.51);
		expect(must(postBtn()).classList.contains('on-fire')).toBe(true);
		fireFrame(0.5);
		expect(must(postBtn()).classList.contains('on-fire')).toBe(false);
		fireFrame(0);
		expect(must(postBtn()).classList.contains('on-fire')).toBe(false);
		fireFrame(0.8);
		expect(must(postBtn()).classList.contains('on-fire')).toBe(true);
	});

	test('ログインしていなければ出さない', async () => {
		mount();
		await settle();
		expect(postBtn()).toBeNull();
	});

	test('外から追加メニュー（Task 30）とページを並べる画面（Task 29。閉じたら ⋯ へフォーカスを返す）が使えるよう、ボタンを見せる', async () => {
		state.canPost = true;
		const exposed = { value: null as { postButton: HTMLButtonElement | null; menuButton: HTMLButtonElement | null } | null };
		host = window.document.createElement('div');
		window.document.body.append(host);
		world = { events: createEmitter<VWorldEvents>() };
		app = createApp({ render: () => h(VChrome, { ref: (r: unknown) => { exposed.value = r as typeof exposed.value; }, canPost: true }) });
		app.provide(V_WORLD, world as never);
		app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
		app.mount(host);
		await settle();
		expect(exposed.value!.postButton).toBe(postBtn());
		expect(exposed.value!.menuButton).toBe(btn('menu-btn'));
	});

	describe('PC では今のページの板のすぐ右へ（利用者の頼み。post-place.ts）', () => {
		// 板（.gpage）は景色が置く。world.pageHost(uid) は板の中身を返し、その祖先の .gpage の画面の上の四角から位置を決める
		let box: HTMLElement;
		let boxRect: { left: number; right: number; top: number; bottom: number };
		const place = (r: typeof boxRect) => {
			boxRect = r;
			box.getBoundingClientRect = () => ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON: () => r }) as DOMRect;
		};

		async function mountWithBoard() {
			state.canPost = true;
			mount();
			await settle();
			box = window.document.createElement('div');
			box.className = 'gpage';
			const content = window.document.createElement('div');
			box.append(content);
			window.document.body.append(box);
			(world as unknown as { pageHost: (uid: string) => HTMLElement | null }).pageHost = uid => (uid === 'p1' ? content : null);
			place({ left: 200, right: 700, top: 60, bottom: 640 });
		}

		const settled = (uid = 'p1') => { world.events.emit('pageSettled', { uid }); frames(32); };

		test('板が止まったら、＋ を板の右の縁のすぐ外（16px）に、板の下の端にそろえて置く（--post-left・--post-bottom）', async () => {
			await mountWithBoard();
			expect(root().hasAttribute('data-post-placed')).toBe(false);
			settled();
			expect(root().hasAttribute('data-post-placed')).toBe(true);
			expect(root().style.getPropertyValue('--post-left')).toBe('716px');
			expect(root().style.getPropertyValue('--post-bottom')).toBe(`${window.innerHeight - 640}px`);
		});

		test('入りきらない窓（板の右＋16＋54＋右の余白 16 が窓の幅を超える）では印を付けず、今どおり右下の角のまま', async () => {
			await mountWithBoard();
			place({ left: 20, right: window.innerWidth - 80, top: 60, bottom: 640 });
			settled();
			expect(root().hasAttribute('data-post-placed')).toBe(false);
			expect(root().style.getPropertyValue('--post-left')).toBe('');
		});

		test('窓の大きさが変わったら置き直す。入りきらなくなったら角へ戻す', async () => {
			await mountWithBoard();
			settled();
			place({ left: 300, right: 800, top: 60, bottom: 600 });
			measure();
			frames(32);
			expect(root().style.getPropertyValue('--post-left')).toBe('816px');
			place({ left: 20, right: window.innerWidth - 10, top: 60, bottom: 600 });
			measure();
			frames(32);
			expect(root().hasAttribute('data-post-placed')).toBe(false);
		});

		test('ページを替えたとき：回っている間は前の位置のまま、新しいページで止まったら置き直す', async () => {
			await mountWithBoard();
			settled();
			world.events.emit('pageLeave', { uid: 'p1' });
			place({ left: 100, right: 500, top: 60, bottom: 500 });
			frames(64);
			expect(root().style.getPropertyValue('--post-left')).toBe('716px');
			settled();
			expect(root().style.getPropertyValue('--post-left')).toBe('516px');
			expect(root().style.getPropertyValue('--post-bottom')).toBe(`${window.innerHeight - 500}px`);
		});

		test('板がないページ（焚き火・書斎。pageHost が null）では何も変えない', async () => {
			await mountWithBoard();
			settled();
			settled('fire');
			expect(root().style.getPropertyValue('--post-left')).toBe('716px');
		});

		test('隠す・上げる・しまう・焚き火で隠すの今の振る舞いは、そのまま（class は位置の印と関係なく付く）', async () => {
			await mountWithBoard();
			settled();
			world.events.emit('frame', { ...frameOf(16), onFire: 1 });
			expect(must(postBtn()).classList.contains('on-fire')).toBe(true);
			world.events.emit('frame', { ...frameOf(16), onFire: 0 });
			expect(must(postBtn()).classList.contains('on-fire')).toBe(false);
		});

		test('CSS：印があるときだけ左と下で置き、上げる印（raised）の高さは今どおり。bottom と同じ時間と曲線で動く', () => {
			const src = readFileSync(resolve(__dirname, 'VChrome.vue'), 'utf8');
			expect(src).toContain('.chrome[data-post-placed] > .post-btn { right: auto; left: var(--post-left); transition: left .35s cubic-bezier(.2,.8,.2,1), bottom .35s cubic-bezier(.2,.8,.2,1), opacity .6s ease, transform .45s cubic-bezier(.2,.8,.2,1); }');
			expect(src).toContain('.chrome[data-post-placed] > .post-btn:not(.raised) { bottom: var(--post-bottom); }');
		});
	});

	test('CSS の値・時間・イージングはモックのまま（693〜697・721・930〜933・949・476 行）', () => {
		const src = readFileSync(resolve(__dirname, 'VChrome.vue'), 'utf8');
		expect(src).toContain('.post-btn { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px); width: 54px !important; height: 54px !important; background: linear-gradient(180deg, color-mix(in srgb, var(--theme-accent) 40%, transparent), color-mix(in srgb, var(--theme-accent) 22%, transparent)) !important; border-color: color-mix(in srgb, var(--theme-accent) 60%, transparent) !important; box-shadow: 0 0 22px color-mix(in srgb, var(--theme-accent) 32%, transparent), inset 0 1px 0 rgba(255,255,255,.3); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }');
		expect(src).toContain('.post-btn :global(.ti) { font-size: 24px !important; }');
		expect(src).toContain('.post-btn.raised { bottom: calc(max(14px, env(safe-area-inset-bottom)) + 136px); }');
		expect(src).toContain('.post-btn { transition: bottom .35s cubic-bezier(.2,.8,.2,1), opacity .6s ease, transform .45s cubic-bezier(.2,.8,.2,1); }');
		expect(src).toContain('.post-btn.tucked, .post-btn.on-fire { opacity: 0; transform: scale(.6); pointer-events: none; }');
		expect(src).toContain('.chrome > .post-btn { z-index: 4; }');
		expect(src).toContain('.post-btn :global(.ti) { transition: transform .22s cubic-bezier(.2,0,0,1); }');
		expect(src).toContain('.post-btn[aria-expanded="true"] :global(.ti) { transform: rotate(45deg); }');
		expect(src).toContain(':global(html.no-blur) .post-btn { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }');
		// 右上の並びはいつも joined。ボタンのぼかしは blur(0px) でなく none にする（何も変えない値でも、ボタンごとに合成の面が毎コマ残る。2026-12-10）
		expect(src).toContain('.top-right.joined :global(.icon-btn) { background: transparent; border-color: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }');
		expect(src).not.toMatch(/backdrop-filter: blur\(0px\)/);
		// 何もしていない間・まわりを隠している間（722・951〜955 行）
		expect(src).toContain('.chrome.idle > :global(.post-btn) { opacity: 0; pointer-events: none; }');
		expect(src).toContain(':global(html.chrome-hidden) .chrome > :global(.post-btn),');
		expect(src).toContain(':global(html.chrome-quick) .chrome > :global(.post-btn),');
		// 動きを減らす設定（949 行。.morph と階の札の絵と同じ規則）
		expect(src).toContain('.post-btn :global(.ti), :where(.top-right) :global(.morph) > :global(.ti), .lc-floor-ic > :global(.ti) { transition: opacity .15s; }');
	});
});
