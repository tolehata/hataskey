/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインのページ（設計 6.5.3。モック ui/timeline-fake.js の写し）。上のカプセルのナビ・選ぶ一覧・引っ張ってリロード・大きさはモックの形のまま、
// 中身は本物の MkStreamingNotesTimeline（トレンドは MkTrendingTimeline）。タブの並び・名前・絵は本物の pages/timeline.vue と同じ。
// 基本の 6 つとトレンドは輪の項目の tl に書き（ringEntry）、リスト・アンテナ・チャンネルはこの端末に階とページの uid ごとに覚える。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { V_ACTIONS, createVActions, registerActions } from '../inject.js';
import { darkBaseVars, glassSkinClass } from '../glass/index.js';
import VTimelinePage from './VTimelinePage.vue';
import type { App } from 'vue';
import type { VFloor, VRingEntry } from '../world-types.js';
import { antennasCache, favoritedChannelsCache, userListsCache } from '@/cache.js';

/** 無ければ投げる（テストの中で、要素などが無いことを `!` で黙らせない） */
function must<T>(v: T | null | undefined): T {
	if (v == null) throw new Error('見つからない');
	return v;
}

type TimelineRecord = { props: Record<string, unknown>; unmounted: boolean };

const mocks = vi.hoisted(() => ({
	me: { id: 'me', username: 'hata', name: 'はた', host: null, avatarUrl: null, policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } } as object | null,
	prefer: {} as Record<string, unknown>,
	pinned: null as null | { value: Array<{ id: string; name: string }> },
	api: vi.fn(),
	streams: [] as TimelineRecord[],
	trendings: [] as TimelineRecord[],
	reload: vi.fn(async () => {}),
	trendReload: vi.fn(async () => {}),
	faces: [] as Array<{ id: string; size: number }>,
	popupMenu: vi.fn(async (..._args: unknown[]) => {}),
	storeSet: vi.fn(async (..._args: unknown[]) => {}),
	/** 本物の store.r.tl（reactive な ref。追えるのはこれだけで、store.s はただの object） */
	tl: null as unknown as { value: { src: string; userList: null; filter: Record<string, boolean> } },
	/** 本物の store.s（reactive でない。tl は set で差し替わる） */
	tlPlain: null as unknown as { tl: { src: string; userList: null; filter: Record<string, boolean> } },
	tlFirst: null as unknown as () => { src: string; userList: null; filter: Record<string, boolean> },
}));

// 本物のタイムラインの代わりに、受け取った値を記録し、読み直しの口だけ持つ
vi.mock('@/components/MkStreamingNotesTimeline.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount } = await import('vue');
	return { default: defineComponent({
		name: 'MkStreamingNotesTimeline',
		props: ['src', 'list', 'antenna', 'channel', 'withRenotes', 'withReplies', 'withSensitive', 'onlyFiles', 'onlyCats', 'sound', 'updatesPaused'],
		setup(props, { expose }) {
			const rec: TimelineRecord = { props, unmounted: false };
			mocks.streams.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			expose({ reloadTimeline: mocks.reload });
			return () => el('div', { class: 'stream-stub' });
		},
	}) };
});
vi.mock('@/components/MkTrendingTimeline.vue', async () => {
	const { defineComponent, h: el, onBeforeUnmount } = await import('vue');
	return { default: defineComponent({
		name: 'MkTrendingTimeline',
		setup(props, { expose }) {
			const rec: TimelineRecord = { props, unmounted: false };
			mocks.trendings.push(rec);
			onBeforeUnmount(() => { rec.unmounted = true; });
			expose({ reload: mocks.trendReload });
			return () => el('div', { class: 'trending-stub' });
		},
	}) };
});
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/instance.js', () => ({ instance: { policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } } }));
vi.mock('@/preferences.js', () => ({ prefer: { get s() { return mocks.prefer; }, r: { get pinnedUserLists() { return mocks.pinned; } } } }));
vi.mock('@/store.js', async () => {
	const { ref: vueRef } = await import('vue');
	const first = () => ({ src: 'home', userList: null, filter: { withReplies: false, withRenotes: true, withSensitive: true, onlyFiles: false, onlyCats: false } });
	mocks.tl = vueRef(first()) as never;
	mocks.tlFirst = first as never;
	// 本物の Pizzax と同じ形：s はただの object（reactive でない）。r の ref だけが追える。set は s と r の両方を書く
	const s = { tl: mocks.tl.value };
	mocks.tlPlain = s as never;
	return { store: { s, r: { tl: mocks.tl }, set: async (key: string, value: never) => { if (key === 'tl') { s.tl = value; mocks.tl.value = value; } await mocks.storeSet(key, value); } } };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（glass/dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn(), popupMenu: mocks.popupMenu }));
