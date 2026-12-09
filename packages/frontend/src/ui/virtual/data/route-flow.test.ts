/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 道筋の口（openRoute）と住所の決まり（data/route-flow.ts。設計 6.5.1・6.5.6 の住所）を、偽の景色の知らせ・手で作った履歴と住所・
// 小さな道筋の表で作った本物の Nirax で確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createEmitter } from '../world-events.js';
import { PAGE_PATHS } from '../pages.js';
import { createRouteFlow, installNavHook, normalizeRoute } from './route-flow.js';
import type { Mock } from 'vitest';
import type { VEmitter, VFloor, VRingEntry, VWorldEvents } from '../world-types.js';
import { Nirax } from '@/lib/nirax.js';
import { i18n } from '@/i18n.js';
import { warningExternalWebsite } from '@/utility/warning-external-website.js';

// 本物の警告（窓を開く）は差し替え、通ったかと、窓が開いたか（preventDefault）だけを真似る
vi.mock('@/utility/warning-external-website.js', () => ({ warningExternalWebsite: vi.fn() }));

const ORIGIN = 'https://hata.example';
const LOADING = () => i18n.ts._hata._uiV.temp.loading;

const RING: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'favorites', kind: 'favorites', cards: null },
	{ uid: 'cal', kind: 'cal' },
	{ uid: 'tl-home', kind: 'timeline', tl: 'home' },
];
const RING_UPPER: VRingEntry[] = [
	{ uid: 'study', kind: 'study' },
	{ uid: 'hatady', kind: 'hatady' },
];
const withTemps = (...temps: VRingEntry[]): VRingEntry[] => [...RING, ...temps];
const tempApp = (uid: string, app: string, name = 'Loading…'): VRingEntry => ({ uid, kind: 'app', temp: true, app, name, from: 'fire' });

let world: {
	events: VEmitter<VWorldEvents>;
	goToPage: Mock<(uid: string) => boolean>;
	openTemp: Mock<(entry: { kind: string; app?: string | null; name?: string | null }, after?: string) => string | null>;
	setRing: Mock<(floor: VFloor, ring: readonly VRingEntry[]) => void>;
};
let hist: { state: unknown; replaceState: Mock<(state: unknown, unused: string, url?: string | URL | null) => void> };
let loc: { pathname: string; search: string; hash: string };
let opened: string[];
const made: Array<{ dispose(): void }> = [];

function goTo(address: string) {
	const u = new URL(address, ORIGIN);
	loc.pathname = u.pathname;
	loc.search = u.search;
	loc.hash = u.hash;
}

function setup(o: { initialPath?: string | null } = {}) {
	const flow = createRouteFlow({
		world,
		initialPath: o.initialPath,
		origin: ORIGIN,
		historyApi: hist,
		locationApi: loc,
		openExternal: url => { opened.push(url); },
	});
	made.push(flow);
	return flow;
}

const ringed = (ring: VRingEntry[], floor: VFloor = 1, index = 0) => world.events.emit('ringChanged', { floor, ring, index });
const settle = (uid: string) => world.events.emit('pageSettled', { uid });
const flushMicrotasks = () => new Promise<void>(r => window.setTimeout(r, 0));

beforeEach(() => {
	world = {
		events: createEmitter<VWorldEvents>(),
		goToPage: vi.fn(() => true),
		openTemp: vi.fn(() => 'tmp-1'),
		setRing: vi.fn(),
	};
	loc = { pathname: '/', search: '', hash: '' };
	hist = {
		state: { key: 'kept' },
		replaceState: vi.fn((state: unknown, _unused: string, url?: string | URL | null) => {
			hist.state = state;
			if (url != null) goTo(String(url));
		}),
	};
	opened = [];
});
afterEach(() => {
	for (const f of made.splice(0)) f.dispose();
});

