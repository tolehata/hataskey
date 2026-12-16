/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, defineComponent, h, nextTick, onUnmounted, provide, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { notificationTypes } from 'cherrypick-js';
import Notifications from './notifications.vue';
import { hataNotificationView, readHataNotificationView, setHataNotificationView } from '@/utility/hatasaba-device-prefs.js';
import { miLocalStorage } from '@/local-storage.js';
import { createNavbarPullRefresh, navbarPullRefreshKey, notificationNavbarPullKey } from '@/utility/navbar-pull-refresh.js';
import { prefer } from '@/preferences.js';
import { HATA_SLIDING_PILL_EASING, HATA_SLIDING_PILL_MS } from '@/utility/hata-sliding-pill.js';
import type { App, PropType, Ref, WritableComputedRef } from 'vue';

const mocks = vi.hoisted(() => ({
	popupMenu: vi.fn(), apiWithDialog: vi.fn(), refreshUnread: vi.fn(),
	brandReload: vi.fn(), notesReload: vi.fn().mockResolvedValue(undefined), navbarReload: vi.fn().mockResolvedValue(undefined),
	concrntEnabled: false, concrntReload: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => ({ i18n: { ts: {
	filter: 'filter', reload: 'reload', markAllAsRead: 'markAllAsRead', notifications: 'notifications',
	pullDownToRefresh: 'Pull to refresh', releaseToRefresh: 'Release to refresh', refreshing: 'Refreshing',
	mentions: 'Mentions', directNotes: 'Direct notes',
	_notification: { _types: new Proxy({}, { get: (_, key) => String(key) }) },
	_hata: {
		_notificationBrands: { all: 'All', standard: 'Standard', hatady: 'Hatady', hatask: 'Hatask', hataFeed: 'HataFeed' },
		_hatady: { _notification: new Proxy({}, { get: (_, key) => String(key) }) },
		_notificationFilter: { botNotifications: 'bots', types: 'types', hatadyTypes: 'hatadyTypes', otherHatask: 'otherHatask', selectAll: 'selectAll', clearSelection: 'clearSelection' },
	},
} } }))().i18n));
vi.mock('@/os.js', () => ({ popupMenu: mocks.popupMenu, apiWithDialog: mocks.apiWithDialog }));
vi.mock('@/i.js', () => ({ $i: { id: 'owner-a' } }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: mocks.refreshUnread }));
vi.mock('@/preferences.js', async () => { const { ref } = await import('vue'); return { prefer: { r: { notificationExcludeBots: ref(false), enablePullToRefresh: ref(true) }, s: { enablePullToRefresh: true } } }; });
// 切断の帯はこの試験の外（notifications.connection-status.test.ts）。ページを置き場にせず、帯のボタンや status をタブ・更新の案内と混ぜない
vi.mock('@/utility/connection-status.js', async () => { const { ref } = await import('vue'); return { connectionStatus: { stripOpen: ref(false) }, useConnectionHost: () => ref(false) }; });
vi.mock('@/utility/touch.js', async () => ({ isHorizontalSwipeSwiping: (await import('vue')).ref(false) }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {
	constructor(public endpoint: string, public options: { limit: number; params?: { visibility: string } }) {}
	reload() { return mocks.notesReload(this.endpoint, this.options.params?.visibility); }
} }));
vi.mock('@/utility/concrnt/runtime.js', () => ({ concrntState: {
	get connection() { return mocks.concrntEnabled ? {} : null; },
	settings: { get enabled() { return mocks.concrntEnabled; } },
} }));
vi.mock('@/components/concrnt/ConcrntNotificationList.vue', () => ({
	__esModule: true,
	default: defineComponent({
		setup(_props, { expose }) {
			expose({ reload: mocks.concrntReload });
			return () => h('div', { 'data-concrnt-list': '' });
		},
	}),
}));
vi.mock('@/components/MkStreamingNotificationsTimeline.vue', async () => {
	const { default: MkPullToRefresh } = await import('@/components/MkPullToRefresh.vue');
	const { prefer } = await import('@/preferences.js');
	return { default: defineComponent({
		props: ['brand', 'includeBrands', 'includeHataskApp', 'excludeBots', 'excludeTypes', 'includeHatadySubtypes', 'pullToRefresh', 'active'],
		setup(props, { expose }) {
			expose({ reload: mocks.brandReload });
			const content = () => h('div', {
				'data-timeline': '', 'data-brand': props.brand, 'data-bots': String(props.excludeBots),
				'data-brands': JSON.stringify(props.includeBrands), 'data-hatask-app': String(props.includeHataskApp),
				'data-exclude-types': JSON.stringify(props.excludeTypes),
				'data-hatady-subtypes': JSON.stringify(props.includeHatadySubtypes),
				'data-active': String(props.active),
			});
			return () => prefer.s.enablePullToRefresh && props.pullToRefresh !== false
				? h(MkPullToRefresh, { refresher: mocks.brandReload, 'data-inline-pull': '' }, { default: content })
				: h('div', [content()]);
		},
	}) };
});
vi.mock('@/components/MkNotesTimeline.vue', async () => {
	const { default: MkPullToRefresh } = await import('@/components/MkPullToRefresh.vue');
	const { prefer } = await import('@/preferences.js');
	return { default: defineComponent({
		props: ['paginator', 'notification', 'pullToRefresh'],
		setup(props) {
			const content = () => h('div', {
				'data-notes-timeline': '', 'data-endpoint': props.paginator.endpoint,
				'data-limit': String(props.paginator.options.limit),
				'data-visibility': props.paginator.options.params?.visibility ?? '',
				'data-notification': String(props.notification),
			});
			return () => prefer.s.enablePullToRefresh && props.pullToRefresh !== false
				? h(MkPullToRefresh, { refresher: () => props.paginator.reload() }, { default: content })
				: h('div', [content()]);
		},
	}) };
});