// 自分の顔は景色の drawAvatar で描く（描き手がないので、呼ばれた人と大きさだけを控える）
vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string }, size: number, canvas: HTMLCanvasElement) => {
		mocks.faces.push({ id: person.id, size });
		return canvas;
	},
}));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: vi.fn(async () => null) }));

const LISTS = [{ id: 'l1', name: '焚き火仲間' }, { id: 'l2', name: '海と船とずっと遠くの島' }];
const ANTENNAS = [{ id: 'a1', name: '夜ふかし' }];
const CHANNELS = [{ id: 'c1', name: '夜の焚き火部' }];
const SAVED = 'hataUiV:timeline-choices';

const openRoute = vi.fn();
const state = reactive({ uid: 'timeline', floor: 1 as VFloor, tl: 'local', portrait: false, active: true });
const entries: Array<Partial<VRingEntry>> = [];
let app: App | undefined;
let host: HTMLElement;

async function mount(o: Partial<typeof state> = {}) {
	Object.assign(state, o);
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openRoute });
	app = createApp({ render: () => h(VTimelinePage, { ...state, onRingEntry: (p: Partial<VRingEntry>) => entries.push(p) }) });
	app.provide(V_ACTIONS, actions);
	app.mount(host);
	await flush();
}

const flush = async () => { for (let i = 0; i < 6; i++) await nextTick(); };
const root = () => host.firstElementChild as HTMLElement;
const head = () => host.querySelector<HTMLElement>('.tl-head')!;
const cap = () => host.querySelector<HTMLElement>('.tl-cap')!;
const tabs = () => [...cap().querySelectorAll<HTMLButtonElement>('.tl-cap-tab')];
const tab = (key: string) => cap().querySelector<HTMLButtonElement>(`.tl-cap-tab[data-tab="${key}"]`)!;
const chooser = (id: string) => cap().querySelector<HTMLButtonElement>(`.tl-cap-tab[data-chooser="${id}"]`)!;
const menu = () => host.querySelector<HTMLElement>('.tl-menu');
const stream = () => mocks.streams.filter(s => !s.unmounted).at(-1);
const trending = () => mocks.trendings.filter(s => !s.unmounted).at(-1);
const saved = () => JSON.parse(window.localStorage.getItem(SAVED) ?? 'null');

beforeEach(() => {
	mocks.popupMenu.mockClear();
	mocks.storeSet.mockClear();
	mocks.tl.value = mocks.tlFirst();
	mocks.tlPlain.tl = mocks.tl.value;
	mocks.me = { id: 'me', username: 'hata', name: 'はた', host: null, avatarUrl: null, policies: { ltlAvailable: true, gtlAvailable: true, btlAvailable: true } };
	mocks.prefer = {
		enableHomeTimeline: true, enableLocalTimeline: true, enableSocialTimeline: true, enableGlobalTimeline: true,
		enableMediaTimeline: true, enableBubbleTimeline: true,
		enableListTimeline: true, enableAntennaTimeline: true, enableChannelTimeline: true,
	};
	mocks.pinned = ref([LISTS[0]]);
	mocks.api.mockReset().mockImplementation(async (endpoint: string) => {
		if (endpoint === 'users/lists/list') return LISTS;
		if (endpoint === 'antennas/list') return ANTENNAS;
		if (endpoint === 'channels/my-favorites') return CHANNELS;
		return [];
	});
	mocks.streams.length = 0;
	mocks.trendings.length = 0;
	mocks.reload.mockClear();
	mocks.trendReload.mockClear();
	mocks.faces.length = 0;
	openRoute.mockClear();
	entries.length = 0;
	Object.assign(state, { uid: 'timeline', floor: 1, tl: 'local', portrait: false, active: true });
	userListsCache.delete();
	antennasCache.delete();
	favoritedChannelsCache.delete();
	window.localStorage.removeItem(SAVED);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	window.localStorage.removeItem(SAVED);
});