describe('normalizeRoute', () => {
	test('道筋はそのまま。ルーターの中の道筋（/hatagoes）は、アドレスバーの住所に直す', () => {
		expect(normalizeRoute('/settings', ORIGIN)).toEqual({ path: '/settings' });
		expect(normalizeRoute('/@alice?tab=notes#top', ORIGIN)).toEqual({ path: '/@alice?tab=notes#top' });
		expect(normalizeRoute('/hatagoes?view=%2Fhatady', ORIGIN)).toEqual({ path: PAGE_PATHS.hatady });
	});

	test('同じサイトの URL は道筋だけにする', () => {
		expect(normalizeRoute('https://hata.example/@alice?tab=notes#top', ORIGIN)).toEqual({ path: '/@alice?tab=notes#top' });
		expect(normalizeRoute('https://hata.example/hatagoes?view=apps', ORIGIN)).toEqual({ path: '/hatask?view=apps' });
	});

	test('よそのサイトは外（新しいタブ）。// で始まるものも', () => {
		expect(normalizeRoute('https://other.example/a?b=1', ORIGIN)).toEqual({ external: 'https://other.example/a?b=1' });
		expect(normalizeRoute('//other.example/a', ORIGIN)).toEqual({ external: 'https://other.example/a' });
	});

	test('http(s) でないものは開かない', () => {
		expect(normalizeRoute('javascript:alert(1)', ORIGIN)).toBeNull();
		expect(normalizeRoute('mailto:a@example.com', ORIGIN)).toBeNull();
	});
});

describe('openRoute（道筋の口）', () => {
	test('写しのない画面は、今のページの右に臨時のページを足す（名前は読み込み中の字。回るのは景色）', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute('/settings');
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'app', app: '/settings', name: LOADING() });
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('アプリの板の住所は、輪にあればその輪のページへ回る', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute(PAGE_PATHS.cal);
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('cal');
		expect(world.openTemp).not.toHaveBeenCalled();
	});

	test('アプリの板の住所でも、輪になければ、その種類の臨時のページ（ルーターの中の道筋でも）', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute(PAGE_PATHS.todo);
		flow.openRoute('/hatagoes?view=%2Fhatady');
		expect(world.openTemp.mock.calls).toEqual([[{ kind: 'todo' }], [{ kind: 'hatady' }]]);
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('同じ種類が臨時のページにしかなければ、景色の openTemp に任せる（そこへ回るだけ）', () => {
		const flow = setup();
		ringed(withTemps({ uid: 'tmp-3', kind: 'todo', temp: true, from: 'fire' }));
		flow.openRoute(PAGE_PATHS.todo);
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'todo' });
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('同じサイトの URL は、道筋だけにして開く', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute('https://hata.example/@alice');
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'app', app: '/@alice', name: LOADING() });
	});

	test('よそのサイトは新しいタブで開き、臨時のページを作らない', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute('https://other.example/page');
		expect(opened).toEqual(['https://other.example/page']);
		expect(world.openTemp).not.toHaveBeenCalled();
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('http(s) でないものは何もしない', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute('javascript:alert(1)');
		expect(opened).toEqual([]);
		expect(world.openTemp).not.toHaveBeenCalled();
	});

	test('「/」は焚き火へ回る（2F では書斎）', () => {
		const flow = setup();
		ringed(RING);
		flow.openRoute('/');
		ringed(RING_UPPER, 2);
		flow.openRoute('/?x=1');
		expect(world.goToPage.mock.calls).toEqual([['fire'], ['study']]);
		expect(world.openTemp).not.toHaveBeenCalled();
	});

	test('景色が回り出す前（輪が届く前）の頼みは、最後の 1 つを覚えておき、輪が届いたら開く', async () => {
		const flow = setup();
		flow.openRoute('/@bob');
		flow.openRoute('/settings');
		expect(world.openTemp).not.toHaveBeenCalled();
		ringed(RING);
		// 景色の知らせの最中には輪を変えない
		expect(world.openTemp).not.toHaveBeenCalled();
		await flushMicrotasks();
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'app', app: '/settings', name: LOADING() });
	});
});

describe('直接開いたとき（initialPath）', () => {
	test('「/」でない道筋なら、景色の最初の輪が届いたあとに一度だけ開く', async () => {
		setup({ initialPath: '/@alice' });
		await flushMicrotasks();
		expect(world.openTemp).not.toHaveBeenCalled();
		ringed(RING);
		await flushMicrotasks();
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		await flushMicrotasks();
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'app', app: '/@alice', name: LOADING() });
	});

	test('アプリの板の道筋は、その板へ（輪にあれば輪のページ、なければその種類の臨時のページ）', async () => {
		setup({ initialPath: '/hatagoes?view=%2Fhatask%3Ftab%3Dcal' });
		ringed(RING);
		await flushMicrotasks();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('cal');
		expect(world.openTemp).not.toHaveBeenCalled();
	});

	test('2F で始まっても開く（書斎の輪の上に）', async () => {
		setup({ initialPath: '/settings' });
		ringed(RING_UPPER, 2);
		await flushMicrotasks();
		expect(world.openTemp).toHaveBeenCalledExactlyOnceWith({ kind: 'app', app: '/settings', name: LOADING() });
	});

	test('「/」（問いや印つきも）なら何もしない', async () => {
		setup({ initialPath: '/?ui=x#top' });
		ringed(RING);
		await flushMicrotasks();
		expect(world.openTemp).not.toHaveBeenCalled();
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('開く前に片付けたら開かない', async () => {
		const flow = setup({ initialPath: '/@alice' });
		ringed(RING);
		flow.dispose();
		await flushMicrotasks();
		expect(world.openTemp).not.toHaveBeenCalled();
	});
});

