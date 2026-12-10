/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 板の中身の置き場（設計 6.5.1）。景色が作る板の入れ物（world.pageHost）へ、ページの種類ごとの中身を Teleport で描く。
// 初めて近づく（pageNear）までは描かない。輪から外れたら片付け、輪にある間は描いたまま残す（止まっていない板は active=false で inert）。
// 種類ごとの中身は表（kind → 部品）で決める。タイムライン（Task 26）は VTimelinePage、お気に入り（Task 27）は VFavoritesPage。
// 臨時のページ（Task 28）は、写しのない画面なら VTempPage（輪の app の道筋を描く）、写しのあるアプリならアプリの板の中身。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, shallowRef } from 'vue';
import { V_ACTIONS, V_WORLD, createVActions } from '../inject.js';
import { createEmitter } from '../world-events.js';
import VPageHost from './VPageHost.vue';
import type { App } from 'vue';
import type { VFloor, VRingEntry, VWorld, VWorldEvents } from '../world-types.js';

type PageRecord = { props: Record<string, unknown>; attrs: Record<string, unknown>; el: () => HTMLElement; emit: (ev: string, arg?: unknown) => void; unmounted: boolean; backs?: number; creates?: string[][] };

const mocks = vi.hoisted(() => ({ pages: [] as PageRecord[] }));

// アプリの板の中身の代わりに、受け取った値を記録する
vi.mock('./VGlassPage.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount, getCurrentInstance } = await import('vue');
	return { default: defineComponent({
		name: 'VGlassPage',
		props: ['uid', 'kind', 'portrait', 'active'],
		emits: ['exit', 'moved'],
		setup(props, { emit, attrs, expose }) {
			const inst = getCurrentInstance()!;
			const rec: PageRecord = { props, attrs, el: () => inst.proxy!.$el as HTMLElement, emit: ev => (emit as (name: string) => void)(ev), unmounted: false, backs: 0, creates: [] };
			mocks.pages.push(rec);
			// 戻るの口（本物は VAppPane の中で移った道筋の履歴で答える）と、作成の口（本物は VAppPane の create）
			expose({ canGoBack: () => true, goBack: () => { rec.backs = (rec.backs ?? 0) + 1; }, create: (app: string, kind: string) => { rec.creates!.push([app, kind]); } });
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => el('div', { class: 'glass-page-stub', 'data-uid': props.uid });
		},
	}) };
});
// タイムラインのページの中身の代わりに、受け取った値を記録する（中身は VTimelinePage.test.ts で確かめる）
vi.mock('./VTimelinePage.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount, getCurrentInstance } = await import('vue');
	return { default: defineComponent({
		name: 'VTimelinePage',
		props: ['uid', 'floor', 'tl', 'portrait', 'active'],
		emits: ['exit', 'ringEntry'],
		setup(props, { emit, attrs }) {
			const inst = getCurrentInstance()!;
			const rec: PageRecord = { props, attrs, el: () => inst.proxy!.$el as HTMLElement, emit: (ev, arg) => (emit as (e: string, a?: unknown) => void)(ev, arg), unmounted: false };
			mocks.pages.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => el('div', { class: 'timeline-page-stub', 'data-uid': props.uid });
		},
	}) };
});

// お気に入りのページの中身の代わりに、受け取った値を記録する（中身は VFavoritesPage.test.ts で確かめる）
vi.mock('./VFavoritesPage.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount, getCurrentInstance } = await import('vue');
	return { default: defineComponent({
		name: 'VFavoritesPage',
		props: ['cards', 'portrait', 'active'],
		emits: ['exit', 'ringEntry'],
		setup(props, { emit, attrs }) {
			const inst = getCurrentInstance()!;
			const rec: PageRecord = { props, attrs, el: () => inst.proxy!.$el as HTMLElement, emit: (ev, arg) => (emit as (e: string, a?: unknown) => void)(ev, arg), unmounted: false };
			mocks.pages.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => el('div', { class: 'favorites-page-stub' });
		},
	}) };
});

