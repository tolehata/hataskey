/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 鐘の通知の一覧（VNotifySheet。モック notifications.js の openBellSheet と、その CSS の .nl-*）。
// VChrome の既定の口に置き、偽の通知の受け口（list・readState・markAllRead・unread・incoming）で確かめる。
// フィルタは本物の hataNotificationView（端末の保存。本物の通知の画面と分け合う）をそのまま使う。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computed, createApp, defineComponent, h, inject, nextTick, ref } from 'vue';
import locales from '../../../../../../locales/index.js';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_CHROME, V_WORLD, createVActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import { notifyText } from '../data/notify-text.js';
import VChrome from './VChrome.vue';
import VNotifySheet from './VNotifySheet.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VChromeApi } from '../inject.js';
import type { VNotifyFeed, VNotifyReadState } from '../data/notify-feed.js';
import type { VEmitter, VFrame, VWorldEvents } from '../world-types.js';
import { hataNotificationView, readHataNotificationView, setHataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { updateI18n } from '@/i18n.js';

// 顔は景色の drawAvatar で描く（描き手がないので何もしない）
vi.mock('../scene/presence.js', () => ({ drawAvatar: (_p: unknown, _size: number, canvas: HTMLCanvasElement) => canvas }));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: async () => null }));
// 名前の helper（filters/user.ts）が読む設定。本物を単独で読むと、設定の読み込みが輪になって落ちる（ほかの試しと同じく差し替える）
vi.mock('@/preferences.js', () => ({ prefer: { s: { nicknameEnabled: false }, r: { nicknameMap: { value: {} } } } }));

class FakeResizeObserver {
	public observe() {}
	public unobserve() {}
	public disconnect() {}
}

type Notification = Misskey.entities.Notification;
type FakeFeed = VNotifyFeed & {
	/** タブごとに list が返すもの */
	lists: Record<string, Notification[]>;
	unreadRef: { value: number };
	/** readState が返すサーバーの既読（standardUnread が null なら、呼ばれた時の未読の数をそのまま標準の未読に） */
	read: { appUnread: string[]; standardUnread: number | null };
	list: ReturnType<typeof vi.fn<(tab: string) => Promise<Notification[]>>>;
	readState: ReturnType<typeof vi.fn<() => Promise<VNotifyReadState>>>;
	markAllRead: ReturnType<typeof vi.fn<() => Promise<void>>>;
};

function fakeFeed(): FakeFeed {
	const lists: Record<string, Notification[]> = {};
	const unreadRef = ref(0);
	const read: FakeFeed['read'] = { appUnread: [], standardUnread: null };
	return {
		lists,
		unreadRef,
		read,
		incoming: createEmitter(),
		unread: computed(() => unreadRef.value),
		list: vi.fn(async (tab: string) => [...(lists[tab] ?? [])]),
		readState: vi.fn(async () => ({ appUnread: new Set(read.appUnread), standardUnread: read.standardUnread ?? unreadRef.value })),
		markAllRead: vi.fn(async () => { unreadRef.value = 0; }),
		categoryOf: () => 'standard',
		target: () => ({ kind: 'route', path: '/' }),
		dispose: () => {},
	};
}

const sheetRef = ref<InstanceType<typeof VNotifySheet> | null>(null);
const picked: Notification[] = [];
let feed: FakeFeed;
let chromeApi: VChromeApi;
let world: { events: VEmitter<VWorldEvents> };
let app: App | undefined;
let host: HTMLElement;
let unlistenEsc: () => void;