type HeaderAction = { text: string; handler: (ev: MouseEvent) => void };
type FilterItem = { text?: string; type?: string; ref?: WritableComputedRef<boolean>; action?: () => void };
const PageWithHeader = defineComponent({
	props: { actions: { type: Array as PropType<HeaderAction[]>, required: true } },
	setup(props, { slots }) {
		return () => h('div', [
			...props.actions.map(action => h('button', { 'data-action': action.text, onClick: action.handler }, action.text)),
			slots.default?.(),
		]);
	},
});
const mounted: Array<{ app: App; container: HTMLDivElement }> = [];

function mountPage(mobile?: Ref<boolean>, pageProps: { active?: boolean } = {}) {
	const app = createApp({ setup() {
		const navbarPull = createNavbarPullRefresh(ref(false), ref(false), { refresher: mocks.navbarReload });
		provide(navbarPullRefreshKey, navbarPull);
		if (mobile) provide(notificationNavbarPullKey, { mobile, motion: ref(false) });
		onUnmounted(navbarPull.dispose);
		return () => h(Notifications, { disableRefreshButton: true, ...pageProps });
	} });
	app.component('PageWithHeader', PageWithHeader);
	app.component('MkLoading', { template: '<span>Refreshing</span>' });
	const container = window.document.createElement('div');
	container.style.overflowY = 'auto';
	window.document.body.append(container);
	app.mount(container);
	mounted.push({ app, container });
	return {
		container,
		get capsule() { return container.querySelector<HTMLElement>('[data-notification-capsule]'); },
		get timeline() { return container.querySelector<HTMLElement>('[data-timeline]')!; },
		get notesTimeline() { return container.querySelector<HTMLElement>('[data-notes-timeline]'); },
		get tabs() { return [...container.querySelectorAll<HTMLButtonElement>('button[aria-label]')]; },
		menu(): FilterItem[] {
			container.querySelector<HTMLButtonElement>('[data-action="filter"]')!.click();
			return mocks.popupMenu.mock.calls.at(-1)![0] as FilterItem[];
		},
	};
}

function switchFor(page: ReturnType<typeof mountPage>, text: string) {
	return page.menu().find(item => item.text === text)!.ref!;
}

beforeEach(() => {
	mocks.apiWithDialog.mockReset().mockResolvedValue(undefined);
	mocks.refreshUnread.mockReset().mockResolvedValue(undefined);
	mocks.brandReload.mockReset().mockResolvedValue(undefined);
	mocks.concrntEnabled = false;
	prefer.s.enablePullToRefresh = true;
	prefer.r.enablePullToRefresh.value = true;
	prefer.s.animation = false;
	setHataNotificationView({ brand: 'all', includeBrands: null, includeTypes: null, includeHatadySubtypes: null, includeHataskApp: true, excludeBots: false });
});