// 臨時のページ（写しのない画面）の中身の代わりに、受け取った値を記録する（中身は VTempPage.test.ts で確かめる）
vi.mock('./VTempPage.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount, getCurrentInstance } = await import('vue');
	return { default: defineComponent({
		name: 'VTempPage',
		props: ['uid', 'path', 'portrait'],
		emits: ['route', 'ringEntry', 'moved'],
		setup(props, { emit, attrs, expose }) {
			const inst = getCurrentInstance()!;
			const rec: PageRecord = { props, attrs, el: () => inst.proxy!.$el as HTMLElement, emit: (ev, arg) => (emit as (name: string, a?: unknown) => void)(ev, arg), unmounted: false, backs: 0 };
			mocks.pages.push(rec);
			// 戻るの口（本物は自分の道筋の履歴で答える）
			expose({ canGoBack: () => true, goBack: () => { rec.backs = (rec.backs ?? 0) + 1; } });
			onBeforeUnmount(() => { rec.unmounted = true; });
			return () => el('div', { class: 'temp-page-stub', 'data-uid': props.uid });
		},
	}) };
});

const RING: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'cal', kind: 'cal' },
	{ uid: 'hatady', kind: 'hatady' },
	{ uid: 'tl-1', kind: 'timeline', tl: 'local' },
	{ uid: 'fav', kind: 'favorites' },
	{ uid: 'tmp-1', kind: 'app', temp: true, app: '/my/drive', name: 'ドライブ' },
	{ uid: 'tmp-2', kind: 'todo', temp: true, from: 'cal' },
	{ uid: 'notifications', kind: 'notifications' },
];

const state = reactive({ ring: [...RING] as VRingEntry[], portrait: false, floor: 1 as VFloor });
const goToPage = vi.fn();
/** 中身が出した輪の項目の書き換え（ringEntry） */
const ringEntries: Array<[string, Partial<VRingEntry>]> = [];
/** 臨時のページの中で移った道筋（route） */
const routes: Array<[string, string]> = [];
/** 板の中で進んだ知らせ（moved）の uid */
const moved: string[] = [];
/** VPageHost の外への口（navOf） */
const pageHost = shallowRef<InstanceType<typeof VPageHost> | null>(null);
let app: App | undefined;
let root: HTMLElement;
let world: { events: ReturnType<typeof createEmitter<VWorldEvents>>; pageHost: ReturnType<typeof vi.fn> };
/** 景色が作る板の入れ物（焚き火・書斎にはない） */
let hosts: Record<string, HTMLElement>;

function mount() {
	hosts = {};
	for (const e of RING) {
		if (e.kind === 'fire' || e.kind === 'study') continue;
		const el = window.document.createElement('div');
		el.className = 'v-page-host';
		window.document.body.append(el);
		hosts[e.uid] = el;
	}
	world = {
		events: createEmitter<VWorldEvents>(),
		// 輪にないページの入れ物は null（world.js の pageHost と同じ）
		pageHost: vi.fn((uid: string) => (state.ring.some(e => e.uid === uid) ? hosts[uid] ?? null : null)),
	};
	root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(VPageHost, {
		ref: pageHost,
		ring: state.ring,
		floor: state.floor,
		portrait: state.portrait,
		onRingEntry: (uid: string, patch: Partial<VRingEntry>) => ringEntries.push([uid, patch]),
		onRoute: (uid: string, path: string) => routes.push([uid, path]),
		onMoved: (uid: string) => moved.push(uid),
	}) });
	app.provide(V_WORLD, world as unknown as VWorld);
	app.provide(V_ACTIONS, createVActions({ goToPage }));
	app.mount(root);
}