/** VChrome の口を、口の中の部品から受け取る */
const Probe = defineComponent({
	setup() {
		chromeApi = inject(V_CHROME)!;
		return () => null;
	},
});

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	feed = fakeFeed();
	app = createApp({
		render: () => h(VChrome, { onBell: () => sheetRef.value?.open() }, {
			default: () => [
				h(VNotifySheet, { ref: sheetRef, feed, onPick: (n: Notification) => { picked.push(n); } }),
				h(Probe),
			],
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
	// 本物の読み込み中の印（グローバルの部品）の代わり
	app.component('MkLoading', defineComponent({ render: () => h('div', { class: 'loading-stub' }) }));
	app.mount(host);
}

const akari = { id: 'u1', username: 'akari', name: 'あかり', host: null, avatarUrl: null };
let seq = 0;
const notif = (o: Record<string, unknown>) => ({ id: `n${++seq}`, createdAt: new Date().toISOString(), ...o }) as unknown as Notification;
const follow = (o: Record<string, unknown> = {}) => notif({ type: 'follow', user: akari, userId: 'u1', ...o });
const mention = (o: Record<string, unknown> = {}) => notif({ type: 'mention', user: akari, userId: 'u1', note: { id: `note-${seq + 1}`, text: '今夜の焚き火、何時から？', user: akari, userId: 'u1', visibility: 'public' }, ...o });
const hatady = () => notif({ type: 'hatady', subtype: 'follow', user: akari, userId: 'u1' });
const hatask = () => notif({ type: 'hataskFlowerReady' });

const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
const bell = () => chrome().querySelector<HTMLButtonElement>('button.bell')!;
const box = () => chrome().querySelector<HTMLElement>('.ni-sheet')!;
const tools = () => box().querySelector<HTMLElement>('.ns-head > .ns-tools')!;
const nl = () => box().querySelector<HTMLElement>('.ns-rows > .nl')!;
const main = () => nl().querySelector<HTMLElement>(':scope > .nl-track > .nl-main')!;
const filterPane = () => nl().querySelector<HTMLElement>(':scope > .nl-track > .nl-filter')!;
const list = () => main().querySelector<HTMLElement>(':scope > .nl-list')!;
const rows = () => [...list().querySelectorAll<HTMLButtonElement>(':scope > button.nl-row')];
const dots = () => rows().map(r => r.querySelector(':scope > span.nl-dot') != null);
const tabs = () => [...main().querySelectorAll<HTMLButtonElement>(':scope > .nl-tabs .tl-cap-tab')];
const tab = (id: string) => tabs().find(t => t.dataset.tab === id)!;
const readAllBtn = () => tools().querySelector<HTMLButtonElement>('button[aria-label="すべて既読にする"]')!;
const filterBtn = () => tools().querySelector<HTMLButtonElement>('button.ns-filter')!;
const back = () => filterPane().querySelector<HTMLButtonElement>(':scope > .nl-fhead > button')!;
const quick = (text: string) => [...filterPane().querySelectorAll<HTMLButtonElement>(':scope > .nl-quick > button')].find(b => b.textContent === text)!;
const switches = () => [...filterPane().querySelectorAll<HTMLInputElement>('input.mn-switch')];
const switchOf = (key: string) => switches().find(i => i.dataset.key === key)!;

/** 読み込み（偽の list は Promise）と描き直しを待つ */
async function settle() {
	for (let i = 0; i < 4; i++) await nextTick();
	await new Promise<void>(r => window.setTimeout(r, 0));
	await nextTick();
}

async function openBell() {
	bell().click();
	await settle();
}

/** 開いている間に届いた分の読み直しと既読（800ms のあと寄せ）を待つ */
async function afterArrivals() {
	await new Promise<void>(r => window.setTimeout(r, 850));
	await settle();
}

async function toggle(key: string, on: boolean) {
	const input = switchOf(key);
	input.checked = on;
	input.dispatchEvent(new Event('change', { bubbles: true }));
	await nextTick();
}

function esc() {
	window.document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
/** 景色のコマを進める（閉じた板が縮み終わり、次の板が開けるように） */
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	window.localStorage.clear();
	hataNotificationView.value = readHataNotificationView();
	picked.length = 0;
	unlistenEsc = listenEsc(window);
});
afterEach(() => {
	updateI18n(locales['ja-JP']);
	app?.unmount();
	app = undefined;
	host.remove();
	unlistenEsc();
	escStack.close('island-sheet');
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.localStorage.clear();
	hataNotificationView.value = readHataNotificationView();
	window.document.body.replaceChildren();
});

describe('鐘の通知の一覧（notifications.js の openBellSheet）', () => {
	test('鐘を押すと島の胴に一覧の板が開く。頭は「通知」と、すべて既読・フィルタ。鐘そのものが × になり、もう一度押すと閉じる', async () => {
		mount();
		await openBell();
		expect(chromeApi.sheetKey.value).toBe('bell');
		expect(sheetRef.value!.isOpen).toBe(true);
		expect(box().getAttribute('role')).toBe('dialog');
		expect(box().getAttribute('aria-label')).toBe('通知');
		expect(box().querySelector('.ns-head > h2')!.textContent).toBe('通知');
		expect(bell().getAttribute('aria-expanded')).toBe('true');
		expect(bell().getAttribute('aria-label')).toBe('通知を閉じる');
		expect(bell().querySelector(':scope > i.morph-x.ti-x')).not.toBeNull();
		// 頭のボタン：すべて既読・フィルタ（小さな絵のボタン）
		const buttons = [...tools().children] as HTMLButtonElement[];
		expect(buttons).toHaveLength(2);
		const [readAll, filter] = buttons;
		for (const b of buttons) {
			expect(b.tagName).toBe('BUTTON');
			expect(b.getAttribute('type')).toBe('button');
			expect(b.classList.contains('glass-btn')).toBe(true);
			expect(b.classList.contains('icon-btn')).toBe(true);
			expect(b.classList.contains('small')).toBe(true);
			expect(b.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
		}
		expect(readAll.getAttribute('aria-label')).toBe('すべて既読にする');
		expect(readAll.title).toBe('すべて既読にする');
		expect(readAll.querySelector('i')!.className).toBe('ti ti-checks');
		expect(filter.classList.contains('ns-filter')).toBe(true);
		expect(filter.getAttribute('aria-label')).toBe('フィルタ');
		expect(filter.title).toBe('フィルタ');
		expect(filter.querySelector('i')!.className).toBe('ti ti-filter');
		expect(filter.getAttribute('aria-pressed')).toBe('false');
		expect(filter.getAttribute('aria-expanded')).toBe('false');
		// 中身は自分で送る（bare）。1 枚目（一覧）と 2 枚目（フィルタ）が横に並ぶ
		expect(box().querySelector('.ns-rows')!.classList.contains('bare')).toBe(true);
		const track = nl().querySelector(':scope > .nl-track')!;
		expect([...track.children].map(p => [p.classList.contains('nl-pane'), p.classList.contains('nl-main'), p.classList.contains('nl-filter')])).toEqual([[true, true, false], [true, false, true]]);
		expect(main().inert).toBe(false);
		expect(filterPane().inert).toBe(true);
		expect([...main().children].map(k => k.className.includes('nl-tabs') ? 'tabs' : k.className.includes('nl-list') ? 'list' : '?')).toEqual(['tabs', 'list']);
		expect(feed.list).toHaveBeenLastCalledWith('all');
		// 開いたら最初のボタン（タブ）にフォーカス
		expect(window.document.activeElement).toBe(tabs()[0]);
		bell().click();
		await settle();
		expect(chromeApi.sheetOpen.value).toBe(false);
		expect(sheetRef.value!.isOpen).toBe(false);
		expect(bell().getAttribute('aria-expanded')).toBe('false');
	});

	test('toggle で開け閉めでき、Esc でも閉じる', async () => {
		mount();
		sheetRef.value!.toggle();
		await settle();
		expect(chromeApi.sheetKey.value).toBe('bell');
		sheetRef.value!.toggle();
		await settle();
		expect(chromeApi.sheetOpen.value).toBe(false);
		frames(16);
		await openBell();
		expect(chromeApi.sheetKey.value).toBe('bell');
		esc();
		await settle();
		expect(chromeApi.sheetOpen.value).toBe(false);
		expect(window.document.activeElement).toBe(bell());
	});

	test('タブは本物と同じ 7 つ（カプセルのナビ）。押すと、その種類を list で読み直して頭から並べる', async () => {
		mount();
		await openBell();
		const cap = main().querySelector<HTMLElement>(':scope > .nl-tabs > .tl-cap')!;
		expect(cap.classList.contains('cap-nav')).toBe(true);
		expect(cap.getAttribute('aria-label')).toBe('通知の種類');
		expect(tabs().map(t => t.dataset.tab)).toEqual(['all', 'mention', 'direct', 'standard', 'hatady', 'hatask', 'hataFeed']);
		expect(tabs().map(t => t.getAttribute('aria-label'))).toEqual(['すべて', 'メンション', 'ダイレクト', '標準', 'Hatady', 'Hatask', 'HataFeed']);
		expect(tabs().map(t => t.querySelector('i')!.className)).toEqual(['ti ti-bell', 'ti ti-at', 'ti ti-mail', 'ti ti-message', 'ti ti-book-2', 'ti ti-flower', 'ti ti-message-report']);
		expect(tab('all').getAttribute('aria-pressed')).toBe('true');
		feed.lists.mention = [mention()];
		list().scrollTop = 40;
		tab('mention').click();
		await settle();
		expect(feed.list).toHaveBeenLastCalledWith('mention');
		expect(tab('mention').getAttribute('aria-pressed')).toBe('true');
		expect(rows()).toHaveLength(1);
		expect(list().scrollTop).toBe(0);
	});

	test('行は顔・題・時刻・本文（題と本文は浮かぶ札と同じ notifyText）。日付の見出し（今日・昨日・M月D日）で分ける', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 11, 7, 12, 0));
		mount();
		const a = mention({ createdAt: new Date(2026, 11, 7, 10, 5).toISOString() });
		const b = notif({ type: 'exportCompleted', exportedEntity: 'note', fileId: 'f1', createdAt: new Date(2026, 11, 7, 9, 0).toISOString() });
		const c = follow({ createdAt: new Date(2026, 11, 6, 22, 40).toISOString() });
		const d = follow({ createdAt: new Date(2026, 11, 3, 8, 0).toISOString() });
		feed.lists.all = [a, b, c, d];
		await openBell();
		const kids = [...list().children];
		expect(kids.map(k => (k.tagName === 'H3' ? `# ${k.textContent}` : k.tagName))).toEqual(['# 今日', 'BUTTON', 'BUTTON', '# 昨日', 'BUTTON', '# 12月3日', 'BUTTON']);
		expect(kids[0].classList.contains('nl-day')).toBe(true);
		const [ra, rb] = rows();
		expect(ra.getAttribute('type')).toBe('button');
		expect(ra.firstElementChild!.classList.contains('nf-face')).toBe(true);
		const top = ra.querySelector(':scope > .nf-text > .nl-top')!;
		expect(top.querySelector(':scope > span.nf-title')!.textContent).toBe(notifyText(a).title);
		const time = top.querySelector(':scope > time.nl-time')!;
		expect(time.textContent).toBe(new Date(2026, 11, 7, 10, 5).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }));
		expect(ra.querySelector(':scope > .nf-text > div.nf-body')!.textContent).toBe(notifyText(a).body);
		// 本文のない通知は本文の行を出さない
		expect(notifyText(b).body).toBe('');
		expect(rb.querySelector('.nf-body')).toBeNull();
	});

	test('英語の設定では、タブ・日付の見出し（Today・Yesterday）・フィルタの種類・空の文が英語になる', async () => {
		updateI18n(locales['en-US']);
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 11, 7, 12, 0));
		mount();
		feed.lists.all = [follow({ createdAt: new Date(2026, 11, 7, 10, 5).toISOString() }), follow({ createdAt: new Date(2026, 11, 6, 22, 40).toISOString() })];
		await openBell();
		expect(tabs().map(t => t.getAttribute('aria-label'))).toEqual(['All', 'Mentions', 'Direct notes', 'Standard', 'Hatady', 'Hatask', 'HataFeed']);
		expect([...list().querySelectorAll('h3.nl-day')].map(el => el.textContent)).toEqual(['Today', 'Yesterday']);
		tab('mention').click();
		await settle();
		expect(list().querySelector('p.nl-empty')?.textContent).toBe('No "Mentions" notifications yet');
		filterBtn().click();
		await settle();
		const names = [...filterPane().querySelectorAll('label.nl-switch > span')].map(el => el.textContent);
		expect(names).toEqual(['Reactions', 'Replies', 'Mentions', 'Quotes', 'Renotes', 'New followers', 'Received follow requests', 'Achievement unlocked', 'Hatady diary', 'Hatask events and to-dos', 'HataFeed']);
	});

	test('空のときの文：すべては「まだ通知はありません」、ほかのタブは「「名前」の通知はまだありません」。読み込む前は出さない', async () => {
		mount();
		let resolveList: (v: Notification[]) => void = () => {};
		feed.list.mockImplementationOnce(() => new Promise(r => { resolveList = r; }));
		await openBell();
		expect(list().querySelector('.nl-empty')).toBeNull();
		resolveList([]);
		await settle();
		expect(list().querySelector(':scope > p.nl-empty')!.textContent).toBe('まだ通知はありません');
		tab('hatady').click();
		await settle();
		expect(list().querySelector(':scope > p.nl-empty')!.textContent).toBe('「Hatady」の通知はまだありません');
		tab('direct').click();
		await settle();
		expect(list().querySelector(':scope > p.nl-empty')!.textContent).toBe('「ダイレクト」の通知はまだありません');
	});

	test('開くと届いている通知を既読にする（鐘の数が 0 に戻る）。開く前に未読だった行には点が残り、すべて既読で点も消える', async () => {
		mount();
		feed.unreadRef.value = 2;
		feed.lists.all = [follow(), follow(), follow()];
		await openBell();
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
		expect(feed.unread.value).toBe(0);
		expect(dots()).toEqual([true, true, false]);
		expect(rows().map(r => r.classList.contains('unread'))).toEqual([true, true, false]);
		expect(rows()[0].querySelector('.nl-dot')!.getAttribute('aria-label')).toBe('未読');
		readAllBtn().click();
		await settle();
		expect(dots()).toEqual([false, false, false]);
		expect(rows().some(r => r.classList.contains('unread'))).toBe(false);
		expect(feed.markAllRead).toHaveBeenCalledTimes(2);
	});

	test('未読がなければ、開いても既読にする通信をしない', async () => {
		mount();
		feed.lists.all = [follow()];
		await openBell();
		expect(feed.markAllRead).not.toHaveBeenCalled();
		expect(dots()).toEqual([false]);
	});

	test('フィルタで標準の通知を隠している間は、標準の行に数で点を付けない（隠れた分も数に入る）。3 つの節はサーバーの既読のとおり', async () => {
		setHataNotificationView({ excludeBots: true });
		mount();
		feed.unreadRef.value = 2;
		const k = hatask();
		feed.read.appUnread = [k.id];
		feed.read.standardUnread = 1;
		feed.lists.all = [follow(), k, follow()];
		await openBell();
		expect(dots()).toEqual([false, true, false]);
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
	});

	test('途切れた未読：新しい Hatady は読んだ・古い標準は未読なら、点は標準の行だけ（サーバーの既読で付ける）', async () => {
		mount();
		feed.unreadRef.value = 1;
		feed.read.appUnread = [];
		feed.read.standardUnread = 1;
		feed.lists.all = [hatady(), follow()];
		await openBell();
		expect(dots()).toEqual([false, true]);
	});

	test('サーバーの既読を読み終えてから、すべて既読にする（先に既読にすると読んだ状態しか返らない）。待つ間に届いても先に既読にしない', async () => {
		mount();
		feed.unreadRef.value = 1;
		let resolveRead: (s: VNotifyReadState) => void = () => {};
		feed.readState.mockImplementationOnce(() => new Promise(r => { resolveRead = r; }));
		const old = follow();
		feed.lists.all = [old];
		await openBell();
		expect(feed.readState).toHaveBeenCalledTimes(1);
		expect(dots()).toEqual([false]);
		const fresh = mention();
		feed.lists.all = [fresh, old];
		feed.incoming.emit('notification', { notification: fresh });
		await settle();
		expect(feed.markAllRead).not.toHaveBeenCalled();
		resolveRead({ appUnread: new Set(), standardUnread: 1 });
		await settle();
		expect(feed.markAllRead).toHaveBeenCalled();
		await afterArrivals();
		// 届いた分には点。開く前の未読（標準 1 件）は新しい順なので、届いた行に重なる（読んだ行には付けない）
		expect(dots()).toEqual([true, false]);
	});

	test('サーバーの既読が読めなければ、開く前の未読には点を付けない（既読にはする）', async () => {
		mount();
		feed.unreadRef.value = 1;
		feed.readState.mockRejectedValueOnce(new Error('x'));
		feed.lists.all = [follow()];
		await openBell();
		expect(dots()).toEqual([false]);
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
	});

	test('3 つの節の点は、どのタブでもサーバーの既読のとおり。すべて既読のあとは、タブを替えても点は戻らない', async () => {
		mount();
		feed.unreadRef.value = 2;
		const k = hatask();
		const d = hatady();
		feed.read.appUnread = [k.id, d.id];
		feed.read.standardUnread = 0;
		feed.lists.all = [k, d, follow()];
		feed.lists.hatask = [k];
		await openBell();
		expect(dots()).toEqual([true, true, false]);
		tab('hatask').click();
		await settle();
		expect(dots()).toEqual([true]);
		readAllBtn().click();
		await settle();
		tab('all').click();
		await settle();
		expect(dots()).toEqual([false, false, false]);
	});

	test('行を押すと、その行を既読に（点が消える）して板を閉じ、pick で通知を渡す', async () => {
		mount();
		feed.unreadRef.value = 1;
		const n = mention();
		feed.lists.all = [n, follow()];
		await openBell();
		expect(dots()).toEqual([true, false]);
		const close = vi.spyOn(chromeApi, 'closeSheet');
		rows()[0].click();
		await settle();
		expect(close).toHaveBeenCalledWith(false);
		expect(picked).toEqual([n]);
		expect(chromeApi.sheetOpen.value).toBe(false);
		// 島が縮み終わるまで中身は残る。押した行の点は消えている
		expect(dots()).toEqual([false, false]);
	});

	test('開いている間に届いた通知は一覧に映り（読み直す。送りの位置はそのまま）、点が付く。届いた分も既読にする', async () => {
		mount();
		const old = follow();
		feed.lists.all = [old];
		await openBell();
		expect(feed.markAllRead).not.toHaveBeenCalled();
		const fresh = mention();
		feed.lists.all = [fresh, old];
		feed.incoming.emit('notification', { notification: fresh });
		await settle();
		// 読み直しと既読は、少し待ってまとめて（点は届いたその場で付く）
		expect(feed.list).toHaveBeenCalledTimes(1);
		expect(feed.markAllRead).not.toHaveBeenCalled();
		await afterArrivals();
		expect(feed.list).toHaveBeenCalledTimes(2);
		expect(rows()).toHaveLength(2);
		expect(rows()[0].querySelector('.nf-title')!.textContent).toBe(notifyText(fresh).title);
		expect(dots()).toEqual([true, false]);
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
	});

	test('読み込み中は本物の読み込みの印、読めなければ一言と「もう一度」のボタン。押すと読み直す（C-I1）', async () => {
		mount();
		let rejectList: (e: unknown) => void = () => {};
		feed.list.mockImplementationOnce(() => new Promise((_r, j) => { rejectList = j; }));
		await openBell();
		expect(list().querySelector('.loading-stub')).not.toBeNull();
		expect(list().querySelector('.nl-empty')).toBeNull();
		expect(list().querySelector('.nl-error')).toBeNull();
		rejectList(new Error('offline'));
		await settle();
		expect(list().querySelector('.loading-stub')).toBeNull();
		expect(list().querySelector('.nl-empty')).toBeNull();
		const error = list().querySelector<HTMLElement>(':scope > .nl-error')!;
		expect(error.querySelector('p')!.textContent).toBe('通知を読み込めませんでした');
		const retry = error.querySelector<HTMLButtonElement>('button')!;
		expect(retry.getAttribute('type')).toBe('button');
		expect(retry.textContent!.trim()).toBe('もう一度');
		feed.lists.all = [follow()];
		retry.click();
		await settle();
		expect(feed.list).toHaveBeenCalledTimes(2);
		expect(list().querySelector('.nl-error')).toBeNull();
		expect(rows()).toHaveLength(1);
		// 並びがあるときの読み直し（届いたとき）に失敗しても、今の並びのまま（字は出さない）
		feed.list.mockRejectedValueOnce(new Error('offline'));
		feed.incoming.emit('notification', { notification: mention() });
		await afterArrivals();
		expect(rows()).toHaveLength(1);
		expect(list().querySelector('.nl-error')).toBeNull();
	});

	test('開いている間に 10 件が 1 秒でまとまって届いても、読み直し（list）は 2 回まで、既読は 1 回（800ms のあと寄せ。C-M3）', async () => {
		mount();
		feed.lists.all = [follow()];
		await openBell();
		expect(feed.list).toHaveBeenCalledTimes(1);
		vi.useFakeTimers();
		for (let i = 0; i < 10; i++) {
			const n = mention();
			feed.lists.all = [n, ...feed.lists.all];
			feed.incoming.emit('notification', { notification: n });
			await vi.advanceTimersByTimeAsync(100);
		}
		expect(feed.list).toHaveBeenCalledTimes(1);
		expect(feed.markAllRead).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(800);
		expect(feed.list.mock.calls.length).toBeLessThanOrEqual(2);
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
		await settle();
		expect(rows()).toHaveLength(11);
		expect(dots().filter(Boolean)).toHaveLength(10);
	});

	test('ブラウザのタブが裏の間に届いた分は既読にせず（一覧には映す）、表に戻ったときに既読にする（C-M3）', async () => {
		mount();
		feed.lists.all = [follow()];
		await openBell();
		const visibility = vi.spyOn(window.document, 'visibilityState', 'get').mockReturnValue('hidden');
		const fresh = mention();
		feed.lists.all = [fresh, ...feed.lists.all];
		feed.incoming.emit('notification', { notification: fresh });
		await afterArrivals();
		expect(rows()).toHaveLength(2);
		expect(dots()).toEqual([true, false]);
		expect(feed.markAllRead).not.toHaveBeenCalled();
		visibility.mockReturnValue('visible');
		window.document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
		// 裏の間に届き、表に戻る前に閉じたら、既読にしない
		visibility.mockReturnValue('hidden');
		feed.incoming.emit('notification', { notification: mention() });
		await afterArrivals();
		bell().click();
		await settle();
		visibility.mockReturnValue('visible');
		window.document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(feed.markAllRead).toHaveBeenCalledTimes(1);
	});

	test('閉じている間に届いた通知は読み直さない。点は開いたときのサーバーの既読で付ける（ほかで読んだものには付けない）', async () => {
		mount();
		const fresh = hatady();
		feed.incoming.emit('notification', { notification: fresh });
		await settle();
		expect(feed.list).not.toHaveBeenCalled();
		// 届いた Hatady はほかの画面で読んだ。古い標準が 1 件未読
		feed.unreadRef.value = 1;
		feed.read.appUnread = [];
		feed.read.standardUnread = 1;
		feed.lists.all = [fresh, follow()];
		await openBell();
		expect(dots()).toEqual([false, true]);
	});

	test('外したあとは、届いた通知を聞かない', async () => {
		mount();
		await openBell();
		const calls = feed.list.mock.calls.length;
		app!.unmount();
		app = undefined;
		feed.incoming.emit('notification', { notification: mention() });
		await settle();
		expect(feed.list).toHaveBeenCalledTimes(calls);
	});
});

