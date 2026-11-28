/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { HataGoesBridge } from '@/utility/hatagoes-context.js';

const fixture = vi.hoisted(() => ({ api: vi.fn(), popup: vi.fn(), push: vi.fn(), pushByPath: vi.fn(), staff: true }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: fixture.push, pushByPath: fixture.pushByPath, replace: vi.fn(), replaceByPath: vi.fn() }) }));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: vi.fn(async () => vi.fn()) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'staff' }, iAmModerator: true }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/os.js', () => ({ popup: fixture.popup, popupMenu: vi.fn(), toast: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/hatafeed.js', async () => ({ hataFeedUnreadCount: (await import('vue')).ref(0), creatableCategoryKeys: [] }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/components/MkHataskeyNotificationToasts.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HataFeedDisplaySettings.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedMobile.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookIssueDetail.vue', () => ({ default: { template: '<div data-full-detail/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookRoadmap.vue', () => ({ default: { template: '<div data-roadmap/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookBeta.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedIssueAdmin.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['compact', 'issueId', 'projectId'], emits: ['close', 'openIssue'], setup: (props, { emit }) => () => hh('div', { 'data-manage': props.issueId ?? '', 'data-compact': String(props.compact) }, [hh('button', { 'data-close': '', onClick: () => emit('close') }), hh('button', { 'data-open-issue': '', onClick: () => emit('openIssue', 'i147') })]) }) };
});
vi.mock('@/components/hatafeed/HataFeedLookHome.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['arrangement'], emits: ['issue', 'navigate'], setup: (props, { emit }) => () => hh('div', { 'data-home': props.arrangement }, [hh('button', { 'data-todo': '', onClick: () => emit('issue', 'i147') })]) }) };
});
vi.mock('@/components/hatafeed/HataFeedLookIssues.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['compact', 'detailOpen', 'selectedId'], emits: ['update:detailOpen', 'select'], setup: (props, { emit }) => () => hh('div', { 'data-issues': '', 'data-compact': String(props.compact), 'data-open': String(props.detailOpen), 'data-selected': props.selectedId }, [hh('button', { 'data-back': '', onClick: () => emit('update:detailOpen', false) })]) }) };
});
import HataFeed from './hatafeed.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeedProjectId, hataFeedTab } from '@/utility/hatafeed-ui.js';

let cleanup: (() => void) | undefined;
let size = 760;
let resize = () => {};

beforeEach(() => {
	size = 760;
	fixture.staff = true;
	fixture.pushByPath.mockReset();
	hataFeedProjectId.value = null;
	hataFeedTab.value = 'home';
	fixture.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixture.push.mockReset();
	fixture.api.mockReset().mockImplementation(async (endpoint: string) => {
		if (endpoint.endsWith('/available')) return { available: true, isStaff: fixture.staff };
		if (endpoint.endsWith('/notifications')) return { unreadCount: 0 };
		if (endpoint.endsWith('/emoji-quota')) return { limit: 5, remaining: 5 };
		return [];
	});
	vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resize = callback; } observe() {} unobserve() {} disconnect() {} });
	Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => size });
});
afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	vi.unstubAllGlobals();
	Reflect.deleteProperty(window.HTMLElement.prototype, 'clientWidth');
});

async function settle() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

async function mount() {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const requestedTab = ref('home');
	let bridge: HataGoesBridge | undefined;
	const app = createApp(defineComponent({ setup: () => () => h(HataFeed, { embedded: true, paneActive: true, requestedTab: requestedTab.value, onTabChange: (tab: string) => { requestedTab.value = tab; } }) }));
	app.provide(HATA_GOES_HOST, { active: ref(true), newLook: ref('night'), wide: ref(true), windowed: ref(true), changed: vi.fn(), register: (_app: string, value: HataGoesBridge) => { bridge = value; return () => {}; } } as never);
	app.component('MkTime', { template: '<time/>' });
	app.component('MkUserName', { template: '<span/>' });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await vi.waitFor(() => expect(target.querySelector('main [data-home]')).not.toBeNull());
	await settle();
	return { target, requestedTab, bridge: () => bridge! };
}