const near = async (uid: string) => {
	world.events.emit('pageNear', { uid, near: true });
	await nextTick();
};
const live = () => mocks.pages.filter(p => !p.unmounted);
const pageOf = (uid: string) => live().find(p => p.props.uid === uid);

beforeEach(() => {
	mocks.pages.length = 0;
	state.ring = [...RING];
	state.portrait = false;
	state.floor = 1;
	goToPage.mockClear();
	ringEntries.length = 0;
	routes.length = 0;
	moved.length = 0;
	pageHost.value = null;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	root.remove();
	for (const el of Object.values(hosts)) el.remove();
});

describe('VPageHost：描き始める時機', () => {
	test('近づく（pageNear）までは、どの板にも描かない', async () => {
		mount();
		await nextTick();
		expect(mocks.pages).toHaveLength(0);
		for (const el of Object.values(hosts)) expect(el.childElementCount).toBe(0);
		expect(root.querySelector('.glass-page-stub')).toBeNull();
	});

	test('近づいたら、その板の入れ物（pageHost）へ Teleport で描く', async () => {
		mount();
		await near('cal');
		expect(world.pageHost).toHaveBeenCalledWith('cal');
		expect(live()).toHaveLength(1);
		const p = pageOf('cal')!;
		expect(p.props).toMatchObject({ uid: 'cal', kind: 'cal', portrait: false, active: false });
		expect(hosts.cal.querySelector('.glass-page-stub')).not.toBeNull();
		expect(root.querySelector('.glass-page-stub')).toBeNull();
		// ほかの板には描かない
		expect(hosts.hatady.childElementCount).toBe(0);
	});

	test('Hatady・HataFeed・通知など、アプリの板の種類はどれもアプリの板の中身', async () => {
		mount();
		await near('hatady');
		await near('notifications');
		expect(pageOf('hatady')!.props.kind).toBe('hatady');
		expect(pageOf('notifications')!.props.kind).toBe('notifications');
		expect(hosts.notifications.querySelector('.glass-page-stub')).not.toBeNull();
	});

	test('焚き火・入れ物のない板・輪にないページは描かない', async () => {
		mount();
		await near('fire');
		await near('nowhere');
		expect(mocks.pages).toHaveLength(0);
	});
});

describe('VPageHost：臨時のページ（Task 28）', () => {
	test('写しのない画面の臨時のページには VTempPage を描き、uid・道筋（輪の app）・縦横を渡す。止まるまでは inert', async () => {
		mount();
		await near('tmp-1');
		const p = pageOf('tmp-1')!;
		expect(hosts['tmp-1'].querySelector('.temp-page-stub')).not.toBeNull();
		expect(p.props).toMatchObject({ uid: 'tmp-1', path: '/my/drive', portrait: false });
		expect(p.el().inert).toBe(true);
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		await nextTick();
		expect(p.el().inert).toBe(false);
		state.portrait = true;
		await nextTick();
		expect(p.props.portrait).toBe(true);
	});

	test('写しのあるアプリの臨時のページは、アプリの板の中身（種類の板と同じ）', async () => {
		mount();
		await near('tmp-2');
		const p = pageOf('tmp-2')!;
		expect(hosts['tmp-2'].querySelector('.glass-page-stub')).not.toBeNull();
		expect(p.props).toMatchObject({ uid: 'tmp-2', kind: 'todo', portrait: false, active: false });
	});

	test('中で移った道筋（route）と、中の画面の題（ringEntry の name）を、その板の uid を付けて外へ出す', async () => {
		mount();
		await near('tmp-1');
		pageOf('tmp-1')!.emit('route', '/my/drive/folder/f1');
		pageOf('tmp-1')!.emit('ringEntry', { name: 'ドライブ' });
		expect(routes).toEqual([['tmp-1', '/my/drive/folder/f1']]);
		expect(ringEntries).toEqual([['tmp-1', { name: 'ドライブ' }]]);
	});

	test('名前が替わっても作り直さない', async () => {
		mount();
		await near('tmp-1');
		const first = pageOf('tmp-1')!;
		state.ring = RING.map(e => (e.uid === 'tmp-1' ? { ...e, name: 'マイドライブ' } : e));
		await nextTick();
		expect(first.unmounted).toBe(false);
		expect(mocks.pages).toHaveLength(1);
	});
});