describe('フィルタ（横から滑り込む 2 枚目）', () => {
	test('押すと 2 枚目が滑り込む：戻る・「出す通知の種類」・すべて・なし・本物の節ごとの種類の入り切り', async () => {
		mount();
		await openBell();
		// 2 枚目は開くまで描かない（モックの renderFilter）
		expect(filterPane().children).toHaveLength(0);
		filterBtn().click();
		await settle();
		expect(nl().classList.contains('filtering')).toBe(true);
		expect(main().inert).toBe(true);
		expect(filterPane().inert).toBe(false);
		expect(filterBtn().getAttribute('aria-expanded')).toBe('true');
		expect([...filterPane().children].map(k => k.className.match(/\bnl-(fhead|quick|groups)\b/)?.[0])).toEqual(['nl-fhead', 'nl-quick', 'nl-groups']);
		const b = back();
		expect(b.getAttribute('type')).toBe('button');
		expect(['glass-btn', 'icon-btn', 'small'].every(name => b.classList.contains(name))).toBe(true);
		expect(b.getAttribute('aria-label')).toBe('通知の一覧に戻る');
		expect(b.title).toBe('通知の一覧に戻る');
		expect(b.querySelector('i')!.className).toBe('ti ti-arrow-left');
		expect(window.document.activeElement).toBe(b);
		expect(filterPane().querySelector(':scope > .nl-fhead > h3')!.textContent).toBe('出す通知の種類');
		const quicks = [...filterPane().querySelectorAll<HTMLButtonElement>(':scope > .nl-quick > button')];
		expect(quicks.map(q => q.textContent)).toEqual(['すべて', 'なし']);
		expect(quicks.every(q => q.classList.contains('glass-btn') && q.getAttribute('type') === 'button')).toBe(true);
		const groups = [...filterPane().querySelectorAll<HTMLElement>(':scope > .nl-groups > section.nl-group')];
		expect(groups.map(g => g.querySelector(':scope > h4')!.textContent)).toEqual(['標準', 'Hatady', 'Hatask', 'HataFeed']);
		expect(groups.map(g => [...g.querySelectorAll(':scope > label.nl-switch > span')].map(s => s.textContent))).toEqual([
			['リアクション', '返信', 'メンション', '引用', 'リノート', 'フォロー', 'フォローリクエスト', '実績の獲得'],
			['Hatady の日記'],
			['Hatask の予定・ToDo'],
			['HataFeed'],
		]);
		expect(switches().map(i => i.dataset.key)).toEqual(['reaction', 'reply', 'mention', 'quote', 'renote', 'follow', 'receiveFollowRequest', 'achievementEarned', 'hatady', 'hatask', 'hataFeed']);
		expect(switches().every(i => i.type === 'checkbox' && i.getAttribute('role') === 'switch' && i.checked)).toBe(true);
		// 字の次に入り切り（モックの label の並び）
		expect([...groups[0].querySelector(':scope > label.nl-switch')!.children].map(k => k.tagName)).toEqual(['SPAN', 'INPUT']);
	});

	test('入り切りは本物の hataNotificationView に書く（本物の通知の画面と分け合う）。何かを隠している間はフィルタのボタンが押された形', async () => {
		mount();
		await openBell();
		filterBtn().click();
		await settle();
		await toggle('reaction', false);
		expect(hataNotificationView.value.includeTypes).not.toContain('reaction');
		expect(hataNotificationView.value.includeTypes).toContain('reply');
		expect(JSON.parse(window.localStorage.getItem('hataNotificationView')!).includeTypes).not.toContain('reaction');
		expect(filterBtn().getAttribute('aria-pressed')).toBe('true');
		await toggle('reaction', true);
		expect(hataNotificationView.value.includeTypes).toContain('reaction');
		expect(filterBtn().getAttribute('aria-pressed')).toBe('false');
		// Hatady・Hatask・HataFeed は本物の節（includeBrands）の入り切り
		await toggle('hatady', false);
		expect(hataNotificationView.value.includeBrands).toEqual(['standard', 'hatask', 'hataFeed']);
		expect(filterBtn().getAttribute('aria-pressed')).toBe('true');
		// なし：本物の「選択を解除」と同じ
		quick('なし').click();
		await settle();
		expect(hataNotificationView.value).toMatchObject({ includeBrands: [], includeTypes: [], includeHatadySubtypes: [], includeHataskApp: false });
		expect(switches().every(i => !i.checked)).toBe(true);
		// なしのあとで 1 つ入れると、その種類が出る（標準の節も入る）
		await toggle('reaction', true);
		expect(hataNotificationView.value.includeTypes).toEqual(['reaction']);
		expect(hataNotificationView.value.includeBrands).toEqual(['standard']);
		expect(switchOf('reaction').checked).toBe(true);
		expect(switchOf('reply').checked).toBe(false);
		// 節を入れると、その節の中身もぜんぶ出る
		await toggle('hatady', true);
		expect(hataNotificationView.value.includeBrands).toEqual(['standard', 'hatady']);
		expect(hataNotificationView.value.includeHatadySubtypes).toBeNull();
		await toggle('hatask', true);
		expect(hataNotificationView.value.includeHataskApp).toBe(true);
		expect(hataNotificationView.value.includeTypes).toEqual(expect.arrayContaining(['reaction', 'hataskFlowerReady', 'hataskFlowerBloomed', 'hataskZukanUpdated', 'hataskFestivalBloomed']));
		await toggle('hataFeed', true);
		expect(hataNotificationView.value.includeBrands).toEqual(['standard', 'hatady', 'hatask', 'hataFeed']);
		expect(hataNotificationView.value.includeTypes).toContain('hataFeed');
		// すべて：本物の「すべて選択」と同じ
		quick('すべて').click();
		await settle();
		expect(hataNotificationView.value).toMatchObject({ includeBrands: null, includeTypes: null, includeHatadySubtypes: null, includeHataskApp: true, excludeBots: false });
		expect(switches().every(i => i.checked)).toBe(true);
		expect(filterBtn().getAttribute('aria-pressed')).toBe('false');
	});

	test('戻る・Esc でフィルタから一覧へ戻り（一覧を読み直して頭から）、もう一度 Esc で板を閉じる', async () => {
		mount();
		await openBell();
		const calls = feed.list.mock.calls.length;
		filterBtn().click();
		await settle();
		list().scrollTop = 30;
		back().click();
		await settle();
		expect(nl().classList.contains('filtering')).toBe(false);
		expect(main().inert).toBe(false);
		expect(filterPane().inert).toBe(true);
		expect(filterBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(filterBtn());
		expect(feed.list).toHaveBeenCalledTimes(calls + 1);
		expect(list().scrollTop).toBe(0);
		// フィルタのボタンをもう一度押しても戻る
		filterBtn().click();
		await settle();
		filterBtn().click();
		await settle();
		expect(nl().classList.contains('filtering')).toBe(false);
		filterBtn().click();
		await settle();
		esc();
		await settle();
		expect(nl().classList.contains('filtering')).toBe(false);
		expect(chromeApi.sheetOpen.value).toBe(true);
		esc();
		await settle();
		expect(chromeApi.sheetOpen.value).toBe(false);
		expect(bell().getAttribute('aria-expanded')).toBe('false');
	});

	test('タブとフィルタは、開き直しても覚えている（フィルタの 2 枚目は閉じて開き直す）', async () => {
		mount();
		await openBell();
		tab('hatask').click();
		await settle();
		filterBtn().click();
		await settle();
		await toggle('reaction', false);
		bell().click();
		await settle();
		frames(16);
		await openBell();
		expect(chromeApi.sheetKey.value).toBe('bell');
		expect(feed.list).toHaveBeenLastCalledWith('hatask');
		expect(tab('hatask').getAttribute('aria-pressed')).toBe('true');
		expect(nl().classList.contains('filtering')).toBe(false);
		expect(filterBtn().getAttribute('aria-pressed')).toBe('true');
		filterBtn().click();
		await settle();
		expect(switchOf('reaction').checked).toBe(false);
	});
});

describe('CSS（モック index.html の .nl-*・.nf-text・.mn-switch）', () => {
	const src = readFileSync(resolve(__dirname, 'VNotifySheet.vue'), 'utf8');

	test('一覧とフィルタの値・時間・イージングはモックのまま（287〜318 行）', () => {
		for (const line of [
			'.nl { position: relative; min-height: 0; overflow: hidden; }',
			'.nl-track { position: absolute; inset: 0; display: grid; grid-template-columns: 100% 100%; transition: transform .38s cubic-bezier(.2,.8,.2,1); }',
			'.nl.filtering .nl-track { transform: translateX(-100%); }',
			'.nl-pane { min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }',
			'.nl-main { grid-template-rows: auto minmax(0, 1fr); }',
			'.nl-tabs { padding: 2px 6px 8px; display: flex; justify-content: center; }',
			'.nl-list { min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; padding: 0 4px 10px; mask-image: linear-gradient(#000 calc(100% - 14px), transparent); }',
			'.nl-list::-webkit-scrollbar { display: none; }',
			'.nl-day { margin: 0; padding: 12px 10px 4px; font-size: 11.5px; font-weight: 600; color: var(--ink-dim); }',
			'.nl-day:first-child { padding-top: 2px; }',
			'.nl-row { position: relative; width: 100%; display: flex; gap: 11px; align-items: flex-start; padding: 9px 26px 9px 8px; border: 0; border-radius: 16px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }',
			'.nl-row:hover { background: rgba(255,255,255,.07); }',
			'.nl-row:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }',
			'.nl-row .nf-title { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 13px; line-height: 1.35; word-break: auto-phrase; }',
			'.nl-row .nf-body { margin-top: 2px; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; line-height: 1.4; word-break: auto-phrase; }',
			'.nl-top { display: flex; align-items: baseline; gap: 8px; }',
			'.nl-top .nf-title { flex: 1; min-width: 0; }',
			'.nl-time { flex: none; font-size: 11px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }',
			'.nl-dot { position: absolute; right: 10px; top: 50%; width: 8px; height: 8px; margin-top: -4px; border-radius: 50%; background: #ffb36b; }',
			'.nl-empty { margin: 28px 16px; text-align: center; font-size: 13px; color: var(--ink-dim); }',
			'.nl-filter { grid-template-rows: auto auto minmax(0, 1fr); padding: 0 4px; }',
			'.nl-fhead { display: flex; align-items: center; gap: 6px; padding: 4px 6px 6px; }',
			'.nl-fhead h3 { margin: 0; font-size: 13.5px; font-weight: 600; }',
			'.nl-quick { display: flex; gap: 8px; justify-content: center; padding: 2px 0 10px; }',
			'.nl-quick .glass-btn { min-width: 84px; font-size: 12.5px; }',
			'.nl-groups { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; display: grid; gap: 14px; align-content: start; padding: 0 6px 12px; }',
			'.nl-groups::-webkit-scrollbar { display: none; }',
			'.nl-group { display: grid; gap: 6px; }',
			'.nl-group h4 { margin: 0; padding: 0 4px; font-size: 11.5px; font-weight: 600; color: var(--ink-dim); }',
			'.nl-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 46px; padding: 6px 14px; border: 1px solid rgba(255,255,255,.1); border-radius: 18px; font-size: 13px; cursor: pointer; }',
			'@media (prefers-reduced-motion: reduce) { .nl-track { transition: none; } .nl-pane { transition: opacity .2s; } }',
		]) expect(src).toContain(line);
	});

	test('鐘の板の行の文は、語の途中で折り返さない（.nl-row の題と本文に word-break: auto-phrase）', () => {
		for (const sel of ['.nl-row .nf-title', '.nl-row .nf-body']) {
			const rule = src.match(new RegExp(`${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`));
			expect(rule?.[1]).toContain('word-break: auto-phrase;');
		}
	});

	test('行の字（344〜346 行・48 行）と入り切り（992〜996 行）はモックのまま', () => {
		for (const line of [
			'.nf-text { min-width: 0; flex: 1; }',
			'.nf-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
			'.nf-body { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
			'.nf-text { font-family: var(--font-content); }',
			'.mn-switch { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; margin: 0; border-radius: 999px; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.2); position: relative; cursor: pointer; transition: background .25s, border-color .25s; flex: none; }',
			'.mn-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #f4efe8; box-shadow: 0 1px 3px rgba(0,0,0,.4); transition: transform .25s cubic-bezier(.2,.8,.2,1); }',
			'.mn-switch:checked { background: rgba(255,170,90,.55); border-color: rgba(255,200,140,.7); }',
			'.mn-switch:checked::after { transform: translateX(16px); }',
			'.mn-switch:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }',
		]) expect(src).toContain(line);
	});
});