test('the notification list is treated as shown when the page omits active', async () => {
	const page = mountPage();
	await nextTick();
	expect(page.timeline.dataset.active).toBe('true');
});

test('an inactive page (a Hataskey UI V glass panel that is not settled) tells the list not to mark notifications as read', async () => {
	const page = mountPage(undefined, { active: false });
	await nextTick();
	expect(page.timeline.dataset.active).toBe('false');
});

test('mark all as read refreshes the captured account count only after a successful request', async () => {
	const page = mountPage();
	page.container.querySelector<HTMLButtonElement>('[data-action="markAllAsRead"]')!.click();
	await nextTick();
	expect(mocks.apiWithDialog).toHaveBeenCalledExactlyOnceWith('notifications/mark-all-as-read', {});
	expect(mocks.refreshUnread).toHaveBeenCalledExactlyOnceWith('owner-a');
});

test('a failed mark all as read request leaves the unread count untouched', async () => {
	mocks.apiWithDialog.mockRejectedValue(new Error('failed'));
	const page = mountPage();
	page.container.querySelector<HTMLButtonElement>('[data-action="markAllAsRead"]')!.click();
	await nextTick();
	expect(mocks.refreshUnread).not.toHaveBeenCalled();
});
afterEach(() => {
	for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); }
	miLocalStorage.removeItem('hataNotificationView');
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.clearAllMocks();
});

function touch(target: EventTarget, type: string, y: number) {
	const event = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ screenX: 0, screenY: y, identifier: 1 }] });
	target.dispatchEvent(event);
}

async function pull(root: HTMLElement) {
	touch(root, 'touchstart', 0);
	touch(window, 'touchmove', 220);
	touch(window, 'touchend', 220);
	await vi.advanceTimersByTimeAsync(250);
}

test('a mobile Hataskey UI pull stretches the notification capsule and reloads the selected list once', async () => {
	vi.useFakeTimers();
	let finish!: () => void;
	mocks.brandReload.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
	const page = mountPage(ref(true));
	page.tabs[4].click(); await nextTick();

	touch(page.timeline, 'touchstart', 0);
	touch(window, 'touchmove', 40);
	await nextTick();
	expect(page.capsule?.dataset.pullPhase).toBe('pulling');
	expect(parseFloat(page.capsule!.style.getPropertyValue('--navbar-pull-height'))).toBeGreaterThan(0);
	expect(page.capsule?.querySelector('[role="status"]')?.textContent).toBe('Pull to refresh');
	expect(page.container.querySelector('[data-inline-pull]')).toBeNull();

	touch(window, 'touchmove', 140);
	await nextTick();
	expect(page.capsule?.dataset.pullPhase).toBe('ready');
	expect(page.capsule?.querySelector('[role="status"]')?.textContent).toBe('Release to refresh');
	expect(page.capsule?.querySelector('nav')?.inert).toBe(true);
	touch(window, 'touchend', 140);
	await vi.advanceTimersByTimeAsync(250);
	expect(page.capsule?.dataset.pullPhase).toBe('refreshing');
	expect(page.capsule?.querySelector('[role="status"]')?.textContent).toBe('Refreshing');
	expect(page.capsule?.style.getPropertyValue('--navbar-pull-height')).toBe('0px');
	expect(page.capsule?.querySelector('nav')?.inert).toBe(false);
	expect(mocks.brandReload).toHaveBeenCalledOnce();

	await pull(page.timeline);
	expect(mocks.brandReload).toHaveBeenCalledOnce();
	expect(mocks.navbarReload).not.toHaveBeenCalled();
	finish();
	await vi.advanceTimersByTimeAsync(1);
	expect(page.capsule?.dataset.pullPhase).toBeUndefined();
	expect(page.timeline.dataset.brand).toBe('hatady');
});