describe('VPageHost：板の戻るの口と、板の中で進んだ知らせ（Task 28b。use-v-history が使う）', () => {
	test('描いた臨時のページ・アプリの板の口を uid で引ける（navOf）。タイムライン・お気に入り・まだ描いていない板・輪から外れた板は null', async () => {
		mount();
		await near('tmp-1');
		await near('cal');
		await near('tl-1');
		await near('fav');
		const temp = pageHost.value?.navOf('tmp-1');
		expect(temp?.canGoBack()).toBe(true);
		temp?.goBack();
		expect(pageOf('tmp-1')?.backs).toBe(1);
		pageHost.value?.navOf('cal')?.goBack();
		expect(pageOf('cal')?.backs).toBe(1);
		expect(pageHost.value?.navOf('tl-1')).toBeNull();
		expect(pageHost.value?.navOf('fav')).toBeNull();
		expect(pageHost.value?.navOf('hatady')).toBeNull();
		state.ring = RING.filter(x => x.uid !== 'cal');
		await nextTick();
		expect(pageHost.value?.navOf('cal')).toBeNull();
		expect(pageHost.value?.navOf('tmp-1')).not.toBeNull();
	});

	test('アプリの板の作成の口を uid で引ける（createOf。＋ の追加メニューが使う）。口のない臨時のページ・タイムライン・まだ描いていない板・輪から外れた板は null', async () => {
		mount();
		await near('tmp-1');
		await near('cal');
		await near('tl-1');
		pageHost.value?.createOf('cal')?.('hatask', 'event');
		expect(pageOf('cal')?.creates).toEqual([['hatask', 'event']]);
		expect(pageHost.value?.createOf('tmp-1')).toBeNull();
		expect(pageHost.value?.createOf('tl-1')).toBeNull();
		expect(pageHost.value?.createOf('hatady')).toBeNull();
		state.ring = RING.filter(x => x.uid !== 'cal');
		await nextTick();
		expect(pageHost.value?.createOf('cal')).toBeNull();
	});

	test('板の中で進んだ（moved）ら、その板の uid を付けて外へ出す', async () => {
		mount();
		await near('tmp-1');
		await near('cal');
		pageOf('tmp-1')?.emit('moved');
		pageOf('cal')?.emit('moved');
		expect(moved).toEqual(['tmp-1', 'cal']);
	});
});

describe('VPageHost：お気に入りのページ（Task 27）', () => {
	const favPage = () => live().find(p => p.el().classList.contains('favorites-page-stub'));

	test('お気に入りの板には VFavoritesPage を描き、輪の cards・縦横・active を渡す', async () => {
		state.ring = RING.map(e => (e.uid === 'fav' ? { ...e, cards: ['todo', 'stats'] } : e));
		mount();
		await near('fav');
		const p = favPage()!;
		expect(hosts.fav.querySelector('.favorites-page-stub')).not.toBeNull();
		expect(p.props).toMatchObject({ cards: ['todo', 'stats'], portrait: false, active: false });
		expect(p.el().inert).toBe(true);
		world.events.emit('pageSettled', { uid: 'fav' });
		await nextTick();
		expect(p.props.active).toBe(true);
		expect(p.el().inert).toBe(false);
		// cards のない項目は null（既定の 4 枚）
		state.ring = [...RING];
		await nextTick();
		expect(p.props.cards).toBeNull();
		expect(mocks.pages).toHaveLength(1);
	});

	test('選んだカードの並び（ringEntry の cards）を、その板の uid を付けて外へ出す', async () => {
		mount();
		await near('fav');
		favPage()!.emit('ringEntry', { cards: ['meal'] });
		expect(ringEntries).toEqual([['fav', { cards: ['meal'] }]]);
	});
});