describe('HataFeed in a deck window (new design)', () => {
	test('窓の幅でホームの並びが変わる（760 は2列・広げると PC・狭めると1列）', async () => {
		const { target } = await mount();
		const home = () => target.querySelector<HTMLElement>('[data-home]')!.dataset.home;
		expect(home()).toBe('compact');
		// 最低の高さ（730px）はホームだけ。ほかの画面は低い窓でも下の入力欄が切れない
		expect(target.querySelector<HTMLElement>('main[data-look-home="true"]')?.dataset.lookTab).toBe('home');
		expect(target.querySelectorAll('[data-look-compact="true"]')).toHaveLength(2);
		size = 1400;
		resize();
		await settle();
		expect(home()).toBe('wide');
		expect(target.querySelectorAll('[data-look-compact="true"]')).toHaveLength(0);
		size = 480;
		resize();
		await settle();
		expect(home()).toBe('single');
	});

	test('対応が必要から開くと、その詳細を窓の中で開く。← ・タブの押し直し・別のタブで閉じる', async () => {
		const { target, requestedTab, bridge } = await mount();
		const issues = () => target.querySelector<HTMLElement>('[data-issues]')!;
		const open = async () => { target.querySelector<HTMLButtonElement>('[data-todo]')!.click(); await settle(); };
		await open();
		expect(requestedTab.value).toBe('issues');
		expect([issues().dataset.compact, issues().dataset.open, issues().dataset.selected]).toEqual(['true', 'true', 'i147']);
		// 住所は変えない（全画面の詳細ではない）
		expect(fixture.push).not.toHaveBeenCalled();
		issues().querySelector<HTMLButtonElement>('[data-back]')!.click();
		await settle();
		expect([issues().dataset.open, issues().dataset.selected]).toEqual(['false', 'i147']);
		// 見出しの「イシュー」をもう一度押したとき（シェルから）
		requestedTab.value = 'home';
		await settle();
		await open();
		expect(issues().dataset.open).toBe('true');
		bridge().reselect!();
		await settle();
		expect(issues().dataset.open).toBe('false');
		// 別のタブへ移ってから戻ると、一覧から
		requestedTab.value = 'home';
		await settle();
		await open();
		expect(issues().dataset.open).toBe('true');
		requestedTab.value = 'roadmap';
		await settle();
		expect(target.querySelector('[data-roadmap]')).not.toBeNull();
		requestedTab.value = 'issues';
		await settle();
		expect(issues().dataset.open).toBe('false');
	});

	// 段階5：イシューの管理。イシューのタブの中で開き、ほかのタブ・タブの押し直し・「イシューの画面へ」で閉じる
	test('＋の「イシューの管理」で開き、閉じる道はどれもイシューの画面へ戻る', async () => {
		const { target, requestedTab, bridge } = await mount();
		const manage = () => target.querySelector<HTMLElement>('[data-manage]');
		const open = async () => { void bridge().create('admin'); await settle(); };
		await open();
		expect(requestedTab.value).toBe('issues');
		expect([manage()!.dataset.manage, manage()!.dataset.compact]).toEqual(['', 'true']);
		manage()!.querySelector<HTMLButtonElement>('[data-close]')!.click();
		await settle();
		expect(manage()).toBeNull();
		expect(target.querySelector('[data-issues]')).not.toBeNull();
		await open();
		bridge().reselect!();
		await settle();
		expect(manage()).toBeNull();
		await open();
		requestedTab.value = 'home';
		await settle();
		requestedTab.value = 'issues';
		await settle();
		expect(manage()).toBeNull();
		// 管理から、そのイシューの画面へ（狭い窓では詳細を開いて出す）
		await open();
		manage()!.querySelector<HTMLButtonElement>('[data-open-issue]')!.click();
		await settle();
		const issues = target.querySelector<HTMLElement>('[data-issues]')!;
		expect([issues.dataset.open, issues.dataset.selected]).toEqual(['true', 'i147']);
		// 広い画面では3列
		size = 1400;
		resize();
		await settle();
		await open();
		expect([manage()!.dataset.manage, manage()!.dataset.compact]).toEqual(['i147', 'false']);
	});

	test('モデレーターでない人には、管理は出さない', async () => {
		fixture.staff = false;
		const { target, bridge } = await mount();
		void bridge().create('admin');
		await settle();
		expect(target.querySelector('[data-manage]')).toBeNull();
		expect(target.querySelector('[data-home]')).not.toBeNull();
	});
});