test('scrolling and short pulls do not refresh, and switching to desktop restores the list gesture', async () => {
	vi.useFakeTimers();
	const mobile = ref(true);
	const page = mountPage(mobile);
	page.container.scrollTop = 24;
	await pull(page.timeline);
	expect(page.capsule?.dataset.pullPhase).toBeUndefined();
	expect(mocks.brandReload).not.toHaveBeenCalled();
	page.container.scrollTop = 0;

	touch(page.timeline, 'touchstart', 0);
	touch(window, 'touchmove', 70);
	await nextTick();
	expect(page.capsule?.dataset.pullPhase).toBe('pulling');
	touch(window, 'touchend', 70);
	await vi.advanceTimersByTimeAsync(250);
	expect(page.capsule?.dataset.pullPhase).toBeUndefined();
	expect(mocks.brandReload).not.toHaveBeenCalled();

	mobile.value = false;
	await nextTick();
	expect(page.container.querySelector('[data-inline-pull]')).not.toBeNull();
	await pull(page.timeline);
	expect(mocks.brandReload).toHaveBeenCalledOnce();
	expect(page.capsule?.dataset.pullPhase).toBeUndefined();
});

test.each([['Mentions', undefined], ['Direct notes', 'specified']])('the mobile capsule reloads the %s paginator', async (label, visibility) => {
	vi.useFakeTimers();
	const page = mountPage(ref(true));
	page.tabs.find(button => button.getAttribute('aria-label') === label)!.click();
	await nextTick();
	await pull(page.notesTimeline!);
	expect(mocks.notesReload).toHaveBeenCalledExactlyOnceWith('notes/mentions', visibility);
	expect(mocks.brandReload).not.toHaveBeenCalled();
});

test('the mobile capsule reloads the Concrnt list when that tab is selected', async () => {
	mocks.concrntEnabled = true;
	const page = mountPage(ref(true));
	page.tabs.at(-1)!.click();
	await nextTick();
	await vi.dynamicImportSettled();
	vi.useFakeTimers();
	await pull(page.container.querySelector<HTMLElement>('[data-concrnt-list]')!);
	expect(mocks.concrntReload).toHaveBeenCalledOnce();
	expect(mocks.brandReload).not.toHaveBeenCalled();
	expect(mocks.notesReload).not.toHaveBeenCalled();
});

test('a branded notification pull refreshes once through the page timeline and preserves its filters', async () => {
	vi.useFakeTimers();
	let finish!: () => void;
	mocks.brandReload.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
	const page = mountPage();
	page.tabs[4].click(); await nextTick();
	switchFor(page, 'bots').value = false; await nextTick();
	const saved = miLocalStorage.getItem('hataNotificationView');
	const root = page.timeline.parentElement!;
	await pull(root);
	expect(mocks.brandReload).toHaveBeenCalledOnce();
	expect(mocks.navbarReload).not.toHaveBeenCalled();
	// A second pull while the first request is pending must not start another request.
	await pull(root);
	expect(mocks.brandReload).toHaveBeenCalledOnce();
	finish();
	await vi.advanceTimersByTimeAsync(250);
	expect(page.timeline.dataset.brand).toBe('hatady');
	expect(page.timeline.dataset.bots).toBe('true');
	expect(miLocalStorage.getItem('hataNotificationView')).toBe(saved);
});

test.each([['Mentions', ''], ['Direct notes', 'specified']])('%s pull refreshes its own paginator with a disabled ancestor controller', async (label, visibility) => {
	vi.useFakeTimers();
	const page = mountPage();
	page.tabs.find(button => button.getAttribute('aria-label') === label)!.click(); await nextTick();
	await pull(page.notesTimeline!.parentElement!);
	expect(mocks.notesReload).toHaveBeenCalledOnce();
	expect(mocks.notesReload).toHaveBeenCalledWith('notes/mentions', visibility || undefined);
	expect(mocks.brandReload).not.toHaveBeenCalled();
	expect(mocks.navbarReload).not.toHaveBeenCalled();
});

test.each([false, true])('disabling pull refresh leaves both lists inert (mobile Hataskey UI: %s)', async mobile => {
	vi.useFakeTimers();
	prefer.s.enablePullToRefresh = false;
	prefer.r.enablePullToRefresh.value = false;
	const page = mountPage(ref(mobile));
	await pull(page.timeline.parentElement!);
	page.tabs[1].click(); await nextTick();
	await pull(page.notesTimeline!.parentElement!);
	expect(mocks.brandReload).not.toHaveBeenCalled();
	expect(mocks.notesReload).not.toHaveBeenCalled();
	expect(mocks.navbarReload).not.toHaveBeenCalled();
	expect(page.capsule?.dataset.pullPhase).toBeUndefined();
});