describe('VPageHost：タイムラインのページ（Task 26）', () => {
	test('タイムラインの板には VTimelinePage を描き、uid・階・輪の tl・縦横・active を渡す', async () => {
		mount();
		await near('tl-1');
		const p = pageOf('tl-1')!;
		expect(p.props).toMatchObject({ uid: 'tl-1', floor: 1, tl: 'local', portrait: false, active: false });
		expect(hosts['tl-1'].querySelector('.timeline-page-stub')).not.toBeNull();
		expect(p.el().inert).toBe(true);
		world.events.emit('pageSettled', { uid: 'tl-1' });
		await nextTick();
		expect(p.props.active).toBe(true);
		expect(p.el().inert).toBe(false);
	});

	test('輪の tl・階が変わったら渡し直す（作り直さない）', async () => {
		mount();
		await near('tl-1');
		state.ring = RING.map(e => (e.uid === 'tl-1' ? { ...e, tl: 'home' } : e));
		state.floor = 2;
		await nextTick();
		expect(pageOf('tl-1')!.props).toMatchObject({ tl: 'home', floor: 2 });
		expect(mocks.pages).toHaveLength(1);
	});

	test('中身が輪の項目の書き換え（ringEntry）を出したら、その板の uid を付けて外へ出す', async () => {
		mount();
		await near('tl-1');
		pageOf('tl-1')!.emit('ringEntry', { tl: 'global' });
		expect(ringEntries).toEqual([['tl-1', { tl: 'global' }]]);
	});
});

describe('VPageHost：止まった板と離れた板', () => {
	test('止まった板だけ active で、ほかは inert（押せない・フォーカスを取らない）', async () => {
		mount();
		await near('cal');
		await near('hatady');
		expect(pageOf('cal')?.el().inert).toBe(true);
		world.events.emit('pageSettled', { uid: 'cal' });
		await nextTick();
		expect(pageOf('cal')?.props.active).toBe(true);
		expect(pageOf('cal')?.el().inert).toBe(false);
		expect(pageOf('hatady')!.props.active).toBe(false);
		expect(pageOf('hatady')!.el().inert).toBe(true);
	});

	test('離れたら（pageLeave）active をやめ、描いたまま残す', async () => {
		mount();
		await near('cal');
		world.events.emit('pageSettled', { uid: 'cal' });
		await nextTick();
		const first = pageOf('cal')!;
		world.events.emit('pageLeave', { uid: 'cal' });
		await nextTick();
		expect(first.unmounted).toBe(false);
		expect(first.props.active).toBe(false);
		expect(first.el().inert).toBe(true);
		expect(hosts.cal.querySelector('.glass-page-stub')).not.toBeNull();
		// 戻ってきても作り直さない
		world.events.emit('pageSettled', { uid: 'cal' });
		await nextTick();
		expect(mocks.pages).toHaveLength(1);
		expect(first.props.active).toBe(true);
	});

	test('焚き火で止まっている間（起動のときも）、アプリの板はどれも inert', async () => {
		mount();
		world.events.emit('pageSettled', { uid: 'fire' });
		await near('cal');
		await near('hatady');
		for (const p of live()) {
			expect(p.props.active).toBe(false);
			expect(p.el().inert).toBe(true);
		}
	});

	test('輪から外れた板は片付け、また足されたら、近づいたときに描き直す', async () => {
		mount();
		await near('cal');
		await near('hatady');
		const cal = pageOf('cal')!;
		state.ring = RING.filter(e => e.uid !== 'cal');
		await nextTick();
		expect(cal.unmounted).toBe(true);
		expect(hosts.cal.childElementCount).toBe(0);
		expect(pageOf('hatady')).toBeDefined();
		state.ring = [...RING];
		await nextTick();
		expect(pageOf('cal')).toBeUndefined();
		await near('cal');
		expect(pageOf('cal')).toBeDefined();
		expect(pageOf('cal')).not.toBe(cal);
	});
});