describe('住所（臨時のページが前にある間だけ、その道筋）', () => {
	test('臨時のページで止まったら、その道筋に置き換える（履歴の state は保つ）', () => {
		setup();
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		settle('tmp-1');
		expect(hist.replaceState).toHaveBeenCalledExactlyOnceWith({ key: 'kept' }, '', '/@alice');
	});

	test('臨時のページの中で移ったら、前にある間は住所も移す。前にない臨時のページの移りは、そこへ来たときに出す', () => {
		const flow = setup();
		ringed(withTemps(tempApp('tmp-1', '/@alice'), tempApp('tmp-2', '/settings')));
		settle('tmp-1');
		flow.tempMoved('tmp-1', '/@alice/followers');
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/@alice/followers');
		flow.tempMoved('tmp-2', '/settings/profile');
		expect(hist.replaceState).toHaveBeenCalledTimes(2);
		settle('tmp-2');
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/settings/profile');
		settle('tmp-1');
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/@alice/followers');
	});

	test('写しのあるアプリの臨時のページは、その種類の住所', () => {
		setup();
		ringed(withTemps({ uid: 'tmp-1', kind: 'todo', temp: true, from: 'fire' }));
		settle('tmp-1');
		expect(hist.replaceState).toHaveBeenCalledExactlyOnceWith({ key: 'kept' }, '', PAGE_PATHS.todo);
	});

	test('輪のページで止まったら「/」に戻す。もう「/」なら（問いが付いていても）触らない', () => {
		setup();
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		settle('tmp-1');
		settle('cal');
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/');
		hist.replaceState.mockClear();
		goTo('/?ui=x');
		settle('fire');
		expect(hist.replaceState).not.toHaveBeenCalled();
	});

	test('syncAddress：今の決まりに合わせ直す（戻るの popstate で住所が前の項目のものになったときなど）。起動の間・片付けたあとは触らない', () => {
		const flow = setup();
		goTo('/@alice');
		flow.syncAddress();
		expect(hist.replaceState).not.toHaveBeenCalled();
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		settle('cal');
		goTo('/@alice');
		hist.replaceState.mockClear();
		flow.syncAddress();
		expect(hist.replaceState).toHaveBeenCalledExactlyOnceWith({ key: 'kept' }, '', '/');
		settle('tmp-1');
		goTo('/settings');
		hist.replaceState.mockClear();
		flow.syncAddress();
		expect(hist.replaceState).toHaveBeenCalledExactlyOnceWith({ key: 'kept' }, '', '/@alice');
		flow.dispose();
		goTo('/settings');
		flow.syncAddress();
		expect(hist.replaceState).toHaveBeenCalledTimes(1);
	});

	test('同じ住所なら置き換えない', () => {
		setup();
		goTo('/@alice');
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		settle('tmp-1');
		expect(hist.replaceState).not.toHaveBeenCalled();
	});

	test('どこにも止まる前（起動の間）は、輪が届いても住所に触らない', () => {
		setup();
		goTo('/@alice');
		ringed(RING);
		expect(hist.replaceState).not.toHaveBeenCalled();
	});

	test('前にある臨時のページが輪から消えたら「/」に戻す。消えたページの中の道筋は忘れる', () => {
		const flow = setup();
		ringed(withTemps(tempApp('tmp-1', '/@alice')));
		settle('tmp-1');
		flow.tempMoved('tmp-1', '/@alice/followers');
		ringed(RING);
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/');
		ringed(withTemps(tempApp('tmp-1', '/settings')));
		settle('fire');
		settle('tmp-1');
		expect(hist.replaceState).toHaveBeenLastCalledWith({ key: 'kept' }, '', '/settings');
	});
});