test('seven capsules show only the selected label and persist the selected brand on this device', async () => {
	const page = mountPage();
	const buttons = page.tabs;
	expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['All', 'Mentions', 'Direct notes', 'Standard', 'Hatady', 'Hatask', 'HataFeed']);
	expect(buttons.filter(button => button.textContent?.trim())).toHaveLength(1);
	buttons[4].click(); await nextTick();
	expect(page.timeline.dataset.brand).toBe('hatady');
	expect(buttons.filter(button => button.textContent?.trim()).map(button => button.textContent?.trim())).toEqual(['Hatady']);
	expect(buttons.filter(button => button.getAttribute('aria-current') === 'page')).toEqual([buttons[4]]);
	expect(JSON.parse(miLocalStorage.getItem('hataNotificationView')!).brand).toBe('hatady');
	expect(mountPage().timeline.dataset.brand).toBe('hatady');
});

test('mention and direct note tabs use their own paginator and preserve the saved brand and filters', async () => {
	const page = mountPage();
	page.tabs[4].click(); await nextTick();
	switchFor(page, 'bots').value = false;
	await nextTick();
	const savedBeforeNotes = miLocalStorage.getItem('hataNotificationView');
	page.tabs[1].click(); await nextTick();
	expect(page.timeline).toBeNull();
	expect(page.notesTimeline?.dataset).toMatchObject({ endpoint: 'notes/mentions', limit: '10', notification: 'false' });
	expect(page.notesTimeline?.getAttribute('data-visibility')).toBe('');
	expect(page.tabs.filter(button => button.textContent?.trim()).map(button => button.textContent?.trim())).toEqual(['Mentions']);
	expect(page.tabs[1].getAttribute('aria-current')).toBe('page');
	expect(page.container.querySelector('[data-action="filter"]')).toBeNull();
	expect(page.container.querySelector('[data-action="markAllAsRead"]')).toBeNull();
	expect(miLocalStorage.getItem('hataNotificationView')).toBe(savedBeforeNotes);
	page.tabs[2].click(); await nextTick();
	expect(page.notesTimeline?.dataset).toMatchObject({ endpoint: 'notes/mentions', limit: '10', notification: 'true' });
	expect(page.notesTimeline?.getAttribute('data-visibility')).toBe('specified');
	expect(page.tabs.filter(button => button.textContent?.trim()).map(button => button.textContent?.trim())).toEqual(['Direct notes']);
	expect(page.container.querySelector('[data-action="filter"]')).toBeNull();
	expect(page.container.querySelector('[data-action="markAllAsRead"]')).toBeNull();
	expect(miLocalStorage.getItem('hataNotificationView')).toBe(savedBeforeNotes);
	page.tabs[4].click(); await nextTick();
	expect(page.timeline.dataset.brand).toBe('hatady');
	expect(page.timeline.dataset.bots).toBe('true');
	expect(page.container.querySelector('[data-action="filter"]')).not.toBeNull();
	expect(page.container.querySelector('[data-action="markAllAsRead"]')).not.toBeNull();
	page.tabs[1].click(); await nextTick();
	expect(mountPage().timeline.dataset.brand).toBe('hatady');
});

test('bot, standard type, and Hatady subtype switches persist together and preserve unknown saved fields', async () => {
	miLocalStorage.setItem('hataNotificationView', JSON.stringify({ futureOption: 'keep' }));
	const page = mountPage();
	switchFor(page, 'bots').value = false;
	switchFor(page, 'reaction').value = false;
	switchFor(page, 'mediaReaction').value = false;
	await nextTick();
	expect(page.timeline.dataset.bots).toBe('true');
	expect(JSON.parse(page.timeline.dataset.excludeTypes!)).toEqual(['reaction']);
	expect(JSON.parse(page.timeline.dataset.hatadySubtypes!)).not.toContain('mediaReaction');
	const saved = JSON.parse(miLocalStorage.getItem('hataNotificationView')!);
	expect(saved.futureOption).toBe('keep');
	expect(saved.excludeBots).toBe(true);
	expect(saved.includeTypes).not.toContain('reaction');
	expect(saved.includeHatadySubtypes).not.toContain('mediaReaction');
	expect(hataNotificationView.value.excludeBots).toBe(true);
});