describe('VTimelinePage：上のカプセルのナビ（モック timeline-fake.js の形）', () => {
	test('入れ子と役目：.tl の中に .tl-head（自分のアイコン・カプセル・引っ張りの案内）と、投稿の一覧 .tl-list（feed）', async () => {
		await mount();
		expect(root().classList.contains('tl')).toBe(true);
		expect([...root().children].map(el => el.classList.contains('tl-head') ? 'head' : el.classList.contains('tl-list') ? 'list' : '?')).toEqual(['head', 'list']);
		expect(host.querySelector('.tl-list')!.getAttribute('role')).toBe('feed');
		const kids = [...head().children];
		expect(kids[0].classList.contains('tl-me')).toBe(true);
		expect(kids[1]).toBe(cap());
		expect(kids[2].classList.contains('tl-pull')).toBe(true);
		expect(kids[2].getAttribute('role')).toBe('status');
		expect(kids[2].getAttribute('aria-live')).toBe('polite');
		expect(head().classList.contains('has-me')).toBe(true);
	});

	test('カプセルは role="group"（名前は本物の「タイムライン」）。先頭に滑る下地、最後に名前の幅を測る見えない欄', async () => {
		await mount();
		expect(cap().getAttribute('role')).toBe('group');
		expect(cap().getAttribute('aria-label')).toBe('タイムライン');
		const kids = [...cap().children];
		expect(kids[0].classList.contains('tl-cap-ind')).toBe(true);
		expect(kids[0].getAttribute('aria-hidden')).toBe('true');
		const measure = kids.at(-1)!;
		expect(measure.classList.contains('tl-cap-measure')).toBe(true);
		expect(measure.getAttribute('aria-hidden')).toBe('true');
		expect([...measure.children].map(s => s.textContent)).toEqual(expect.arrayContaining(['焚き火仲間', 'ホーム', 'ローカル', 'リスト', 'アンテナ', 'チャンネル', 'トレンド']));
	});

	test('縦長では長いリスト名の幅を引き継がず、切り替えたタブの両隣に余白を残す', async () => {
		await mount();
		const bar = cap();
		const measure = must(bar.querySelector<HTMLElement>('.tl-cap-measure'));
		expect(measure.textContent).toContain('海と船とずっと遠くの島');
		bar.style.setProperty('--tl-label-w', '600px');

		state.portrait = true;
		await flush();
		expect(measure.childElementCount).toBe(0);
		expect(bar.style.getPropertyValue('--tl-label-w')).toBe('');

		const scrollTabs = vi.fn();
		Object.defineProperties(bar, {
			clientWidth: { value: 300 },
			scrollWidth: { value: 800 },
			scrollTo: { value: scrollTabs },
		});
		const target = tab('social');
		Object.defineProperties(target, {
			offsetLeft: { value: 360 },
			offsetWidth: { value: 180 },
		});
		target.click();
		await flush();
		expect(target.getAttribute('aria-pressed')).toBe('true');
		expect(scrollTabs).toHaveBeenCalledWith(expect.objectContaining({ left: 300 }));
		expect(bar.hasAttribute('data-swipe-ignore')).toBe(true);

		state.portrait = false;
		await flush();
		expect(measure.textContent).toContain('海と船とずっと遠くの島');
	});

	test('タブの並び：ピン留めしたリスト → ホーム・ローカル・ソーシャル・グローバル・メディア・バブル → リスト・アンテナ・チャンネル → トレンド', async () => {
		await mount();
		expect(tabs().map(b => b.dataset.tab ?? `[${b.dataset.chooser}]`)).toEqual([
			'list:l1', 'home', 'local', 'social', 'global', 'media', 'bubble', '[lists]', '[antennas]', '[channel]', 'trending',
		]);
		expect(tabs().map(b => b.querySelector('i')!.className)).toEqual([
			'ti ti-star', 'ti ti-home', 'ti ti-planet', 'ti ti-universe', 'ti ti-whirl', 'ti ti-photo', 'ti ti-droplet', 'ti ti-list', 'ti ti-antenna', 'ti ti-device-tv', 'ti ti-flame',
		]);
	});

	test('選んでいないタブは絵だけ（名前は aria-label と title）。選んだタブは絵と名前で、aria-pressed', async () => {
		await mount();
		for (const b of tabs()) {
			const on = b.dataset.tab === 'local';
			expect(b.type).toBe('button');
			expect(b.getAttribute('aria-pressed')).toBe(String(on));
			expect(b.dataset.active).toBe(String(on));
			expect(b.title).toBe(b.getAttribute('aria-label'));
			expect(b.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
			if (on) expect(b.querySelector('.tl-cap-label')!.textContent).toBe('ローカル');
			else expect(b.querySelector('.tl-cap-label')).toBeNull();
		}
		expect(tab('home').getAttribute('aria-label')).toBe('ホーム');
	});

	test('リスト・アンテナ・チャンネルは、押すと一覧が開くタブ（aria-haspopup="menu"・aria-expanded）', async () => {
		await mount();
		for (const id of ['lists', 'antennas', 'channel']) {
			expect(chooser(id).getAttribute('aria-haspopup')).toBe('menu');
			expect(chooser(id).getAttribute('aria-expanded')).toBe('false');
		}
		expect(tab('home').hasAttribute('aria-haspopup')).toBe(false);
		expect(tab('home').hasAttribute('aria-expanded')).toBe(false);
	});

	test('左上の自分のアイコン：押すと自分のプロフィール（本物の /@自分）', async () => {
		await mount();
		const me = host.querySelector<HTMLButtonElement>('.tl-me')!;
		expect(me.type).toBe('button');
		expect(me.title).toBe('自分のプロフィール');
		expect(me.getAttribute('aria-label')).toBe('自分のプロフィール');
		expect(me.querySelector('canvas')).not.toBeNull();
		expect(mocks.faces).toContainEqual({ id: 'me', size: 96 });
		me.click();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/@hata');
	});

	test('ログインしていなければ、自分のアイコンもリストなどのタブも出さない', async () => {
		mocks.me = null;
		await mount();
		expect(host.querySelector('.tl-me')).toBeNull();
		expect(head().classList.contains('has-me')).toBe(false);
		expect(tabs().some(b => b.dataset.chooser)).toBe(false);
	});
});

describe('VTimelinePage：選んだタブと中身', () => {
	test('開くと輪の tl のタイムラインを本物の MkStreamingNotesTimeline で描く', async () => {
		await mount({ tl: 'social' });
		expect(must(stream()).props).toMatchObject({ src: 'social', withRenotes: true, withReplies: false, withSensitive: true, onlyFiles: false, onlyCats: false });
		expect(tab('social').dataset.active).toBe('true');
	});

	test('基本のタブを押すと src が変わり、輪の項目の tl に書く（ringEntry）', async () => {
		await mount();
		tab('home').click();
		await flush();
		expect(must(stream()).props.src).toBe('home');
		expect(tab('home').getAttribute('aria-pressed')).toBe('true');
		expect(tab('local').getAttribute('aria-pressed')).toBe('false');
		expect(entries).toEqual([{ tl: 'home' }]);
		// 選んでいるタブを押し直しても何もしない
		tab('home').click();
		await flush();
		expect(entries).toHaveLength(1);
	});

	test('ピン留めしたリストのタブ：src はリストになり、そのタブが灯る。輪の tl は前の基本のまま（端末に覚える）', async () => {
		await mount();
		tab('list:l1').click();
		await flush();
		expect(must(stream()).props).toMatchObject({ src: 'list', list: 'l1' });
		expect(tab('list:l1').querySelector('.tl-cap-label')!.textContent).toBe('焚き火仲間');
		expect(entries).toEqual([]);
		expect(saved()).toEqual({ '1:timeline': { key: 'list:l1', label: '焚き火仲間' } });
	});

	test('トレンドのタブは、本物と同じく MkTrendingTimeline を描く', async () => {
		await mount();
		tab('trending').click();
		await flush();
		expect(stream()).toBeUndefined();
		expect(trending()).toBeDefined();
		expect(entries).toEqual([{ tl: 'trending' }]);
	});

	test('輪の tl が外から変わったら（覚えたリストなどがなければ）、そのタイムラインへ', async () => {
		await mount();
		state.tl = 'global';
		await flush();
		expect(must(stream()).props.src).toBe('global');
		expect(tab('global').dataset.active).toBe('true');
	});
});

describe('VTimelinePage：選ぶ一覧（リスト・アンテナ・チャンネル）', () => {
	test('押すと本物の一覧から、タブの下にガラスの一覧が開く（menuitemradio・区切り・新しく作る）', async () => {
		await mount();
		chooser('lists').click();
		await flush();
		const m = menu()!;
		expect(m.getAttribute('role')).toBe('menu');
		expect(m.getAttribute('aria-label')).toBe('リスト');
		expect(m.hasAttribute('data-swipe-ignore')).toBe(true);
		expect(chooser('lists').getAttribute('aria-expanded')).toBe('true');
		const rows = [...m.querySelectorAll<HTMLButtonElement>('.tl-menu-item[role="menuitemradio"]')];
		expect(rows.map(r => r.querySelector('.tl-menu-label')!.textContent)).toEqual(['焚き火仲間', '海と船とずっと遠くの島']);
		expect(rows.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false']);
		expect(rows[0].querySelector('i.ti.ti-check')!.getAttribute('aria-hidden')).toBe('true');
		expect(m.querySelector('.tl-menu-sep')!.getAttribute('role')).toBe('separator');
		const add = [...m.children].at(-1) as HTMLButtonElement;
		expect(add.getAttribute('role')).toBe('menuitem');
		expect(add.querySelector('i.ti.ti-plus')).not.toBeNull();
		expect(add.querySelector('.tl-menu-label')!.textContent).toBe('新しく作る');
		expect(mocks.api).toHaveBeenCalledWith('users/lists/list');
		// 開いたら、選んでいる行（なければ最初の行）へフォーカス
		expect(window.document.activeElement).toBe(rows[0]);
	});

	test('一覧から選ぶと src が変わり、そのタブが選んだ名前で灯る。輪には書かず、端末に覚える', async () => {
		await mount();
		chooser('lists').click();
		await flush();
		const row = [...menu()!.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')][1];
		row.click();
		await flush();
		expect(menu()).toBeNull();
		expect(chooser('lists').getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(chooser('lists'));
		expect(must(stream()).props).toMatchObject({ src: 'list', list: 'l2' });
		expect(chooser('lists').dataset.active).toBe('true');
		expect(chooser('lists').getAttribute('aria-pressed')).toBe('true');
		expect(chooser('lists').querySelector('.tl-cap-label')!.textContent).toBe('海と船とずっと遠くの島');
		expect(tab('local').dataset.active).toBe('false');
		expect(entries).toEqual([]);
		expect(saved()).toEqual({ '1:timeline': { key: 'list:l2', label: '海と船とずっと遠くの島' } });
		// 開き直すと、選んでいる行に印
		chooser('lists').click();
		await flush();
		expect([...menu()!.querySelectorAll('[role="menuitemradio"]')].map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
	});

	test('アンテナ・チャンネルも、それぞれの本物の一覧から選ぶ', async () => {
		await mount();
		chooser('antennas').click();
		await flush();
		menu()!.querySelector<HTMLButtonElement>('[role="menuitemradio"]')!.click();
		await flush();
		expect(must(stream()).props).toMatchObject({ src: 'antenna', antenna: 'a1' });
		chooser('channel').click();
		await flush();
		menu()!.querySelector<HTMLButtonElement>('[role="menuitemradio"]')!.click();
		await flush();
		expect(must(stream()).props).toMatchObject({ src: 'channel', channel: 'c1' });
		expect(chooser('channel').querySelector('.tl-cap-label')!.textContent).toBe('夜の焚き火部');
		expect(chooser('antennas').dataset.active).toBe('false');
	});

	test('リストなどを選んだあとに基本のタブを選ぶと、端末の覚えを捨てて輪に書く', async () => {
		await mount();
		chooser('antennas').click();
		await flush();
		menu()!.querySelector<HTMLButtonElement>('[role="menuitemradio"]')!.click();
		await flush();
		expect(saved()).not.toBeNull();
		tab('local').click();
		await flush();
		expect(must(stream()).props.src).toBe('local');
		expect(saved()).toBeNull();
		expect(entries).toEqual([{ tl: 'local' }]);
	});

	test('「新しく作る」は本物の画面を開く（VActions.openRoute）', async () => {
		await mount();
		chooser('antennas').click();
		await flush();
		([...menu()!.children].at(-1) as HTMLButtonElement).click();
		await flush();
		expect(menu()).toBeNull();
		expect(openRoute).toHaveBeenCalledExactlyOnceWith('/my/antennas');
	});

	test('同じタブを押し直す・Esc・一覧の外を押すと閉じる。矢印のキーで行を移る', async () => {
		await mount();
		chooser('lists').click();
		await flush();
		chooser('lists').click();
		await flush();
		expect(menu()).toBeNull();

		chooser('lists').click();
		await flush();
		const rows = [...menu()!.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]')];
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		expect(window.document.activeElement).toBe(rows[1]);
		window.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
		expect(window.document.activeElement).toBe(rows[0]);
		const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		window.document.dispatchEvent(esc);
		await flush();
		expect(menu()).toBeNull();
		// 窓の Esc（esc.ts）には渡さない
		expect(esc.defaultPrevented).toBe(true);
		expect(window.document.activeElement).toBe(chooser('lists'));

		chooser('channel').click();
		await flush();
		window.document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await flush();
		expect(menu()).toBeNull();
	});

	test('板から離れたら（active でなくなったら）一覧を閉じる', async () => {
		await mount();
		chooser('lists').click();
		await flush();
		state.active = false;
		await flush();
		expect(menu()).toBeNull();
	});
});

describe('VTimelinePage：開くときと覚え', () => {
	test('端末に覚えたリストなどがあれば、輪の tl よりそちらで開く', async () => {
		window.localStorage.setItem(SAVED, JSON.stringify({ '1:timeline': { key: 'antenna:a1', label: '夜ふかし' } }));
		await mount({ tl: 'local' });
		expect(must(stream()).props).toMatchObject({ src: 'antenna', antenna: 'a1' });
		expect(chooser('antennas').querySelector('.tl-cap-label')!.textContent).toBe('夜ふかし');
		expect(tab('local').dataset.active).toBe('false');
	});

	test('覚えは階とページの uid ごと（ほかの階の同じ uid のページは輪の tl で開く）', async () => {
		window.localStorage.setItem(SAVED, JSON.stringify({ '2:timeline': { key: 'antenna:a1', label: '夜ふかし' } }));
		await mount({ tl: 'home' });
		expect(must(stream()).props.src).toBe('home');
		state.floor = 2;
		await flush();
		expect(must(stream()).props).toMatchObject({ src: 'antenna', antenna: 'a1' });
	});
});

describe('VTimelinePage：止まっている間だけ動かす（Task 25 の active と同じ形）', () => {
	test('止まっていない板では、新しい投稿を描き足さず（updatesPaused）、音も鳴らさない', async () => {
		await mount({ active: false });
		expect(must(stream()).props).toMatchObject({ updatesPaused: true, sound: false });
		state.active = true;
		await flush();
		expect(must(stream()).props).toMatchObject({ updatesPaused: false, sound: true });
		// 作り直さない
		expect(mocks.streams).toHaveLength(1);
	});
});

describe('VTimelinePage：引っ張ってリロード（logic/pull-refresh.js）', () => {
	const mouse = (target: EventTarget, type: string, y: number, button = 1) =>
		target.dispatchEvent(new MouseEvent(type, { button, screenX: 100, screenY: y, bubbles: true, cancelable: true }));

	test('一覧のいちばん上で中ボタンで下へ引いて離すと、本物のタイムラインを読み直す', async () => {
		await mount();
		const list = host.querySelector<HTMLElement>('.tl-list')!;
		mouse(list, 'mousedown', 100);
		mouse(window, 'mousemove', 160);
		expect(head().dataset.pull).toBe('pulling');
		expect(host.querySelector('.tl-pull span')!.textContent).toBe('引っ張ってリロード');
		mouse(window, 'mousemove', 260);
		expect(head().dataset.pull).toBe('ready');
		expect(host.querySelector('.tl-pull span')!.textContent).toBe('離してリロード');
		// 引いている間は、新しい投稿を描き足さない
		await flush();
		expect(must(stream()).props.updatesPaused).toBe(true);
		mouse(window, 'mouseup', 260);
		expect(mocks.reload).toHaveBeenCalledTimes(1);
		expect(head().dataset.pull).toBe('refreshing');
		expect(host.querySelector('.tl-pull span')!.textContent).toBe('リロード中');
	});

	test('足りないところで離したら読み直さない', async () => {
		await mount();
		const list = host.querySelector<HTMLElement>('.tl-list')!;
		mouse(list, 'mousedown', 100);
		mouse(window, 'mousemove', 150);
		mouse(window, 'mouseup', 150);
		expect(mocks.reload).not.toHaveBeenCalled();
	});

	test('トレンドでは MkTrendingTimeline を読み直す', async () => {
		await mount({ tl: 'trending' });
		const list = host.querySelector<HTMLElement>('.tl-list')!;
		mouse(list, 'mousedown', 100);
		mouse(window, 'mousemove', 260);
		mouse(window, 'mouseup', 260);
		expect(mocks.trendReload).toHaveBeenCalledTimes(1);
		expect(mocks.reload).not.toHaveBeenCalled();
	});

	test('ボタンの上・中ボタン以外では始めない', async () => {
		await mount();
		const list = host.querySelector<HTMLElement>('.tl-list')!;
		mouse(list, 'mousedown', 100, 0);
		mouse(window, 'mousemove', 260);
		mouse(window, 'mouseup', 260);
		const button = window.document.createElement('button');
		list.append(button);
		mouse(button, 'mousedown', 100);
		mouse(window, 'mousemove', 260);
		mouse(window, 'mouseup', 260);
		expect(mocks.reload).not.toHaveBeenCalled();
		expect(head().hasAttribute('data-pull')).toBe(false);
	});
});

describe('VTimelinePage：大きさ（横長は 0.8 倍・縦長は 1.6 倍で幅いっぱい）と暗いガラス', () => {
	test('投稿の一覧は共通の暗いガラスの外枠（VDarkGlass）で包み、倍率は panelSize の timeline', async () => {
		await mount();
		const box = host.querySelector<HTMLElement>('.tl-list > .tl-snap')!.firstElementChild as HTMLElement;
		expect(box.classList.contains(glassSkinClass)).toBe(true);
		expect(box.querySelector('.stream-stub')).not.toBeNull();
		expect(box.style.zoom).toBe('0.8');
		expect(box.style.getPropertyValue('--MI_THEME-bg')).toBe(darkBaseVars()['--MI_THEME-bg']);
		state.portrait = true;
		await flush();
		expect(box.style.zoom).toBe('1.6');
	});
});

describe('VTimelinePage：CSS（モック index.html 538〜596 行の値）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VTimelinePage.vue'), 'utf8');

	test('.tl・.tl-head・自分のアイコン', () => {
		expect(src).toContain('.tl { display: flex; flex-direction: column; min-height: 0; height: 100%; gap: 18px; }');
		expect(src).toContain('.tl-head { position: relative; z-index: 2; flex: none; display: flex; justify-content: center; padding: .1em 0 .55em; }');
		expect(src).toContain('.tl-head.has-me { display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: start; column-gap: .5em; }');
		expect(src).toContain('width: calc(46em / 14 + 2px); height: calc(46em / 14 + 2px);');
	});

	test('引っ張りの案内と、選ぶ一覧と、投稿の一覧', () => {
		expect(src).toContain('.tl-head[data-pull] .tl-cap { align-items: flex-start; border-radius: var(--tl-pull-r, 999px); }');
		expect(src).toContain('font-size: calc(13px / var(--gp-k, 1)); font-weight: 700; color: var(--ink); opacity: var(--tl-pull-prompt, 0); pointer-events: none; }');
		expect(src).toContain('animation: tl-pull-spin .9s linear infinite;');
		expect(src).toContain('background: linear-gradient(160deg, rgba(255,255,255,.16), rgba(255,255,255,.06) 42%, rgba(255,214,170,.06)), rgba(16,20,30,.84);');
		expect(src).toContain('animation: rise .2s ease;');
		expect(src).toContain('.tl-list { flex: 1; min-height: 0; overflow: auto; display: grid; align-content: start; gap: 4px; touch-action: pan-y; overscroll-behavior: contain; scrollbar-width: none; mask-image: linear-gradient(transparent, #000 24px, #000 calc(100% - 40px), transparent); padding: 12px 4px 40px; }');
		expect(src).toContain('.tl-snap { display: block; min-width: 0; }');
	});
});

describe('VTimelinePage：タイムラインの表示（絞り込み。左メニューの頭から移した）', () => {
	const optsBtn = () => head().querySelector<HTMLButtonElement>(':scope > button.tl-opts');
	const items = () => (mocks.popupMenu.mock.calls[0][0] as Array<{ type: string; icon?: string; text?: string; ref?: { value: boolean } }>);

	test('頭の右の端に、ti-adjustments の丸いガラスの絵のボタンがある（名前は「タイムラインの表示」）', async () => {
		await mount();
		const b = must(optsBtn());
		expect(b).not.toBeNull();
		expect(must(b.querySelector('i.ti.ti-adjustments')).getAttribute('aria-hidden')).toBe('true');
		expect(b.getAttribute('aria-label')).toBe('タイムラインの表示');
		expect(b.title).toBe('タイムラインの表示');
		expect([...b.classList]).toEqual(expect.arrayContaining(['glass-btn', 'icon-btn']));
		// カプセルの後ろ（右の端）
		const kids = [...head().children];
		expect(kids.indexOf(b)).toBeGreaterThan(kids.indexOf(cap()));
	});

	test('押すと本物の os.popupMenu を、そのボタンに付けて開く。中身は絞り込みの 3 つのスイッチだけ', async () => {
		await mount();
		must(optsBtn()).click();
		expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
		expect(mocks.popupMenu.mock.calls[0][1]).toBe(optsBtn());
		expect(items().map(i => [i.type, i.icon, i.text])).toEqual([
			['switch', 'ti ti-repeat', 'リノートを表示'],
			['switch', 'ti ti-eye-exclamation', 'センシティブなファイルを含むノートを表示'],
			['switch', 'ti ti-photo', 'ファイル付きのみ'],
		]);
	});

	test('スイッチを替えると store.tl.filter が替わり、タイムラインがその絞り込みで読み直される', async () => {
		await mount({ tl: 'local' });
		const before = mocks.streams.length;
		expect(must(stream()).props.withRenotes).toBe(true);
		must(optsBtn()).click();
		const [renotes, sensitive, files] = items();
		expect(must(renotes.ref).value).toBe(true);
		must(renotes.ref).value = false;
		await flush();
		expect(mocks.storeSet).toHaveBeenCalledTimes(1);
		expect(mocks.storeSet.mock.calls[0][0]).toBe('tl');
		expect(mocks.tl.value.filter.withRenotes).toBe(false);
		expect(mocks.tl.value.filter.withSensitive).toBe(true);
		expect(mocks.streams.length).toBeGreaterThan(before);
		expect(must(stream()).props.withRenotes).toBe(false);
		must(files.ref).value = true;
		must(sensitive.ref).value = false;
		await flush();
		expect(mocks.tl.value.filter).toMatchObject({ withRenotes: false, withSensitive: false, onlyFiles: true });
		expect(must(stream()).props.onlyFiles).toBe(true);
		expect(must(stream()).props.withSensitive).toBe(false);
	});
});