describe('rename（臨時のページの名前を、中の画面の題にする）', () => {
	test('臨時のページ（写しのない画面）の名前だけ替えた輪を、景色に渡す（保存は景色が臨時のページを除いてする）', () => {
		const flow = setup();
		const ring = withTemps(tempApp('tmp-1', '/settings'));
		ringed(ring);
		flow.rename('tmp-1', '設定');
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(1, withTemps({ ...tempApp('tmp-1', '/settings'), name: '設定' }));
		expect(ring[ring.length - 1].name).toBe('Loading…');
	});

	test('2F の輪なら 2F へ', () => {
		const flow = setup();
		ringed([...RING_UPPER, tempApp('tmp-1', '/settings')], 2);
		flow.rename('tmp-1', '設定');
		expect(world.setRing).toHaveBeenCalledExactlyOnceWith(2, [...RING_UPPER, { ...tempApp('tmp-1', '/settings'), name: '設定' }]);
	});

	test('輪のページ・写しのあるアプリの臨時のページ・ない uid・空の題・同じ名前では替えない', () => {
		const flow = setup();
		ringed(withTemps(tempApp('tmp-1', '/settings', '設定'), { uid: 'tmp-2', kind: 'todo', temp: true, from: 'fire' }));
		flow.rename('cal', 'カレンダー');
		flow.rename('tmp-2', 'やること');
		flow.rename('tmp-9', 'なにか');
		flow.rename('tmp-1', '');
		flow.rename('tmp-1', '設定');
		expect(world.setRing).not.toHaveBeenCalled();
	});
});

describe('installNavHook（メインのルーターの移りを、道筋の口へ回す）', () => {
	const Page = defineComponent({ render: () => null });
	const makeRouter = () => new Nirax([
		{ path: '/', component: Page },
		{ path: '/@:acct', component: Page },
		{ path: '/settings', component: Page },
	], '/', true, Page);

	test('移ろうとした道筋を住所に直して渡し、ルーターは動かさない', () => {
		const router = makeRouter();
		const onRoute = vi.fn();
		installNavHook(router, onRoute);
		router.pushByPath('/settings');
		router.pushByPath('/hatagoes?view=%2Fhatady');
		expect(onRoute.mock.calls).toEqual([['/settings'], [PAGE_PATHS.hatady]]);
		expect(router.getCurrentFullPath()).toBe('/');
	});

	test('今の道筋と同じ所へ移ろうとしたとき（same）も渡す', () => {
		const router = makeRouter();
		const onRoute = vi.fn();
		installNavHook(router, onRoute);
		router.pushByPath('/');
		expect(onRoute).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('外すと、前の navHook に戻し、same も聞かない', () => {
		const router = makeRouter();
		const prev = vi.fn(() => false);
		router.navHook = prev;
		const onRoute = vi.fn();
		const remove = installNavHook(router, onRoute);
		expect(router.navHook).not.toBe(prev);
		remove();
		expect(router.navHook).toBe(prev);
		router.pushByPath('/');
		router.pushByPath('/settings');
		expect(onRoute).not.toHaveBeenCalled();
		expect(prev).toHaveBeenCalledExactlyOnceWith('/settings', undefined);
	});
});

describe('よそのサイトの既定の開き方（A-M5）', () => {
	test('既定では本物と同じ warningExternalWebsite を通す。警告の窓が開いた・断られたらここでは開かず、そのまま通された（信頼した住所）ときだけ新しいタブで開く', async () => {
		const warn = vi.mocked(warningExternalWebsite);
		warn.mockReset();
		const open = vi.spyOn(window, 'open').mockImplementation(() => null);
		const flow = createRouteFlow({ world, origin: ORIGIN, historyApi: hist, locationApi: loc });
		made.push(flow);
		// 信頼していない住所：警告の窓を出す（窓の側が開く）
		warn.mockImplementationOnce(async ev => { ev.preventDefault(); return true; });
		flow.openRoute('https://other.example/a');
		await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
		expect(warn.mock.calls[0][1]).toBe('https://other.example/a');
		await flushMicrotasks();
		expect(open).not.toHaveBeenCalled();
		// 窓で断られた
		warn.mockImplementationOnce(async ev => { ev.preventDefault(); return false; });
		flow.openRoute('https://other.example/b');
		await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(2));
		await flushMicrotasks();
		expect(open).not.toHaveBeenCalled();
		// 信頼した住所：窓を出さずに通す
		warn.mockImplementationOnce(async () => true);
		flow.openRoute('https://trusted.example/c');
		await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith('https://trusted.example/c', '_blank', 'noopener'));
		// 同じサイトの道筋は警告を通さない
		flow.openRoute('/about');
		await flushMicrotasks();
		expect(warn).toHaveBeenCalledTimes(3);
		open.mockRestore();
	});
});