test('select all and clear selection act on saved device filters', async () => {
	const page = mountPage();
	page.menu().find(item => item.text === 'clearSelection')!.action!();
	await nextTick();
	expect(page.timeline.dataset.excludeTypes).toBe(JSON.stringify(notificationTypes.filter(type => type !== 'hatady')));
	expect(page.timeline.dataset.hatadySubtypes).toBe('[]');
	expect(page.timeline.dataset.brands).toBe('[]');
	expect(page.timeline.dataset.hataskApp).toBe('false');
	page.menu().find(item => item.text === 'selectAll')!.action!();
	await nextTick();
	expect(page.timeline.dataset.excludeTypes).toBe('null');
	expect(page.timeline.dataset.hatadySubtypes).toBe('null');
	expect(page.timeline.dataset.brands).toBe('null');
	expect(page.timeline.dataset.hataskApp).toBe('true');
});

test('four category switches precede their own children and restore child choices after parent re-enable', async () => {
	const page = mountPage();
	const menu = page.menu();
	const labels = menu.map(item => item.text).filter(Boolean);
	expect(labels.indexOf('Standard')).toBeLessThan(labels.indexOf('app'));
	expect(labels.indexOf('Hatady')).toBeLessThan(labels.indexOf('mediaReaction'));
	expect(labels.indexOf('Hatask')).toBeLessThan(labels.indexOf('otherHatask'));
	expect(labels.indexOf('HataFeed')).toBeLessThan(labels.indexOf('hataFeed'));
	switchFor(page, 'mediaReaction').value = false;
	switchFor(page, 'Hatady').value = false;
	await nextTick();
	expect(JSON.parse(page.timeline.dataset.brands!)).not.toContain('hatady');
	expect(JSON.parse(page.timeline.dataset.hatadySubtypes!)).not.toContain('mediaReaction');
	switchFor(page, 'Hatady').value = true;
	await nextTick();
	expect(JSON.parse(page.timeline.dataset.brands!)).toContain('hatady');
	expect(JSON.parse(page.timeline.dataset.hatadySubtypes!)).not.toContain('mediaReaction');
});

test('the legacy Hatask app choice remains separate from the standard app choice', async () => {
	const page = mountPage();
	switchFor(page, 'app').value = false;
	await nextTick();
	expect(JSON.parse(page.timeline.dataset.excludeTypes!)).toContain('app');
	expect(page.timeline.dataset.hataskApp).toBe('true');
	switchFor(page, 'otherHatask').value = false;
	await nextTick();
	expect(page.timeline.dataset.hataskApp).toBe('false');
});

test('old saved child exclusions migrate to the Hatady parent gate and Hatask app child without enabling either', () => {
	miLocalStorage.setItem('hataNotificationView', JSON.stringify({ includeTypes: ['app', 'follow'] }));
	const first = readHataNotificationView();
	expect(first.includeBrands).toEqual(['standard', 'hatask', 'hataFeed']);
	expect(first.includeHataskApp).toBe(true);
	miLocalStorage.setItem('hataNotificationView', JSON.stringify({ includeTypes: ['follow'] }));
	const second = readHataNotificationView();
	expect(second.includeBrands).toEqual(['standard', 'hatask', 'hataFeed']);
	expect(second.includeHataskApp).toBe(false);
	miLocalStorage.setItem('hataNotificationView', JSON.stringify({ includeBrands: null, includeTypes: ['follow'], includeHataskApp: true }));
	expect(readHataNotificationView().includeBrands).toBeNull();
});

test('an unset device filter inherits the current account’s previous Bot choice once', async () => {
	const { prefer } = await import('@/preferences.js');
	prefer.r.notificationExcludeBots.value = true;
	miLocalStorage.removeItem('hataNotificationView');
	const page = mountPage(); await nextTick();
	expect(page.timeline.dataset.bots).toBe('true');
	expect(JSON.parse(miLocalStorage.getItem('hataNotificationView')!).excludeBots).toBe(true);
	prefer.r.notificationExcludeBots.value = false;
	expect(mountPage().timeline.dataset.bots).toBe('true');
});

// 旗鯖fork: 選んだタブのピンクのピルは 1 つで、切り替えると前のタブから新しいタブへ滑る
const restoreAfterPillTest: Array<() => void> = [];
afterEach(() => {
	for (const restore of restoreAfterPillTest.splice(0)) restore();
});