describe('VPageHost：縦横と出口', () => {
	test('縦長か横長かを、描いた板に渡す', async () => {
		mount();
		await near('hatady');
		expect(pageOf('hatady')!.props.portrait).toBe(false);
		state.portrait = true;
		await nextTick();
		expect(pageOf('hatady')!.props.portrait).toBe(true);
		expect(mocks.pages).toHaveLength(1);
	});

	test('板の中身が exit を出したら、その階の先頭のページ（焚き火）へ回る', async () => {
		mount();
		await near('hatady');
		pageOf('hatady')!.emit('exit');
		expect(goToPage).toHaveBeenCalledWith('fire');
	});

	test('外したら知らせを聞くのをやめる', async () => {
		mount();
		app!.unmount();
		app = undefined;
		world.events.emit('pageNear', { uid: 'cal', near: true });
		await nextTick();
		expect(mocks.pages).toHaveLength(0);
	});
});

describe('VPageHost：板の CSS（モック index.html 468〜493 行。板と入れ物は景色が作るので素の名前に当てる）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VPageHost.vue'), 'utf8');

	test('板（.gpage）：枠なし・すりガラスの地とやわらかい影・字の大きさ（縦長は 36px）', () => {
		expect(src).toContain('--edge: #ffd9a8;');
		expect(src).toMatch(/border-radius: 40px;[\s\S]*?border: 0;[\s\S]*?box-shadow: 0 40px 90px rgba\(0,0,0,\.28\);[\s\S]*?font-size: 26px;/);
		expect(src).toContain('backdrop-filter: blur(22px) saturate(1.5);');
		expect(src).toMatch(/:global\(\.gpage\.portrait\) \{ font-size: 36px; \}/);
		expect(src).toMatch(/:global\(\.gpage\.gp-far\) \{ -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; \}/);
	});

	test('中身の入れ物：.gp-inner・.gp-snap と、写しの板の景色の入れ物（モックの .snap-host）の読みやすさの変数を止める値', () => {
		expect(src).toMatch(/:global\(\.gp-inner\) \{ position: absolute; inset: 0; padding: 40px 46px; overflow: hidden; display: flex; flex-direction: column; transition: opacity \.3s ease, filter \.3s ease; \}/);
		expect(src).toMatch(/:global\(\.gp-inner\.gp-empty\) \{ opacity: 0; filter: blur\(6px\); transition-duration: \.12s; \}/);
		expect(src).toMatch(/:global\(\.gp-inner\.gp-snap\) \{ padding: 0; display: block; border-radius: inherit; \}/);
		expect(src).toMatch(/:global\(\.gp-inner\.gp-snap\.gp-empty\) \{ filter: none; \}/);
		expect(src).toMatch(/:global\(\.gp-snap > \.v-page-host\) \{ position: absolute; inset: 0; overflow: hidden; border-radius: inherit; \}/);
		expect(src).toContain('--rd-sheen: 1; --rd-dim: .85; --rd-dark: 0; --rd-dark-top: 0; --rd-dark-mid: 0; --rd-dark-bot: 0; --rd-shadow: 0; --ink-dim: rgba(244, 239, 232, .85);');
	});

	test('タイムラインの板の入れ物は箱を作らない（モックと同じく、.tl が .gp-inner の縦の並びにじかに入る）', () => {
		expect(src).toMatch(/:global\(\.gp-inner > \.v-page-host\[data-v-page="timeline"\]\) \{ display: contents; \}/);
	});

	test('臨時のページの [拡大｜×] のカプセル（2026-12-09 利用者の頼み。丸い × は大きすぎた）', () => {
		// カプセルの中のボタンは glass-btn・icon-btn の地に重ね、地を消す（上のナビのカプセルの中のボタンと同じ）
		expect(src).toMatch(/:global\(\.gp-ctrl\) :global\(\.glass-btn\) \{\s*@include g\.glass-btn;\s*@include g\.icon-btn;\s*\}/);
		expect(src).toContain(':global(.gpage) :global(.gp-ctrl) :global(.glass-btn) { width: calc(42px / var(--gp-k, 1)); height: calc(42px / var(--gp-k, 1)); background: transparent; border-color: transparent; }');
		// 画面の上で上のナビのカプセルと同じ高さ 52px・すき間 14px。板の外の上の真ん中（切れず、押せる。.gpage は切り取らない）
		expect(src).toContain('--gp-c-h: calc(52px / var(--gp-k, 1));');
		expect(src).toContain('--gp-c-gap: calc(14px / var(--gp-k, 1));');
		expect(src).toContain('top: calc(-1 * (var(--gp-c-h) + var(--gp-c-gap)));');
		// 幅 768px 未満（スマホ・縦長の窓）は、板の外の下の真ん中
		expect(src).toMatch(/@media \(max-width: 767px\) \{\s*:global\(\.gpage\) :global\(\.gp-ctrl\) \{ top: auto; bottom: calc\(-1 \* \(var\(--gp-c-h\) \+ var\(--gp-c-gap\)\)\); \}\s*\}/);
		expect(src).not.toMatch(/\.gpage\)[^{]*\{[^}]*overflow: hidden/);
		// 上のナビの段に出したときは、板の外のものを隠す（.glass-pages の入れ子の外。下の「組み上げた CSS」の試しで当たることも見る）
		expect(src).toContain(':global(#v-css3d[data-temp-ctrl-up] .gp-ctrl) { display: none; }');
		// 板の上のガラスのボタンは暗くしない（モック 90 行）
		expect(src).toContain(':global(.gpage) :global(.glass-btn) { --rd-dark-btn: 0; }');
	});

	test('写しのない画面の臨時のページの入れ物は板いっぱい（中は VDarkGlass が板の大きさに組む）', () => {
		expect(src).toMatch(/:global\(\.gp-inner > \.v-page-host\[data-v-page="app"\]\) \{ position: absolute; inset: 0; overflow: hidden; border-radius: inherit; \}/);
	});
});

