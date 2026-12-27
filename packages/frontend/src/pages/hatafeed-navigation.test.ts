/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import type { HataGoesBridge } from '@/utility/hatagoes-context.js';
import type { HataFeedTab } from '@/utility/hatafeed-ui.js';

const fixture = vi.hoisted(() => ({
	guide: vi.fn(), stopGuide: vi.fn(), api: vi.fn(), popup: vi.fn(), push: vi.fn(), mainPush: vi.fn(), changed: vi.fn(), reload: vi.fn(async () => {}),
	ownIssues: [] as unknown[], ownRequests: [] as unknown[], projects: [] as Record<string, unknown>[], path: '/hatafeed',
}));
vi.mock('@/router.js', () => ({
	useRouter: () => ({ push: fixture.push, pushByPath: vi.fn(), replace: vi.fn(), replaceByPath: vi.fn(), getCurrentFullPath: () => fixture.path }),
	mainRouter: { pushByPath: fixture.mainPush },
}));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: fixture.guide }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' }, iAmModerator: true }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref: r } = await import('vue');
	return { useHataFeedScope: () => ({ theme: r('day'), light: r(true), attrs: r({ 'data-hatady-theme': 'look', style: {} }) }) };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/os.js', () => ({ popup: vi.fn(), popupMenu: vi.fn(), toast: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => fixture.popup }));