/** happy-dom は配置を計算しないので、選んだタブは字の分だけ広い 100px、ほかは 38px、余白と間は 4px として offset* を返す */
function simulateTabLayout() {
	const box = (el: HTMLElement) => {
		const nav = el.parentElement;
		if (el.tagName !== 'BUTTON' || nav?.tagName !== 'NAV') return null;
		let x = 4;
		for (const button of [...nav.children].filter(child => child.tagName === 'BUTTON')) {
			const w = button.getAttribute('aria-current') === 'page' ? 100 : 38;
			if (button === el) return { x, y: 4, w, h: 30 };
			x += w + 4;
		}
		return null;
	};
	const keys = { offsetLeft: 'x', offsetTop: 'y', offsetWidth: 'w', offsetHeight: 'h' } as const;
	for (const [prop, key] of Object.entries(keys)) {
		const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
		Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return box(this)?.[key] ?? 0; } });
		restoreAfterPillTest.push(() => {
			if (original) Object.defineProperty(HTMLElement.prototype, prop, original);
			else Reflect.deleteProperty(HTMLElement.prototype, prop);
		});
	}
}

const pillTimers = () => vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
const pillOf = (page: ReturnType<typeof mountPage>) => page.capsule!.querySelector<HTMLElement>('nav [data-pill-indicator]')!;
const labelsOf = (page: ReturnType<typeof mountPage>) => page.tabs.filter(button => button.textContent?.trim()).map(button => button.textContent?.trim());

test('one pill paints the selected tab and slides over to the newly chosen tab', async () => {
	pillTimers();
	simulateTabLayout();
	prefer.s.animation = true;
	const page = mountPage();
	await nextTick();
	const pill = pillOf(page);
	expect(pill.getAttribute('aria-hidden')).toBe('true');
	expect(page.capsule!.querySelector('nav')!.dataset.pillReady).toBe('true');
	expect(pill.style.transform).toBe('translate(4px, 4px)');
	expect(pill.style.width).toBe('100px');

	page.tabs[4].click(); await nextTick();
	expect(page.tabs.map(tab => tab.getAttribute('aria-current'))).toEqual([null, null, null, null, 'page', null, null]);
	expect(pill.style.transform).toBe('translate(4px, 4px)');
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS / 2);
	const x = Number(/^translate\(([\d.]+)px/.exec(pill.style.transform)![1]);
	expect(x).toBeGreaterThan(4);
	expect(x).toBeLessThan(172);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS);
	expect(pill.style.transform).toBe('translate(172px, 4px)');
	expect(pill.style.width).toBe('100px');
	expect(page.tabs.map(tab => tab.style.getPropertyValue('--hata-pill-cover'))).toEqual(['0', '0', '0', '0', '1', '0', '0']);
});

test('the old label closes while the new one opens, instead of vanishing at once', async () => {
	pillTimers();
	prefer.s.animation = true;
	const page = mountPage();
	page.tabs[4].click(); await nextTick();
	expect(labelsOf(page)).toEqual(['All', 'Hatady']);
	vi.advanceTimersByTime(HATA_SLIDING_PILL_MS + 100);
	expect(labelsOf(page)).toEqual(['Hatady']);
});

test.each(['the app setting', 'the system setting'])('with reduced motion (%s) the pill and the label switch at once', async which => {
	pillTimers();
	simulateTabLayout();
	prefer.s.animation = which === 'the system setting';
	if (which === 'the system setting') {
		const spy = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
			matches: query.includes('prefers-reduced-motion: reduce'), media: query, onchange: null,
			addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
		}) as MediaQueryList);
		restoreAfterPillTest.push(() => spy.mockRestore());
	}
	const page = mountPage();
	await nextTick();
	page.tabs[4].click(); await nextTick();
	expect(pillOf(page).style.transform).toBe('translate(172px, 4px)');
	expect(labelsOf(page)).toEqual(['Hatady']);
});

test('the label opens and closes on the same timing as the pill', () => {
	const source = readFileSync(resolve(process.cwd(), 'src/components/HataPillLabel.vue'), 'utf8');
	expect(source).toContain(`$htk-pill-motion: ${HATA_SLIDING_PILL_MS}ms ${HATA_SLIDING_PILL_EASING};`);
});