// 2026-12-10 利用者の指摘「臨時ウィンドウの閉じる・拡大のボタンが 2 つ重なって出る」：隠す決まりを .glass-pages の入れ子の中に書いていたので、
// 組み上がると「.glass-pages の中の #v-css3d」になり、どこにも当たらなかった（#v-css3d は .glass-pages の親）。
// 字を探すだけの試しでは見逃したので、組み上げた CSS を本物と同じ入れ物の並び（#v-css3d > .glass-pages > .gpage > .gp-ctrl）に当てて確かめる
describe('board capsule is hidden while the capsule is in the top nav row (compiled CSS on the real nesting)', () => {
	async function compiledCss() {
		const { compileStyleAsync, parse } = await import('@vue/compiler-sfc');
		const file = resolve(process.cwd(), 'src/ui/virtual/chrome/VPageHost.vue');
		const { descriptor } = parse(readFileSync(file, 'utf8'));
		const style = descriptor.styles.find(st => st.module)!;
		const out = await compileStyleAsync({ source: style.content, filename: file, id: 'data-v-capsule-test', scoped: false, modules: true, preprocessLang: 'scss' });
		expect(out.errors).toEqual([]);
		return out.code;
	}

	function mount(css: string, up: boolean) {
		const styleEl = document.createElement('style');
		styleEl.textContent = css;
		document.head.appendChild(styleEl);
		const root = document.createElement('div');
		root.id = 'v-css3d';
		if (up) root.setAttribute('data-temp-ctrl-up', 'true');
		root.innerHTML = '<div class="glass-pages"><div class="gpage gp-temp"><div class="gp-ctrl" role="group"></div></div></div>';
		document.body.appendChild(root);
		return { ctrl: root.querySelector('.gp-ctrl') as HTMLElement, done: () => { root.remove(); styleEl.remove(); } };
	}

	test('with data-temp-ctrl-up on #v-css3d the board capsule is display:none, without it the capsule shows (flex)', async () => {
		const css = await compiledCss();
		const up = mount(css, true);
		try {
			expect(getComputedStyle(up.ctrl).display).toBe('none');
		} finally { up.done(); }
		const down = mount(css, false);
		try {
			expect(getComputedStyle(down.ctrl).display).toBe('flex');
		} finally { down.done(); }
	});

	test('no rule inside the .glass-pages nesting names #v-css3d (it is the parent of .glass-pages, so such a rule never matches)', async () => {
		const css = await compiledCss();
		const bad = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.split('{')[0].trim()).filter(sel => /\.glass-pages[^,]*#v-css3d/.test(sel));
		expect(bad).toEqual([]);
	});
});