vi.mock('@/utility/hatafeed.js', async () => ({ hataFeedUnreadCount: (await import('vue')).ref(0), creatableCategoryKeys: [] }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/components/HataFeedDisplaySettings.vue', () => ({ default: { name: 'HataFeedDisplaySettings', template: '<div/>' } }));
vi.mock('@/components/HataFeedProjectSheet.vue', () => ({ default: { name: 'HataFeedProjectSheet', template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedIssueAdmin.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedEmojiDesk.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedEmojiRequestDialog.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedEmojiChangeDialog.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookRoadmap.vue', () => ({ default: { template: '<div data-roadmap/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookBeta.vue', () => ({ default: { template: '<div data-beta/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookIssues.vue', () => ({ default: { template: '<div data-issues/>' } }));
vi.mock('@/components/hatafeed/HataFeedMobile.vue', () => ({ default: { template: '<div data-mobile/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookIssueDetail.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['issueId'], setup: (props, { expose }) => { expose({ reload: fixture.reload }); return () => hh('div', { 'data-detail': props.issueId }); } }) };
});
vi.mock('@/components/hatafeed/HataFeedLookHome.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['projectId'], emits: ['navigate'], setup: (props, { emit, expose }) => { expose({ reload: fixture.reload }); return () => hh('div', { 'data-home': props.projectId ?? '' }, ['beta', 'issues'].map(tab => hh('button', { 'data-go': tab, onClick: () => emit('navigate', tab) }))); } }) };
});
import HataFeed from './hatafeed.vue';
import HataFeedBetaPage from './hatafeed-beta.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeedProjectId, hataFeedTab, registerHataFeedNoticeHost } from '@/utility/hatafeed-ui.js';

const cleanups: (() => void)[] = [];
let notices: string[] = [];

beforeEach(() => {
	for (const mock of [fixture.push, fixture.mainPush, fixture.changed, fixture.stopGuide, fixture.reload]) mock.mockReset();
	fixture.reload.mockResolvedValue(undefined);
	fixture.guide.mockReset().mockResolvedValue(fixture.stopGuide);
	fixture.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixture.ownIssues = [];
	fixture.ownRequests = [];
	fixture.projects = [{ id: 'official', name: 'Hataskey', isOfficial: true }, { id: 'second', name: '2つめ', isOfficial: false, ownerId: 'x' }];
	fixture.path = '/hatafeed';
	hataFeedProjectId.value = null;
	hataFeedTab.value = 'home';
	notices = [];
	cleanups.push(registerHataFeedNoticeHost({ active: () => true, notify: message => notices.push(message) }));
	fixture.api.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		if (endpoint.endsWith('/available')) return { available: true, isStaff: true };
		if (endpoint.endsWith('/projects')) return fixture.projects;
		if (endpoint.endsWith('/notifications')) return { unreadCount: 0 };
		if (endpoint.endsWith('/emoji-quota')) return { limit: 5, remaining: 5 };
		if (endpoint === 'hata/feedback/issues' && params.createdById === 'me') return fixture.ownIssues;
		if (endpoint.endsWith('/emoji-requests') && params.mine) return fixture.ownRequests;
		return [];
	});
	vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanups.splice(0).forEach(fn => fn()); vi.unstubAllGlobals(); });

async function settle() { for (let i = 0; i < 16; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(options: { embedded?: boolean; beta?: boolean; initialTab?: HataFeedTab; tab?: string; issueId?: string; wide?: boolean } = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const paneActive = ref(true), shown = ref(true);
	const names: string[] = [];
	let bridge: HataGoesBridge | undefined;
	const app = createApp(defineComponent({ setup: () => () => h(KeepAlive, {}, { default: () => !shown.value ? h('main', { 'data-elsewhere': '' }) : options.embedded === false ? h(options.beta ? HataFeedBetaPage : HataFeed) : h(HataFeed, {
		embedded: true, paneActive: paneActive.value, requestedTab: options.tab ?? 'home', initialTab: options.initialTab, issueId: options.issueId,
		onAppearanceChange: (value: { projectName?: string }) => { names.push(value.projectName ?? ''); },
	}) }) }));
	if (options.embedded !== false) app.provide(HATA_GOES_HOST, { active: ref(true), newLook: ref('night'), wide: ref(options.wide ?? true), windowed: ref(false), changed: fixture.changed, register: (_app: string, value: HataGoesBridge) => { bridge = value; return () => {}; } } as never);
	app.component('MkTime', { template: '<time/>' });
	app.component('MkUserName', { template: '<span/>' });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await settle();
	return { target, paneActive, shown, names, bridge: () => bridge! };
}

describe('HataFeed の画面（Hatask のシェルの中）', () => {
	// 単独の画面はやめた。シェルの外のルーターから開かれても、行き止まりにしない
	test.each([
		{ beta: false, path: '/hatafeed/i1#c2' },
		{ beta: true, path: '/hatafeed/beta' },
	])('シェルの外で開かれたら、Hatask の中の HataFeed へ送る（$path）', async ({ beta, path }) => {
		fixture.path = path;
		const { target } = await mount({ embedded: false, beta });
		expect(fixture.mainPush.mock.calls).toEqual([[path]]);
		expect(fixture.api).not.toHaveBeenCalled();
		expect(fixture.guide).not.toHaveBeenCalled();
		expect(target.querySelector('main')).toBeNull();
	});

	describe('最初の画面を出すまでの読み込み', () => {
		/** 名前の要求を、返す関数を呼ぶまで止める */
		function hold(suffix: string) {
			const answer = fixture.api.getMockImplementation()!;
			let open = () => {};
			const gate = new Promise<void>(resolve => { open = resolve; });
			fixture.api.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
				if (endpoint.endsWith(suffix)) await gate;
				return answer(endpoint, params);
			});
			return async () => { open(); await settle(); };
		}

		test('権限とプロジェクトは並べて読む', async () => {
			const open = hold('/available');
			const { target } = await mount();
			expect(fixture.api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['hata/feedback/projects', 'hata/feedback/available']);
			expect(target.querySelector('[data-home]')).toBeNull();
			await open();
			expect(target.querySelector('[data-home="official"]')).not.toBeNull();
		});

		test('絵文字の残り数や申請を待たずに画面を出し、案内はそれらを読み終えてから出す', async () => {
			fixture.ownRequests = [{ id: 'r', status: 'approved' }];
			const open = hold('/emoji-quota');
			const { target, paneActive, bridge } = await mount();
			expect(target.querySelector('[data-home="official"]')).not.toBeNull();
			// ＋メニューからの作成も、読み終わりを待たずに開ける
			await bridge().create!('issue');
			await settle();
			expect(fixture.popup).toHaveBeenCalled();
			// 読み終わる前に画面へ戻っても、案内の種類を決めつけて出さない
			paneActive.value = false; await settle();
			paneActive.value = true; await settle();
			expect(fixture.guide).not.toHaveBeenCalled();
			await open();
			expect(fixture.guide).toHaveBeenCalledOnce();
			expect(fixture.guide.mock.calls[0][0]).toMatchObject({ hasExistingActivity: true });
		});

		test('裏の読み込みに失敗しても画面は出したままにし、案内は出さない', async () => {
			const answer = fixture.api.getMockImplementation()!;
			fixture.api.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => { if (endpoint.endsWith('/emoji-requests')) throw new Error('offline'); return answer(endpoint, params); });
			const { target } = await mount();
			expect(target.querySelector('[data-home="official"]')).not.toBeNull();
			expect(fixture.guide).not.toHaveBeenCalled();
		});

		test('使えない人には何も出さず、裏の読み込みもしない', async () => {
			fixture.api.mockImplementation(async (endpoint: string) => { if (endpoint.endsWith('/available')) return { available: false, isStaff: false }; throw new Error('denied'); });
			const { target } = await mount();
			expect(target.querySelector('[data-home], [data-mobile]')).toBeNull();
			expect(fixture.api).toHaveBeenCalledTimes(2);
			expect(fixture.guide).not.toHaveBeenCalled();
		});

		test.each([
			{ wide: true, tab: 'home', expected: 0 }, { wide: false, tab: 'home', expected: 0 }, { wide: true, tab: 'issues', expected: 1 },
		])('未読の数は、ホームが自分で読むときは重ねて読まない（$wide・$tab）', async ({ wide, tab, expected }) => {
			await mount({ wide, tab, initialTab: tab as HataFeedTab });
			expect(fixture.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/feedback/notifications')).toHaveLength(expected);
		});
	});

	test('シェルの中では送らない。旧い一覧・件数は読まない（陽性対照：プロジェクトは読む）', async () => {
		const { target } = await mount();
		expect(target.querySelector('[data-home="official"]')).not.toBeNull();
		expect(fixture.mainPush).not.toHaveBeenCalled();
		const endpoints = fixture.api.mock.calls.map(([endpoint]) => endpoint as string);
		expect(endpoints).toContain('hata/feedback/projects');
		expect(endpoints).not.toContain('hata/feedback/issues/status-counts');
		// イシューの一覧は、自分のものがあるかだけ
		expect(fixture.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/feedback/issues').map(([, params]) => params)).toEqual([{ projectId: 'official', createdById: 'me', includeClosed: true, limit: 1 }]);
	});

	test.each([
		{ wide: true, tab: 'home', selector: '[data-home]' },
		{ wide: true, tab: 'issues', selector: '[data-issues]' },
		{ wide: true, tab: 'roadmap', selector: '[data-roadmap]' },
		{ wide: true, tab: 'beta', selector: '[data-beta]' },
		{ wide: false, tab: 'issues', selector: '[data-mobile]' },
		{ wide: false, tab: 'beta', selector: '[data-mobile]' },
	])('幅 $wide のタブ $tab', async ({ wide, tab, selector }) => {
		const { target } = await mount({ wide, tab });
		expect([...target.querySelectorAll('[data-home], [data-issues], [data-roadmap], [data-beta], [data-mobile]')].map(el => el.matches(selector))).toEqual([true]);
	});

	test.each([
		{ requests: [], issues: [], expected: false },
		{ requests: [{ id: 'e1', status: 'approved' }], issues: [], expected: true },
		{ requests: [], issues: [{ id: 'i1' }], expected: true },
	])('案内：前から使っている人かどうかを渡す（$expected）', async ({ requests, issues, expected }) => {
		fixture.ownRequests = requests;
		fixture.ownIssues = issues;
		await mount();
		expect(fixture.guide).toHaveBeenCalledOnce();
		expect(fixture.guide.mock.calls[0][0]).toMatchObject({ isStaff: true, hasExistingActivity: expected });
	});

	test('自分のイシューを読めなくても、画面は開く', async () => {
		const read = fixture.api.getMockImplementation()!;
		fixture.api.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => { if (endpoint === 'hata/feedback/issues') throw new Error('x'); return read(endpoint, params); });
		const { target } = await mount();
		expect(target.querySelector('[data-home]')).not.toBeNull();
		expect(fixture.guide.mock.calls[0][0].hasExistingActivity).toBe(false);
	});

	test('案内は、見えなくなったら止める（ほかのアプリへ移ったとき・画面がしまわれたとき）', async () => {
		const { paneActive, shown } = await mount();
		const owner = fixture.guide.mock.calls[0][0];
		expect(owner.isActive()).toBe(true);
		paneActive.value = false;
		await settle();
		expect(fixture.stopGuide).toHaveBeenCalledTimes(1);
		expect(owner.isActive()).toBe(false);
		paneActive.value = true;
		await settle();
		fixture.stopGuide.mockClear();
		shown.value = false;
		await settle();
		expect(fixture.stopGuide).toHaveBeenCalledTimes(1);
	});

	test('設定はそのまま開く。プロジェクトを変えたら、名前を読み直す', async () => {
		const { bridge, names } = await mount();
		expect(names).toEqual(['プロジェクトがありません', 'Hataskey']);
		await bridge().openSettings!();
		const [component, , events] = fixture.popup.mock.calls[0];
		expect(component.name).toBe('HataFeedDisplaySettings');
		fixture.projects = [{ id: 'official', name: '編集したプロジェクト', isOfficial: true }];
		await events.projectsChanged();
		await settle();
		expect(names.at(-1)).toBe('編集したプロジェクト');
		fixture.projects = [];
		await events.projectsChanged();
		await settle();
		expect([names.at(-1), hataFeedProjectId.value]).toEqual(['プロジェクトがありません', null]);
		fixture.api.mockRejectedValueOnce(new Error('x'));
		await events.projectsChanged();
		expect(notices).toHaveLength(1);
	});

	test('プロジェクトの切り替え：一覧から選ぶと、その中身になる。全画面の詳細を見ているときは、ホームへ戻る', async () => {
		const { target, bridge } = await mount();
		await bridge().openProjectSwitch!(new MouseEvent('click'));
		const [component, sheet, events] = fixture.popup.mock.calls[0];
		expect([component.name, sheet.currentId]).toEqual(['HataFeedProjectSheet', 'official']);
		expect(sheet.projects.map((project: { name: string }) => project.name)).toEqual(['Hataskey', '2つめ']);
		events.select('second');
		await settle();
		expect(target.querySelector('[data-home="second"]')).not.toBeNull();
		expect(fixture.push).not.toHaveBeenCalled();
		cleanups.pop()!();
		const full = await mount({ issueId: 'i1' });
		expect(full.target.querySelector('[data-detail="i1"]')).not.toBeNull();
		fixture.popup.mockClear();
		await full.bridge().openProjectSwitch!(new MouseEvent('click'));
		fixture.popup.mock.calls[0][2].select('official');
		expect(fixture.push.mock.calls).toEqual([['/hatafeed']]);
	});

	test('プロジェクトが無いとき、モデレーターは設定のプロジェクトへ', async () => {
		fixture.projects = [];
		const { bridge } = await mount();
		await bridge().openProjectSwitch!(new MouseEvent('click'));
		expect([fixture.popup.mock.calls[0][0].name, fixture.popup.mock.calls[0][1]]).toEqual(['HataFeedDisplaySettings', { initialSection: 'projects' }]);
	});

	test('更新：出している画面と、全画面の詳細を読み直して知らせる。失敗があれば、そう知らせる', async () => {
		const { bridge } = await mount();
		await bridge().refresh();
		expect([fixture.reload.mock.calls.length, notices]).toEqual([1, ['更新しました']]);
		fixture.reload.mockRejectedValueOnce(new Error('x'));
		await bridge().refresh();
		expect(notices).toHaveLength(2);
		expect(notices[1]).not.toBe('更新しました');
		cleanups.pop()!();
		fixture.reload.mockClear();
		const full = await mount({ issueId: 'i1' });
		await full.bridge().refresh();
		expect(fixture.reload).toHaveBeenCalledTimes(1);
	});

	test('ベータは /hatafeed/beta、ベータからほかのタブへは /hatafeed', async () => {
		const { target } = await mount();
		target.querySelector<HTMLButtonElement>('[data-go="beta"]')!.click();
		await settle();
		expect(fixture.push.mock.calls).toEqual([['/hatafeed/beta']]);
		cleanups.pop()!();
		fixture.push.mockClear();
		const beta = await mount({ initialTab: 'beta', tab: 'home' });
		beta.target.querySelector<HTMLButtonElement>('[data-go="issues"]')!.click();
		await settle();
		expect(fixture.push.mock.calls).toEqual([['/hatafeed']]);
	});
});