describe('the board does not make the real screen inside restyle every frame (compiled CSS, 2026-12-10)', () => {
	async function compiledCss() {
		const { compileStyleAsync, parse } = await import('@vue/compiler-sfc');
		const file = resolve(process.cwd(), 'src/ui/virtual/chrome/VPageHost.vue');
		const { descriptor } = parse(readFileSync(file, 'utf8'));
		const style = descriptor.styles.find(st => st.module)!;
		const out = await compileStyleAsync({ source: style.content, filename: file, id: 'data-v-board-test', scoped: false, modules: true, preprocessLang: 'scss' });
		expect(out.errors).toEqual([]);
		return out.code;
	}

	function mount(css: string, inner: string) {
		const styleEl = document.createElement('style');
		styleEl.textContent = css;
		document.head.appendChild(styleEl);
		const root = document.createElement('div');
		root.className = 'glass-pages';
		root.innerHTML = `<div class="gpage glass3d" style="--rd-shadow: 1">${inner}</div>`;
		document.body.appendChild(root);
		return { root, done: () => { root.remove(); styleEl.remove(); } };
	}

	test('the readability text-shadow of the board stops at the real-screen container (snap boards and the temp page), so writing --rd-shadow does not reach the screen inside', async () => {
		const css = await compiledCss();
		const m = mount(css, '<div class="gp-inner gp-snap"><div class="v-page-host"><p class="snap-text">a</p></div></div><div class="gp-inner"><div class="v-page-host" data-v-page="app"><p class="app-text">b</p></div></div>');
		try {
			const board = m.root.querySelector('.gpage') as HTMLElement;
			expect(getComputedStyle(board).textShadow).not.toBe('none');
			expect(getComputedStyle(board).textShadow).not.toBe('');
			for (const sel of ['.gp-snap > .v-page-host', '.snap-text', '[data-v-page="app"]', '.app-text']) {
				expect(getComputedStyle(m.root.querySelector(sel) as HTMLElement).textShadow, sel).toBe('none');
			}
		} finally { m.done(); }
	});

	test('the board opacity has no CSS transition (the scene writes it every frame); only reduced motion keeps the .25s fade', async () => {
		const css = await compiledCss();
		const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
		const reduce = /@media \(prefers-reduced-motion: reduce\)\s*\{([^@]*?)\}\s*\}/.exec(rules);
		expect(reduce).not.toBeNull();
		expect(reduce![1]).toMatch(/\.glass-pages \.gpage\s*\{\s*transition: opacity 0?\.25s linear;?\s*$/);
		const outside = rules.replace(reduce![0], '');
		const boardRules = [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(r => /(^|,)\s*\.glass-pages \.gpage\s*(,|$)/.test(r[1].trim()));
		expect(boardRules.length).toBeGreaterThan(0);
		for (const r of boardRules) expect(r[2]).not.toMatch(/transition/);
	});
});
