/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, inject, KeepAlive, nextTick, provide, ref } from 'vue';
import { DI } from '@/di.js';
import Hatagoes from './hatagoes.vue';
import type { PropType, ShallowRef } from 'vue';
import { HATA_GOES_LEAVE_GUARDS, HATA_GOES_SESSION } from '@/utility/hatagoes-context.js';
import type { HataGoesLeaveGuard } from '@/utility/hatagoes-context.js';
import { getNotificationPageContext } from '@/utility/hataskey-notification-toast.js';
import { hataskeyToastCard } from '@/utility/hataskey-toast-card.js';
import { welcomeBackRequest } from '@/utility/welcome-back-display.js';
import { hatadyDialogSurfaces, hatadyNotice } from '@/utility/hatady-ui.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import type { Nirax } from '@/lib/nirax.js';
import { hatagoesInternalPath, hatagoesUrl } from '@/utility/hatagoes-navigation.js';
import { loadHataAppsExtras, normalizeHataAppsExtras } from '@/utility/hata-apps-carousel.js';
import { definePage, provideMetadataReceiver } from '@/page.js';
import { $i } from '@/i.js';
import { store } from '@/store.js';
import { prefer } from '@/preferences.js';
import { HATA_LOOK_TOKENS, hataLookOverrideKey } from '@/utility/hata-look.js';
import type { HataLookOverride } from '@/utility/hata-look.js';

const appPins = ref<string[]>([]);
const fixture = vi.hoisted(() => ({
	initialPath: '/hatagoes',
	router: null as unknown,
	delayedApps: new Set<string>(),
	registrations: new Map<string, () => void>(),
	created: [] as { app: string; kind: string; signal: AbortSignal; surface?: HTMLElement }[],
	settingsCalls: [] as string[],
	reselected: [] as string[],
	results: [] as { kind: string; id: string; closed: () => void }[],
	failResult: false,
	homeActions: [] as string[],
	homeUsage: vi.fn(),
	failHomeActions: false,
	pendingHomeAction: null as Promise<void> | null,
	homeScrolls: 0,
	refreshCount: 0,
	pendingRefresh: null as Promise<void> | null,
	pendingCreate: null as Promise<void> | null,
	closePopup: null as (() => void) | null,
	leaveGuards: null as Set<HataGoesLeaveGuard> | null,
	appearance: null as { theme: string; cssVars: Record<string, string> } | null,
	hataskMode: null as 'light' | 'dark' | null,
	popupClosed: vi.fn(),
	lookChoice: { theme: 'sakura', chosenAt: '' } as { theme: string; chosenAt: string } | null,
	lookMigrating: vi.fn(async () => true),
	lookSaves: [] as string[],
	failLookSave: false,
	openCompose: vi.fn(),
	post: vi.fn(async () => {}),
	composeOpen: false,
	composeDirty: false,
	closeCompose: vi.fn(),
	confirm: vi.fn(async (_props: { text?: string }) => ({ canceled: false })),
}));

// 旗鯖fork: 新デザインのホーム。本物は UI S のタイムラインまで読み込むので、ここでは置き換える。
// 新テーマ（look）は既定で選び済み。最初のテーマ選択のテストだけ lookChoice を null にする。
vi.mock('@/utility/hata-look.js', async importOriginal => {
	const { ref } = await import('vue');
	return {
		...await importOriginal<object>(),
		loadHataLookMigrating: () => fixture.lookMigrating(),
		useHataLook: () => {
			const choice = ref(fixture.lookChoice);
			return {
				choice, ready: ref(true), error: ref(false), saving: ref(false),
				theme: () => choice.value?.theme ?? 'sakura',
				current: () => choice.value?.theme ?? 'sakura',
				load: vi.fn(async () => {}),
				save: vi.fn(async (theme: string) => {
					fixture.lookSaves.push(theme);
					if (fixture.failLookSave) throw new Error('nope');
					choice.value = { theme, chosenAt: '' };
				}),
			};
		},
	};
});
vi.mock('@/components/hatagoes/HatagoesNewHome.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { theme: String, layout: String, active: Boolean, launcherApps: Array, tab: String, externalCase: Boolean }, emits: ['recordMood', 'water', 'recordMeal', 'toggleTodo', 'openApp', 'allApps', 'update:tab'], setup(props, { emit, expose }) {
		expose({ openCompose: fixture.openCompose, markWatered: vi.fn(), refresh: vi.fn(), composeSheetOpen: () => fixture.composeOpen, composeDirty: () => fixture.composeDirty, closeCompose: fixture.closeCompose });
		return () => h('div', { 'data-new-home': props.layout, 'data-theme': props.theme, 'data-home-active': props.active, 'data-tab': props.tab, 'data-external-case': String(props.externalCase) }, [
			h('button', { 'data-action': 'mood', onClick: () => emit('recordMood', 3) }),
			h('button', { 'data-action': 'water', onClick: () => emit('water', '2026-10-03') }),
			h('button', { 'data-action': 'meal', onClick: () => emit('recordMeal', 'lunch') }),
			h('button', { 'data-action': 'todo', onClick: () => emit('toggleTodo', 'todo-1') }),
			h('button', { 'data-action': 'launcher-open', onClick: () => emit('openApp', 'hatask.cal') }),
			h('button', { 'data-action': 'launcher-all', onClick: () => emit('allApps') }),
			h('div', { 'data-launcher-apps': '' }, (props.launcherApps as Array<{ id: string }>).map(screen => screen.id).join(',')),
		]);
	} }) };
});

vi.mock('@/os.js', () => ({ popup: vi.fn(() => ({ dispose: vi.fn() })), popupMenu: vi.fn(), post: fixture.post, confirm: fixture.confirm, claimZIndex: () => 3000000 }));
vi.mock('@/utility/hatagoes-home-usage.js', () => ({ recordHatagoesHomeUsage: fixture.homeUsage }));
vi.mock('@/utility/hata-apps-carousel.js', async importOriginal => {
	const original = await importOriginal<typeof import('@/utility/hata-apps-carousel.js')>();
	return { ...original, loadHataAppsExtras: vi.fn(async () => original.normalizeHataAppsExtras({})) };
});
vi.mock('@/components/hataskey3/hk3-composer-menu.js', () => ({ captureHk3ComposerMenu: vi.fn(() => null) }));
vi.mock('@/components/MkHataskeyNotificationToasts.vue', () => ({ default: { render: () => null } }));
vi.mock('@/utility/hataskey-toast-card.js', async () => ({ hataskeyToastCard: (await import('vue')).shallowRef({}) }));
// 切断の帯はこの試験の外（hatagoes.connection-status.test.ts）。シェルを置き場にせず、閉じた帯の role="status" を Welcome と混ぜない
vi.mock('@/utility/connection-status.js', async () => { const { ref } = await import('vue'); return { connectionStatus: { stripOpen: ref(false) }, useConnectionHost: () => ref(false) }; });
vi.mock('@/utility/hatady-ui.js', async () => {
	const { shallowRef } = await import('vue');
	return { hatadyNotice: shallowRef(null), hatadyDialogSurfaces: shallowRef([]) };
});

vi.mock('@/router.js', async () => {
	const { Nirax } = await import('@/lib/nirax.js');
	const Page = { render: () => null };
	return { useRouter: () => {
		fixture.router ??= new Nirax([{ path: '/', component: Page }, { path: '/hatagoes', component: Page }], fixture.initialPath, true, Page);
		return fixture.router;
	} };
});
vi.mock('@/i.js', () => ({ $i: { id: 'owner', isAdmin: true, isModerator: false, policies: { canAccessHataFeed: true } } }));
vi.mock('@/di.js', () => ({ DI: { pageWindowClose: Symbol('pageWindowClose'), pageMetadata: Symbol('pageMetadata') } }));
vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(false) } } }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) }, s: { animation: false } } }));
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('light') }));
vi.mock('@/utility/hatagoes-preferences.js', async () => {
	const { ref } = await import('vue');
	return { useHatagoesPreferences: () => ({
		pins: ref([]), hataskPins: ref(['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal']), hataskPinsDesktop: ref(['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal']), appPins,
		// 段階⑥：統合ホームの配置（既定値）
		homeLayout: ref({ hidden: [], columns: ['today', 'plan', 'todo', 'kiroku', 'social'], widgets: ['digitalClock', 'memo'], widgetData: {}, darkSync: true }),
		ready: ref(true), saving: ref(false), error: ref(false), load: vi.fn().mockResolvedValue(undefined), save: vi.fn().mockResolvedValue(undefined),
	}) };
});
vi.mock('@/components/hatagoes/HatagoesPane.vue', async () => {
	const { defineComponent, h, onMounted, onUnmounted, Teleport } = await import('vue');
	return { default: defineComponent({
		props: { app: { type: String, required: true }, path: { type: String, required: true }, active: Boolean, hatadyHeaderDate: Object as PropType<HTMLElement>, hatadyHeaderActions: Object as PropType<HTMLElement>, hatadyHeaderOverview: { type: Object as PropType<HTMLElement | null>, default: null }, feedHeader: { type: Object, default: null }, feedCase: { type: Object, default: null }, feedOverlay: { type: Object, default: null }, newLook: { type: String as PropType<string | null>, default: null }, lookChosen: Boolean },
		emits: ['register', 'unregister', 'appearance', 'mode', 'openAllApps'],
		setup(props, { emit }) {
			const session = inject(HATA_GOES_SESSION, null);
			fixture.leaveGuards = inject(HATA_GOES_LEAVE_GUARDS, null);
			definePage(() => ({ title: `Embedded ${props.app}` }));

			async function homeAction(action: string) {
				if (fixture.failHomeActions) throw new Error('Action failed');
				if (fixture.pendingHomeAction) await fixture.pendingHomeAction;
				fixture.homeActions.push(action);
			}

			const bridge = {
				openResult(kind: string, id: string, closed: () => void) {
					if (fixture.failResult) throw new Error('unavailable');
					let untrack = () => {};
					const notifyClosed = () => { untrack(); closed(); };
					untrack = session?.track(notifyClosed) ?? untrack;
					fixture.results.push({ kind, id, closed: notifyClosed });
				},
				recordMood: (level: number) => homeAction(`mood:${level}`),
				water: (day: string) => homeAction(`water:${day}`),
				toggleTodo: (id: string) => homeAction(`todo:${id}`),
				recordMeal: async (slot: string, signal?: AbortSignal, surface?: HTMLElement) => {
					await homeAction(`meal:${slot}`);
					if (!signal || signal.aborted || !surface) throw new Error('Meal capture is not visible');
					const form = window.document.createElement('form');
					form.dataset.mealSlot = slot;
					surface.append(form);
				},
				recordReading: (bookId: string) => homeAction(`reading:${bookId}`),
				openSettings: vi.fn(() => { fixture.settingsCalls.push(props.app); }),
				reselect: vi.fn(() => { fixture.reselected.push(props.app); }),
				refresh: vi.fn(() => { fixture.refreshCount++; return fixture.pendingRefresh ?? Promise.resolve(); }),
				create(kind: string, signal: AbortSignal, surface?: HTMLElement) {
					fixture.created.push({ app: props.app, kind, signal, surface });
					return fixture.pendingCreate ?? Promise.resolve();
				},
			};
			const register = () => emit('register', props.app, bridge);
			onMounted(() => {
				if (fixture.appearance && props.app === 'hatask') emit('appearance', fixture.appearance);
				if (fixture.hataskMode && props.app === 'hatask') emit('mode', fixture.hataskMode);
				fixture.registrations.set(props.app, register);
				if (!fixture.delayedApps.has(props.app)) register();
				if (props.app === 'hatask') fixture.closePopup = session?.track(() => fixture.popupClosed()) ?? null;
			});
			onUnmounted(() => { fixture.closePopup?.(); fixture.closePopup = null; emit('unregister', props.app, bridge); });
			return () => {
				const overview = props.hatadyHeaderOverview ?? props.hatadyHeaderActions;
				return h('div', { 'data-pane': props.app, 'data-path': props.path, 'data-active': props.active, 'data-new-look': props.newLook ?? undefined, 'data-look-chosen': String(props.lookChosen) }, props.active && props.app === 'hatask' ? [
				// Hatask のホームの「ALL」（すべてのアプリ）。段階6.5で田ボタンを外したので、一覧へはここから入る。
				h('button', { 'data-open-all-apps': '', onClick: () => emit('openAllApps') }),
			] : props.active && props.app === 'hatady' ? [
					props.hatadyHeaderDate && h(Teleport, { to: props.hatadyHeaderDate }, h('time', { 'data-pane-date': '' })),
					props.hatadyHeaderActions && h(Teleport, { to: props.hatadyHeaderActions }, h('span', { 'data-pane-record': '' })),
					overview && h(Teleport, { to: overview }, h('span', { 'data-pane-overview': '' })),
				] : props.active && props.app === 'hatafeed' ? [
					props.feedHeader && h(Teleport, { to: props.feedHeader }, h('span', { 'data-feed-bell': '' })),
					props.feedCase && h(Teleport, { to: props.feedCase }, h('div', { 'data-feed-tabs': '' })),
					props.feedOverlay && h(Teleport, { to: props.feedOverlay }, h('div', { 'data-feed-sheet': '' })),
				] : []);
			};
		},
	}) };
});
vi.mock('@/components/hatagoes/HatagoesSearch.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { active: Boolean, scope: { type: String, default: 'all' }, seed: { type: Object, default: null } }, emits: ['close', 'open'], setup(props, { emit }) {
		return () => h('section', { 'data-search-active': String(props.active), 'data-search-scope': props.scope, 'data-search-seed': (props.seed as { text?: string } | null)?.text ?? '' }, [
			h('button', { 'aria-label': '検索を閉じる', onClick: () => emit('close') }),
			h('button', { 'aria-label': '検索結果を開く', onClick: () => emit('open', { url: '/hatask?tab=todo', kind: 'todo' }) }),
		]);
	} }) };
});
vi.mock('@/components/hatagoes/HataNotifications.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { theme: String, layout: String, active: Boolean, openTab: { type: Object, default: null } }, emits: ['count', 'navigate'], setup(props, { emit }) {
		return () => h('section', { 'data-notifications': props.layout, 'data-theme': props.theme, 'data-active': String(props.active), 'data-open-tab': (props.openTab as { tab?: string } | null)?.tab ?? '', 'data-open-nonce': String((props.openTab as { nonce?: number } | null)?.nonce ?? '') }, [
			h('button', { 'data-notice-count': '', onClick: () => emit('count', 7) }),
			h('button', { 'data-notice-open': '', onClick: () => emit('navigate', '/hatask?tab=garden') }),
		]);
	} }) };
});
vi.mock('@/components/hatagoes/HatagoesSettings.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/hatask/HatagoesSupportButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['open'], setup(_props, { emit }) { return () => h('button', { 'aria-label': '支援情報', onClick: () => emit('open') }); } }) };
});
vi.mock('@/components/hatagoes/HatagoesDialog.vue', async () => {
	const { defineComponent, h, watch } = await import('vue');
	// 2026-11-18：作成メニューを＋の直下に出す基準（anchorElement）を確かめられるよう、受け取った基準の aria-label を残す
	return { default: defineComponent({ props: { open: Boolean, anchorElement: { type: Object, default: null } }, emits: ['closed'], setup(props, { slots, emit }) {
		watch(() => props.open, open => { if (!open) emit('closed'); });
		const content = slots.default ?? (() => []);
		return () => props.open ? h('div', { 'data-anchor': (props.anchorElement as HTMLElement | null)?.getAttribute('aria-label') ?? '', 'data-anchor-legacy': (props.anchorElement as HTMLElement | null)?.closest('[class*=actions]') ? 'true' : 'false' }, content()) : null;
	} }) };
});

let cleanup: (() => void) | undefined;
let homeScrollSpy: { mockRestore: () => void } | undefined;

async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

async function resizeShell(target: HTMLElement, width: number) {
	const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]');
	if (!shell) throw new Error('Missing HataGoes shell');
	Object.defineProperty(shell, 'clientWidth', { configurable: true, value: width });
	window.dispatchEvent(new Event('resize'));
	await settle();
}

function router(): Nirax<never[]> { return fixture.router as Nirax<never[]>; }

function button(scope: ParentNode, label: string): HTMLButtonElement {
	const found = [...scope.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === label);
	if (!found) throw new Error(`Missing button: ${label}`);
	return found;
}

async function mount(path: string, options: { lookOverride?: HataLookOverride } = {}) {
	fixture.initialPath = path;
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp(Hatagoes);
	if (options.lookOverride) app.provide(hataLookOverrideKey, options.lookOverride);
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	return target;
}

// 2026-11-27 段階8g：スマホの Hatady の × は、見出しの下の入れ物で閉じる確認をする（Hatask と同じ）
async function closeFromCase(target: HTMLElement, choice: '閉じる' | 'キャンセル' = '閉じる') {
	(target.querySelector('header button[aria-label="Hatadyを閉じる"]') as HTMLButtonElement).click();
	await settle();
	const confirm = target.querySelector<HTMLElement>('[data-shell-case] [role="alertdialog"]')!;
	// 旗鯖fork(2026-11-27 利用者の指摘): 確認の文言は Hatask の使い回しにしない
	expect(confirm.getAttribute('aria-label')).toBe('Hatadyを閉じる？');
	expect(confirm.querySelector('p')?.textContent).toBe('Hatadyを閉じる？');
	button(confirm, choice).click();
	await settle();
}

async function showCreate(target: HTMLElement) {
	// 段階6.5：PC の見出しの＋が無くなり、＋は下のナビの1つだけ。開いたままなら一度閉じてから開き直す。
	const close = target.querySelector<HTMLButtonElement>('button[aria-label="作成を閉じる"]');
	if (close) { close.click(); await settle(); }
	(target.querySelector('button[aria-label="作成"]') as HTMLButtonElement).click();
	await settle();
	const dialog = window.document.body.querySelector('[role="dialog"]');
	if (!dialog) throw new Error('Missing create dialog');
	return dialog;
}

beforeEach(() => {
	fixture.homeUsage.mockReset();
	fixture.failHomeActions = false;
	fixture.pendingHomeAction = null;
	appPins.value = [];
	if (!$i) throw new Error('Missing mock account');
	$i.isAdmin = true;
	$i.isModerator = false;
	$i.policies.canUseHatabo = false;
	fixture.router = null;
	fixture.delayedApps.clear();
	fixture.registrations.clear();
	fixture.created.length = 0;
	fixture.settingsCalls.length = 0;
	fixture.results.length = 0;
	fixture.failResult = false;
	fixture.homeActions.length = 0;
	fixture.homeScrolls = 0;
	homeScrollSpy?.mockRestore();
	// 段階①b：PC のホームは Hatask の小窓（data-home-pane）。スマホは HatagoesNewHome のスクロール。
	homeScrollSpy = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (this: HTMLElement) { if (this.hasAttribute('data-hatagoes-home-scroll') || this.hasAttribute('data-home-pane')) fixture.homeScrolls++; });
	fixture.refreshCount = 0;
	fixture.pendingRefresh = null;
	fixture.pendingCreate = null;
	fixture.closePopup = null;
	fixture.leaveGuards = null;
	fixture.appearance = null;
	fixture.hataskMode = null;
	store.r.darkMode.value = false;
	fixture.popupClosed.mockClear();
	fixture.lookChoice = { theme: 'sakura', chosenAt: '' };
	fixture.lookMigrating.mockReset();
	fixture.lookMigrating.mockResolvedValue(true);
	fixture.lookSaves.length = 0;
	fixture.failLookSave = false;
	fixture.openCompose.mockClear();
	fixture.post.mockClear();
	fixture.composeOpen = false;
	fixture.composeDirty = false;
	fixture.closeCompose.mockClear();
	fixture.confirm.mockReset();
	fixture.confirm.mockResolvedValue({ canceled: false });
	prefer.r.animation.value = false;
	hatadyNotice.value = null;
	hatadyDialogSurfaces.value = [];
	window.localStorage.removeItem('hatagoes:create:owner');
	window.localStorage.removeItem('hatagoes:state:owner');
	window.localStorage.removeItem('hataskAkatsukiUsage:owner');
});
afterEach(() => { cleanup?.(); cleanup = undefined; });

// 旗鯖fork: 新デザインは強制。切り替えは無く、ホームはいつも新ホーム、埋め込んだアプリへもいつも新テーマを渡す。
describe('HataGoes new design', () => {
	test('the home is always the new home', async () => {
		const home = await mount('/hatagoes');
		expect(home.querySelector('[data-new-home]')?.getAttribute('data-theme')).toBe('sakura');
	});

	test('apps always get the new look', async () => {
		const app = await mount(hatagoesUrl('/hatask'));
		expect(app.querySelector('[data-pane="hatask"]')?.getAttribute('data-new-look')).toBe('sakura');
	});

	// 利用者の指摘（2026-11-17）：Hatask の＋は ToDo や予定の入力欄を直接開かず、どの画面でも作成メニューを出す。
	// （2026-11-20・11-21 の裁定で、スマホの新しいデザインのカレンダーと ToDo だけは、下の＋でそれぞれの作成欄を直接開く。下のテスト）
	test.each([[390, '/hatask'], [1280, '/hatask?tab=todo'], [1280, '/hatask?tab=cal']])('at %i px, the ＋ in %s opens the create menu without opening a form', async (width, path) => {
		const target = await mount(hatagoesUrl(path));
		await resizeShell(target, width);
		(target.querySelector('button[aria-label="作成"]') as HTMLButtonElement).click();
		await settle();
		expect(window.document.body.querySelector('[role="dialog"][aria-label="作成"]')).not.toBeNull();
		expect(fixture.created).toEqual([]);
	});
});
// 旗鯖fork: 段階6.5 シェルの見た目（キャンバス Main / Mobile / HataskPC / HataskHome / NotificationsMobile）。
describe('HataGoes new shell', () => {
	test('greets with Welcome in the tab case for 1.7 seconds and then shows the tabs', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const account = $i as unknown as { name?: string };
		account.name = 'はたちゃ';
		try {
			const target = await mount('/hatagoes');
			await resizeShell(target, 1280);
			const header = target.querySelector('header')!;
			const tabs = header.querySelector<HTMLElement>('nav[aria-label="アプリ"]')!;
			expect(header.querySelector('[role="status"]')?.textContent).toBe('Welcome, はたちゃ');
			expect(tabs.style.display).toBe('none');
			vi.advanceTimersByTime(1699);
			await settle();
			expect(header.querySelector('[role="status"]')).not.toBeNull();
			vi.advanceTimersByTime(1);
			await settle();
			expect(header.querySelector('[role="status"]')).toBeNull();
			expect(tabs.style.display).toBe('');
			expect(Array.from(tabs.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['Hatask', 'Apps', 'Hatady', 'HataFeed']);
			expect(Array.from(tabs.querySelectorAll('button'), item => item.textContent.trim())).toEqual(['Hatask', 'Apps', 'Hatady', 'HataFeed']);
			expect(tabs.querySelector('button[aria-current="page"]')?.textContent).toBe('Hatask');
		} finally { delete account.name; vi.useRealTimers(); }
	});

	// 利用者の指摘（2026-11-25）：PC の見出しの Hatask・Apps・Hatady・HataFeed は Righteous（キャンバス MergedPC。15px）
	test('the PC app names use the Righteous wordmark style, smaller in narrow windows', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/pages/hatagoes.vue'), 'utf8');
		const nav = source.slice(source.indexOf('ref="desktopAppTabs"'), source.indexOf('ref="desktopNoticeHost"'));
		const labels = [...nav.matchAll(/<span( :class="\$style\.lookWord")?>(Hatask|Apps|\{\{ app\.label \}\})<\/span><\/button>/gu)];
		expect(labels.map(match => match[2])).toEqual(['Hatask', 'Apps', '{{ app.label }}']);
		expect(labels.every(match => match[1] != null)).toBe(true);
		expect(source).toMatch(/\n\.lookWord \{ font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 15px; letter-spacing: 0\.02em; \}/u);
		expect(source.match(/\.lookTabs > \.lookTab > \.lookWord \{ font-size: (\d+)px; \}/gu)).toEqual(['.lookTabs > .lookTab > .lookWord { font-size: 13px; }', '.lookTabs > .lookTab > .lookWord { font-size: 11px; }']);
	});

	test('a shell opened in a legacy app skips Welcome', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		expect(target.querySelector('[role="status"]')).toBeNull();
	});

	test.each([390, 1280])('at %i px Hatask yields this entry to the pending Hataskey welcome', async width => {
		welcomeBackRequest.value = 'checking';
		try {
			const target = await mount('/hatagoes');
			await resizeShell(target, width);
			const greeting = () => target.querySelector('[data-welcome="true"], [data-mode="welcome"]');
			expect(greeting()).toBeNull();
			welcomeBackRequest.value = 'showing';
			await settle();
			expect(greeting()).toBeNull();
			welcomeBackRequest.value = 'idle';
			await settle();
			expect(greeting()).toBeNull();
		} finally { welcomeBackRequest.value = 'idle'; }
	});

	test('a disabled site greeting allows Hatask to welcome; a late site greeting takes precedence', async () => {
		welcomeBackRequest.value = 'checking';
		try {
			const target = await mount('/hatagoes');
			await resizeShell(target, 390);
			welcomeBackRequest.value = 'idle';
			await settle();
			expect(target.querySelector('[data-mode="welcome"]')?.textContent).toContain('Welcome');
			welcomeBackRequest.value = 'showing';
			await settle();
			expect(target.querySelector('[data-mode="welcome"]')).toBeNull();
		} finally { welcomeBackRequest.value = 'idle'; }
	});

	// Hatask 統合の段階①a：PC の見出しに「投稿する」は無い（キャンバス MergedPC）。投稿はタイムラインの欄の＋から。
	test('the PC header has no post button and leaves posting to the timeline card', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		for (const view of ['home', 'notifications']) {
			router().pushByPath(hatagoesUrl(view));
			await settle();
			expect([...target.querySelector('header')!.querySelectorAll('button')].some(item => item.textContent?.trim() === '投稿する')).toBe(false);
		}
		expect(fixture.post).not.toHaveBeenCalled();
	});

	// 2026-11-26 段階8：Hatady の PC もキャンバス HatadyPC の融合型の見出し（旧2段の見出しの＋と作成メニューは無くなった）。
	// 左＝× だけ、真ん中＝他のアプリ｜Hatady のロゴ｜画面タブ（ホーム・コレクション・タイムライン・じぶん・管理）、右＝Hatady が差し込む置き場・通知・設定。
	// タイムライン＝今の「記録」（?tab=records）。2段目とメニューの置き場はカプセルの中
	test('the PC Hatady header is the fused header from the canvas', async () => {
		const path = hatagoesUrl('/hatady?tab=collection');
		const target = await mount(path);
		await resizeShell(target, 1280);
		router().pushByPath(path);
		await settle();
		const header = target.querySelector<HTMLElement>('header')!;
		expect(header.getAttribute('data-mode')).toBe('hatady');
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(header.querySelector('button[class*=brand]')).toBeNull();
		expect(header.querySelector('button[aria-label="作成"]')).toBeNull();
		expect(Array.from(header.querySelectorAll('[class*=lookLeft] > button'), item => item.getAttribute('aria-label'))).toEqual(['Hatadyを閉じる']);
		const nav = header.querySelector<HTMLElement>('nav[aria-label="Hatady"]')!;
		expect(nav).not.toBeNull();
		const staff = !!($i?.isAdmin || $i?.isModerator);
		expect(Array.from(nav.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['Hatask', 'HataFeed', 'ホーム', 'コレクション', 'タイムライン', 'じぶん', ...(staff ? ['管理'] : [])]);
		expect(nav.querySelector('[role="img"][aria-label="Hatady"]')).not.toBeNull();
		expect(Array.from(nav.querySelectorAll('button[aria-current="page"]'), item => item.getAttribute('aria-label'))).toEqual(['コレクション']);
		// 名前が開いているのは選んだタブだけ（陽性対照：ほかのタブの名前は閉じている）
		expect(Array.from(nav.querySelectorAll('[data-on="true"]'), item => item.textContent?.trim())).toEqual(['コレクション']);
		expect(nav.querySelectorAll('[data-on="false"]').length).toBeGreaterThan(0);
		// 2段目とメニューの置き場はカプセルの中（中身は Hatady の画面が差し込む）
		const capsule = nav.parentElement!;
		expect(capsule.getAttribute('data-app')).toBe('hatady');
		expect(capsule.querySelector(':scope > [class*=dyRow2]')).not.toBeNull();
		expect(capsule.querySelector(':scope > [class*=dyPop]')).not.toBeNull();
		const right = header.querySelector<HTMLElement>('[class*=lookRight]')!;
		expect(right.firstElementChild?.className).toMatch(/dyActions/u);
		expect(Array.from(right.querySelectorAll(':scope > button'), item => item.getAttribute('aria-label'))).toEqual(['通知', 'Hatadyの設定']);
		// タブを押すとその画面へ（タイムライン＝記録）
		nav.querySelector<HTMLButtonElement>('button[aria-label="タイムライン"]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=records'));
		expect(Array.from(header.querySelectorAll('nav[aria-label="Hatady"] button[aria-current="page"]'), item => item.getAttribute('aria-label'))).toEqual(['タイムライン']);
		// 他のアプリへ
		nav.querySelector<HTMLButtonElement>('button[aria-label="HataFeed"]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatafeed'));
		// 2026-11-27 段階8g：スマホは HatadyMobile の見出し（融合型のナビは出さず、2段目は見出しの下の入れ物）
		router().pushByPath(path);
		await settle();
		await resizeShell(target, 390);
		expect(target.querySelector('header nav[aria-label="Hatady"]')).toBeNull();
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(target.querySelector('[data-shell-case]')?.getAttribute('data-hatady')).toBe('true');
	});

	// 2026-11-24：HataFeed の PC はキャンバス HataFeedPC の融合型の見出し。
	// 左＝× ・プロジェクト、真ん中＝他のアプリ｜HataFeed のロゴ｜画面タブ（選んだものだけ名前）、右＝＋ ・検索 ・通知 ・設定。旧2段の見出しと画面一覧の段は出さない
	test('the PC HataFeed header is the fused header from the canvas', async () => {
		const path = hatagoesUrl('/hatafeed?tab=issues');
		const target = await mount(path);
		await resizeShell(target, 1280);
		router().pushByPath(path);
		await settle();
		const header = target.querySelector<HTMLElement>('header')!;
		expect(header.getAttribute('data-mode')).toBe('hatafeed');
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(header.querySelector('button[class*=brand]')).toBeNull();
		const left = Array.from(header.querySelectorAll('[class*=lookLeft] > button'), item => item.getAttribute('aria-label'));
		expect(left[0]).toBe('HataFeedを閉じる');
		expect(left[1]).toMatch(/^プロジェクトを切り替え（現在：.+）$/u);
		expect(left).toHaveLength(2);
		const nav = header.querySelector<HTMLElement>('nav[aria-label="HataFeed"]')!;
		expect(nav).not.toBeNull();
		const staff = !!($i?.isAdmin || $i?.isModerator);
		expect(Array.from(nav.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['Hatask', 'Hatady', 'ホーム', 'イシュー', 'ロードマップ', '絵文字', 'ベータ']);
		expect(nav.querySelector('[role="img"][aria-label="HataFeed"]')).not.toBeNull();
		const current = Array.from(nav.querySelectorAll('button[aria-current="page"]'), item => item.getAttribute('aria-label'));
		expect(current).toEqual(['イシュー']);
		// 名前が開いているのは選んだタブだけ（陽性対照：ほかのタブの名前は閉じている）
		expect(Array.from(nav.querySelectorAll('[data-on="true"]'), item => item.textContent?.trim())).toEqual(['イシュー']);
		expect(nav.querySelectorAll('[data-on="false"]').length).toBeGreaterThan(0);
		expect(Array.from(header.querySelectorAll('[class*=lookRight] > button'), item => item.getAttribute('aria-label'))).toEqual(['作成', 'HataFeedを検索', '通知', 'HataFeedの設定']);
		const plus = () => header.querySelector<HTMLButtonElement>('[class*=lookRight] > button[title="作成"]')!;
		plus().click();
		await settle();
		const menu = window.document.body.querySelector('[role="dialog"][aria-label="作成"]')!;
		expect(menu).not.toBeNull();
		expect(menu.closest('[data-anchor]')?.getAttribute('data-anchor-legacy')).toBe('false');
		expect(plus().getAttribute('data-open')).toBe('true');
		expect(plus().getAttribute('aria-label')).toBe('作成メニューを閉じる');
		// 中身はキャンバスの「Create」：作成と移動の3列タイル → 他のアプリ（Hatask・Hatady を開閉）
		expect(menu.getAttribute('data-feed')).toBe('true');
		expect(menu.querySelector('h2')?.textContent).toBe('作成');
		const tiles = [...menu.querySelectorAll('button')].map(item => item.textContent?.trim());
		expect(tiles).toEqual(expect.arrayContaining(['不具合を報告', '機能要望を送信', '取り入れ要望を送信', '絵文字を追加', 'カスタム絵文字', 'ロードマップ', 'Hatask', 'Hatady']));
		// 管理者は絵文字を直接追加する（陽性対照：申請の言葉は出ない）
		expect(tiles.some(item => item?.includes('申請'))).toBe(false);
		expect(tiles.includes('イシューの管理')).toBe(staff);
		const fold = (name: string) => [...menu.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(item => item.textContent?.includes(name))!;
		expect(fold('Hatask').getAttribute('aria-expanded')).toBe('false');
		fold('Hatask').click();
		await settle();
		expect(fold('Hatask').getAttribute('aria-expanded')).toBe('true');
		expect(fold('Hatady').getAttribute('aria-expanded')).toBe('false');
		plus().click();
		await settle();
		expect(window.document.body.querySelector('[role="dialog"][aria-label="作成"]')).toBeNull();
		// タブを押すとその画面へ（ホーム）
		nav.querySelector<HTMLButtonElement>('button[aria-label="ホーム"]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatafeed?tab=home'));
		expect(Array.from(header.querySelectorAll('nav[aria-label="HataFeed"] button[aria-current="page"]'), item => item.getAttribute('aria-label'))).toEqual(['ホーム']);
		await resizeShell(target, 390);
		expect(target.querySelector('header nav[aria-label="HataFeed"]')).toBeNull();
		expect(target.querySelector('header h1')?.textContent).toBe('HataFeed');
	});

	// 2026-11-24：HataFeed のスマホはキャンバス HataFeedMobile。見出し＝× ・HataFeed ・検索 ・設定、その下に画面が差し込む入れ物、下のナビは Hatask と同じ
	// 旗鯖fork(2026-11-27 段階8g): スマホの Hatady の見出し（キャンバス HatadyMobile）。下のナビは利用者の裁定で HataFeed と同じ
	test('the phone Hatady header comes from the canvas and keeps the shared bottom nav', async () => {
		const path = hatagoesUrl('/hatady?tab=collection');
		const target = await mount(path);
		await resizeShell(target, 390);
		router().pushByPath(path);
		await settle();
		const header = target.querySelector<HTMLElement>('header')!;
		expect([header.getAttribute('data-mode'), header.getAttribute('data-narrow')]).toEqual(['hatady', 'true']);
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(target.querySelector('header button[aria-label="終了"]')).toBeNull();
		expect(Array.from(header.querySelectorAll('[class*=lookLeft] > button'), item => item.getAttribute('aria-label'))).toEqual(['Hatadyを閉じる']);
		const brand = header.querySelector<HTMLButtonElement>('h1 button')!;
		expect(brand.getAttribute('aria-label')).toBe('Hatady の記録へ');
		expect(brand.querySelector('[data-hata-app-logo]')?.getAttribute('data-app')).toBe('hatady');
		// 右は Hatady が差し込む（横断検索・「…」か設定・じぶん）。シェルの通知・設定のボタンは置かない
		const right = header.querySelector<HTMLElement>('[class*=lookRight]')!;
		expect(right.querySelector(':scope > [class*=dyActions]')).not.toBeNull();
		expect(right.querySelectorAll(':scope > button').length).toBe(0);
		// 2段目（3タブ・通知・＋）は見出しの下の入れ物の場所に Hatady が差し込む
		const row = target.querySelector<HTMLElement>('[data-shell-case]')!;
		expect(row.getAttribute('data-hatady')).toBe('true');
		expect(row.querySelector('[class*=dyRowMobile]')).not.toBeNull();
		// 下のナビは HataFeed と同じ。Hatady を選び、＋は「活動を記録」
		const dock = target.querySelector<HTMLElement>('nav[aria-label="モバイルアプリ"]')!;
		expect(dock.className).toMatch(/lookNav/u);
		expect(dock.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Hatady');
		expect(dock.querySelector('button[class*=lookCreate]')?.getAttribute('aria-label')).toBe('活動を記録');
		// 見出しは新しいテーマの色（Hatady 専用の色にしない）
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		expect(shell.dataset.look).toBe('true');
		expect(shell.classList.contains('hatady-scope')).toBe(false);
		// ロゴを押すと記録（＝ホーム）へ
		brand.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=home'));
	});

	test('the phone HataFeed header and its case come from the canvas', async () => {
		const path = hatagoesUrl('/hatafeed?tab=home');
		const target = await mount(path);
		await resizeShell(target, 390);
		router().pushByPath(path);
		await settle();
		const header = target.querySelector<HTMLElement>('header')!;
		expect(header.getAttribute('data-mode')).toBe('hatafeed');
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(Array.from(header.querySelectorAll('[class*=lookLeft] > button'), item => item.getAttribute('aria-label'))).toEqual(['HataFeedを閉じる']);
		expect(header.querySelector('h1 button')?.getAttribute('aria-label')).toMatch(/^HataFeed（プロジェクトを切り替え。現在：.+）$/u);
		// 2026-11-26 利用者の指摘：Hatask と同じロゴ（タイル＋2色の文字）にそろえる
		expect(header.querySelector('h1 button [data-hata-app-logo]')?.getAttribute('data-app')).toBe('hatafeed');
		expect(header.querySelector('h1 button [data-hata-app-logo] ~ [data-app="hatafeed"]')?.textContent).toBe('HataFeed');
		expect(Array.from(header.querySelectorAll('[class*=lookRight] button'), item => item.getAttribute('aria-label'))).toEqual(['通知', 'HataFeedの設定', '検索']);
		// 画面が差し込む面：見出しの左（「!」。閉じるの隣）・入れ物・全体に重ねる面
		expect(header.querySelector('[class*=lookLeft] [data-feed-bell]')).not.toBeNull();
		expect(header.querySelector('[class*=lookRight] [data-feed-bell]')).toBeNull();
		const row = target.querySelector<HTMLElement>('[data-shell-case]')!;
		expect(row.getAttribute('data-feed')).toBe('true');
		expect(row.querySelector('[data-feed-tabs]')).not.toBeNull();
		expect(target.querySelector('[class*=feedOverlay] [data-feed-sheet]')).not.toBeNull();
		// 下のナビは Hatask と同じ並び。HataFeed を選んでいる
		const dock = target.querySelector<HTMLElement>('nav[aria-label="モバイルアプリ"]')!;
		expect(dock.parentElement?.getAttribute('data-feed')).toBe('true');
		expect(dock.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('HataFeed');
		// 検索：押すと伸びて入力でき、確定すると HataFeed の中の検索をその言葉で開く
		const search = () => header.querySelector<HTMLButtonElement>('[data-header-action="search"]')!;
		expect(header.querySelector('input[type="search"]')).toBeNull();
		search().click();
		await settle();
		const input = header.querySelector<HTMLInputElement>('input[type="search"]')!;
		expect(search().getAttribute('aria-expanded')).toBe('true');
		input.value = ' #148 ';
		input.dispatchEvent(new Event('input'));
		header.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await settle();
		expect(header.querySelector('input[type="search"]')).toBeNull();
		const dialog = window.document.body.querySelector<HTMLElement>('[data-search-active]')!;
		expect(dialog.dataset.searchActive).toBe('true');
		expect(dialog.dataset.searchScope).toBe('hatafeed');
		expect(dialog.dataset.searchSeed).toBe('#148');
		window.document.body.querySelector<HTMLButtonElement>('[aria-label="検索を閉じる"]')!.click();
		await settle();
		// ＋：下のナビの上に Create
		target.querySelector<HTMLButtonElement>('nav[aria-label="モバイルアプリ"] button[aria-label="作成"]')!.click();
		await settle();
		const menu = target.querySelector<HTMLElement>('[data-hatagoes-mobile-create] [role="dialog"][aria-label="作成"]')!;
		expect(menu.querySelector('h2')?.textContent).toBe('作成');
		expect(menu.closest('[data-hatagoes-mobile-create]')?.getAttribute('data-motion-style')).toBe('feed');
		expect(dock.parentElement?.getAttribute('data-create-expanded')).toBe('true');
		target.querySelector<HTMLButtonElement>('nav[aria-label="モバイルアプリ"] button[aria-label="作成を閉じる"]')!.click();
		await settle();
		// ×：入れ物の中で閉じる確認
		header.querySelector<HTMLButtonElement>('button[aria-label="HataFeedを閉じる"]')!.click();
		await settle();
		expect(row.querySelector('[role="alertdialog"]')).not.toBeNull();
		expect(row.querySelector('[role="alertdialog"]')?.getAttribute('aria-label')).toBe('HataFeedを閉じる？');
		expect(row.querySelector('[role="alertdialog"] p')?.textContent).toBe('HataFeedを閉じる？');
		Array.from(row.querySelectorAll('button')).find(item => item.textContent === 'キャンセル')!.click();
		await settle();
		expect(row.querySelector('[role="alertdialog"]')).toBeNull();
		// ほかのアプリへ移ると、差し込んだものは残らない（陽性対照：上では有る）
		router().pushByPath(hatagoesUrl('/hatady'));
		await settle();
		expect(target.querySelector('[data-feed-sheet]')).toBeNull();
		expect(target.querySelector('[data-feed-tabs]')).toBeNull();
	});

	// 利用者の指示（2026-11-25）：HataFeed のスマホの右上にも通知のボタン
	test('the phone HataFeed bell opens the HataFeed notifications', async () => {
		const path = hatagoesUrl('/hatafeed?tab=home');
		const target = await mount(path);
		await resizeShell(target, 390);
		router().pushByPath(path);
		await settle();
		const bell = target.querySelector<HTMLButtonElement>('header [class*=lookRight] [data-header-action="notifications"]')!;
		expect(bell.getAttribute('aria-label')).toBe('通知');
		bell.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('notifications'));
		expect(target.querySelector<HTMLElement>('[data-notifications]')!.dataset.openTab).toBe('hataFeed');
	});

	// 利用者の指示（2026-11-18）：通知ボタンは、押したときに使っていたアプリの通知のタブで開く
	test.each([
		['/hatagoes', 'hatask'],
		[hatagoesUrl('/hatask?tab=todo'), 'hatask'],
		['/hatagoes?view=settings', 'hatask'],
		[hatagoesUrl('/hatady'), 'hatady'],
		[hatagoesUrl('/hatafeed'), 'hataFeed'],
	])('the bell on %s opens the %s notifications first', async (path, tab) => {
		const target = await mount(path);
		await resizeShell(target, 1280);
		router().pushByPath(path);
		await settle();
		const bell = target.querySelector<HTMLButtonElement>('header [data-header-action="notifications"]')!;
		expect(bell).not.toBeNull();
		bell.click();
		await settle();
		const page = target.querySelector<HTMLElement>('[data-notifications]')!;
		expect(page.dataset.openTab).toBe(tab);
		const nonce = page.dataset.openNonce;
		// 通知の画面でもう一度押してもタブは変えない（陽性対照：nonce が変わらない）
		target.querySelector<HTMLButtonElement>('header [data-header-action="notifications"]')!.click();
		await settle();
		expect(page.dataset.openNonce).toBe(nonce);
	});

	test('the PC header ＋ opens the create menu on Home and inside Hatask', async () => {
		window.localStorage.setItem('hatagoes:create:owner', JSON.stringify([{ app: 'hatask', kind: 'recipe', label: 'レシピ' }]));
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const plus = () => target.querySelector<HTMLButtonElement>('header button[aria-label="作成"]')!;
		expect(Array.from(target.querySelectorAll('header [class*=lookRight] > button'), item => item.getAttribute('aria-label'))[0]).toBe('作成');
		plus().click();
		await settle();
		const menu = window.document.body.querySelector('[role="dialog"][aria-label="作成"]')!;
		expect([...menu.querySelectorAll('button')].some(item => item.textContent?.trim() === 'Hatask · レシピ')).toBe(true);
		expect(plus().getAttribute('aria-expanded')).toBe('true');
		expect(fixture.openCompose).not.toHaveBeenCalled();
		plus().click();
		await settle();
		expect(plus().getAttribute('aria-expanded')).toBe('false');
		router().pushByPath(hatagoesUrl('/hatask?tab=cal'));
		await settle();
		plus().click();
		await settle();
		expect(fixture.created).toEqual([]);
		expect(window.document.body.querySelector('[role="dialog"][aria-label="作成"]')).not.toBeNull();
		await resizeShell(target, 390);
		expect(target.querySelector('header button[aria-label="作成"]')).toBeNull();
	});

	test('the PC close fades the shell out before leaving when motion is on', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		prefer.r.animation.value = true;
		try {
			const target = await mount('/hatagoes');
			await resizeShell(target, 1280);
			const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
			(target.querySelector('header button[aria-label="Hataskを閉じる"]') as HTMLButtonElement).click();
			await settle();
			expect(shell.dataset.exiting).toBe('true');
			expect(router().getCurrentFullPath()).toBe('/hatagoes');
			vi.advanceTimersByTime(600);
			await settle();
			expect(router().getCurrentFullPath()).toBe('/');
		} finally { vi.useRealTimers(); }
	});

	test('the PC close leaves at once when motion is off', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		(target.querySelector('header button[aria-label="Hataskを閉じる"]') as HTMLButtonElement).click();
		expect(router().getCurrentFullPath()).toBe('/');
	});

	test('the phone close asks in the case below the header, cancels with Escape or キャンセル and returns focus', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 390);
		const close = target.querySelector<HTMLButtonElement>('header button[aria-label="Hataskを閉じる"]')!;
		const confirm = () => target.querySelector<HTMLElement>('[data-shell-case] [role="alertdialog"]');
		close.click();
		await settle();
		expect(close.getAttribute('aria-expanded')).toBe('true');
		expect(confirm()?.textContent).toContain('Hataskを閉じる？');
		expect(window.document.body.querySelector('[aria-label="Hataskの終了確認"]')).toBeNull();
		expect(window.document.activeElement?.textContent).toBe('キャンセル');
		confirm()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(confirm()).toBeNull();
		expect(window.document.activeElement).toBe(close);
		close.click();
		await settle();
		button(confirm()!, 'キャンセル').click();
		await settle();
		expect(confirm()).toBeNull();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		close.click();
		await settle();
		button(confirm()!, '閉じる').click();
		await settle();
		expect(router().getCurrentFullPath()).toBe('/');
	});

	test('the phone home case switches Today and Timeline for the home', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 390);
		const home = target.querySelector<HTMLElement>('[data-new-home]')!;
		expect(home.dataset.externalCase).toBe('true');
		expect(home.dataset.tab).toBe('today');
		const group = target.querySelector<HTMLElement>('[data-shell-case] [role="group"][aria-label="表示"]')!;
		button(group, 'Timeline').click();
		await settle();
		expect(home.dataset.tab).toBe('timeline');
		expect(group.querySelector('button[aria-pressed="true"]')?.textContent).toBe('Timeline');
		await resizeShell(target, 1280);
		expect(home.dataset.externalCase).toBe('false');
		expect(target.querySelector('[data-shell-case]')).toBeNull();
	});

	test('the phone header shows the title, search, notifications and settings, and the notifications page shows only its settings', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 390);
		const header = target.querySelector('header')!;
		expect(header.querySelector('h1')?.textContent).toBe('Hatask');
		expect(Array.from(header.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['Hataskを閉じる', 'さがす', '通知', 'Hataskの設定']);
		(header.querySelector('button[aria-label="通知"]') as HTMLButtonElement).click();
		await settle();
		expect(Array.from(header.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['もどる', '通知の設定']);
		const push = vi.spyOn(router(), 'pushByPath').mockImplementation(() => {});
		(header.querySelector('button[aria-label="通知の設定"]') as HTMLButtonElement).click();
		expect(push).toHaveBeenCalledWith('/settings/notify/receive');
		push.mockRestore();
	});

	// Hatask 統合の段階①a：下のナビは Today・Apps・＋・Hatady・HataFeed（キャンバス MergedMobile）。
	test('the phone bottom nav keeps every name and puts ＋ in the middle', async () => {
		const target = await mount(hatagoesUrl('apps'));
		await resizeShell(target, 390);
		const nav = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		expect(Array.from(nav.querySelectorAll('button'), item => item.textContent?.trim())).toEqual(['Today', 'Apps', '', 'Hatady', 'HataFeed']);
		expect(nav.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Apps');
		(nav.querySelector('button[aria-label="Today"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(nav.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Today');
	});

	test('利用できる人は Hataskey App から HATabo の独立画面へ移動できる', async () => {
		$i!.policies.canUseHatabo = true;
		const target = await mount(hatagoesUrl('apps'));
		await resizeShell(target, 390);
		const kinds = target.querySelector<HTMLElement>('[data-shell-case] [role="group"][aria-label="アプリの種類"]')!;
		button(kinds, 'Hataskey App').click();
		await settle();
		const apps = target.querySelector<HTMLElement>('section[aria-label="Apps"] [role="group"][aria-label="Hataskey App"]')!;
		const push = vi.spyOn(router(), 'pushByPath').mockImplementation(() => {});
		try {
			button(apps, 'HATabo').click();
			await settle();
			expect(push).toHaveBeenCalledWith('/hatabo');
		} finally {
			push.mockRestore();
		}
	});

	test('the Apps screen switches Hatask App and Hataskey App in the phone case and opens a tile', async () => {
		const target = await mount(hatagoesUrl('apps'));
		await resizeShell(target, 390);
		const header = target.querySelector('header')!;
		expect(header.querySelector('h1')?.textContent).toBe('Apps');
		// Apps は下のナビのいちばん上の階層なので、左上は「もどる」ではなく ×（キャンバス MergedMobile）
		expect(header.querySelector('button')?.getAttribute('aria-label')).toBe('Hataskを閉じる');
		const kinds = target.querySelector<HTMLElement>('[data-shell-case] [role="group"][aria-label="アプリの種類"]')!;
		const grid = () => target.querySelector<HTMLElement>('section[aria-label="Apps"] [role="group"]')!;
		const tiles = () => Array.from(grid().querySelectorAll('button'), item => item.textContent?.trim());
		expect(kinds.querySelector('button[aria-pressed="true"]')?.textContent).toBe('Hatask App');
		expect(grid().getAttribute('aria-label')).toBe('Hatask App');
		expect(tiles().slice(0, 4)).toEqual(['ToDo', 'カレンダー', 'きもち', 'ごはん']);
		expect(tiles()).not.toContain('Hatask App');
		expect(tiles()).not.toContain('Hataskey App');
		// スマホでは種類の切り替えは見出しの下の入れ物に出し、画面の中には出さない
		expect(target.querySelector('section[aria-label="Apps"] [aria-label="アプリの種類"]')).toBeNull();
		button(kinds, 'Hataskey App').click();
		await settle();
		expect(grid().getAttribute('aria-label')).toBe('Hataskey App');
		expect(tiles()).not.toContain('ToDo');
		expect(tiles()).not.toContain('HATabo');
		expect(tiles()).not.toContain('Hataskey App');
		button(kinds, 'Hatask App').click();
		await settle();
		button(grid(), 'カレンダー').click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=cal'));
		await resizeShell(target, 1280);
		router().pushByPath(hatagoesUrl('apps'));
		await settle();
		expect(target.querySelector('section[aria-label="Apps"] [role="group"][aria-label="アプリの種類"]')).not.toBeNull();
		expect(target.querySelector('header nav[aria-label="アプリ"] button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Apps');
	});

	test('PCのAppsは直接開けて、一覧から予定表へ移動して戻れる', async () => {
		vi.mocked(loadHataAppsExtras).mockResolvedValueOnce(normalizeHataAppsExtras({
			apps: [{ id: 'recipe', app: 'hatask.recipe', text: '今夜のレシピ', color: 'green', shape: 'circle' }],
		}));
		const path = hatagoesInternalPath('/hatask?view=apps');
		if (!path) throw new Error('Missing public Apps route');
		const target = await mount(path);
		await resizeShell(target, 1280);
		const nav = target.querySelector('header nav[aria-label="アプリ"]');
		const apps = target.querySelector('section[aria-label="Apps"][data-layout="desktop"]');
		if (!nav || !apps) throw new Error('Missing desktop Apps screen');
		expect(apps.querySelector('[aria-roledescription="カルーセル"]')?.textContent).toContain('今夜のレシピ');
		const activeTab = () => [...nav.querySelectorAll('[aria-current="page"]')].map(item => item.getAttribute('aria-label'));
		expect(activeTab()).toEqual(['Apps']);
		const marks = [...nav.querySelectorAll('button > svg')];
		expect(marks).toHaveLength(4);
		const size = marks[0].getAttribute('width');
		expect(Number(size)).toBeGreaterThan(0);
		for (const mark of marks) {
			expect(mark.getAttribute('width')).toBe(size);
			expect(mark.getAttribute('height')).toBe(size);
		}

		button(apps, 'Hataskey App').click();
		await settle();
		const hataskey = apps.querySelector('[role="group"][aria-label="Hataskey App"]');
		if (!hataskey) throw new Error('Missing Hataskey App list');
		const titles = [...hataskey.querySelectorAll('button')].map(tile => tile.title);
		expect(titles.length).toBeGreaterThan(0);
		await resizeShell(target, 850);
		expect(apps.getAttribute('data-layout')).toBe('mobile');
		expect(apps.querySelector('[aria-roledescription="カルーセル"]')).toBeNull();
		expect(target.querySelectorAll('[aria-roledescription="カルーセル"]')).toHaveLength(1);
		expect(target.querySelector('[data-shell-case] button[aria-pressed="true"]')?.textContent).toBe('Hataskey App');
		await resizeShell(target, 851);
		expect(apps.getAttribute('data-layout')).toBe('desktop');
		expect([...apps.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Hataskey App"] button')].map(tile => tile.title)).toEqual(titles);
		button(apps, 'Hatask App').click();
		await settle();
		button(apps, 'カレンダー').click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=cal'));
		const backButton = target.querySelector<HTMLButtonElement>('[data-panel="true"] button[aria-label="もどる"]');
		if (!backButton) throw new Error('Missing calendar back button');
		backButton.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		expect(target.querySelector('header nav[aria-label="アプリ"] [aria-current="page"]')?.getAttribute('aria-label')).toBe('Apps');
	});

	test.each([['PC', 1280], ['スマホ', 390]])('「もどる」は中の画面に引き止められたら移らず、続きを任せる（%s）', async (_name, width) => {
		const target = await mount('/hatagoes');
		await resizeShell(target, width);
		router().pushByPath(hatagoesUrl('/hatask?tab=todo'));
		await settle();
		router().pushByPath(hatagoesUrl('/hata-side-studio'));
		await settle();
		const goBack = async () => {
			[...target.querySelectorAll<HTMLButtonElement>('button[aria-label="もどる"]')].at(-1)!.click();
			await settle();
		};
		let resume: (() => void) | undefined;
		const guard = vi.fn((leave: () => void) => { resume = leave; return true; });
		fixture.leaveGuards!.add(guard);
		await goBack();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hata-side-studio'));
		resume!();
		await settle();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=todo'));
		// 引き止めないときは、これまでどおりすぐ移る
		guard.mockReturnValue(false);
		await goBack();
		expect(guard).toHaveBeenCalledTimes(2);
		expect(router().getCurrentFullPath()).not.toBe(hatagoesUrl('/hatask?tab=todo'));
	});

	test.each([
		['PC', 1280, 'Hatask', hatagoesUrl('home')],
		['PC', 1280, 'Apps', hatagoesUrl('apps')],
		['PC', 1280, 'Hatady', hatagoesUrl('/hatady')],
		['PC', 1280, 'HataFeed', hatagoesUrl('/hatafeed')],
		['PC', 1280, '通知', hatagoesUrl('notifications')],
		['スマホ', 390, 'Today', hatagoesUrl('home')],
		['スマホ', 390, 'Apps', hatagoesUrl('apps')],
		['スマホ', 390, 'Hatady', hatagoesUrl('/hatady')],
	])('タブなども、中の画面に引き止められたら移らず、続きは 1 回で移る（%s %ipx・%s）', async (_name, width, label, destination) => {
		const target = await mount('/hatagoes');
		await resizeShell(target, width);
		router().pushByPath(hatagoesUrl('/hata-side-studio'));
		await settle();
		let resume: (() => void) | undefined;
		// 本物と同じく、確認のあとも画面が見えている間は引き止め続ける（続きで聞き直すと、ここで止まる）
		const guard = vi.fn((leave: () => void) => { resume = leave; return true; });
		fixture.leaveGuards!.add(guard);
		const tab = [...target.querySelectorAll<HTMLButtonElement>('button')].find(item => (item.getAttribute('aria-label') ?? '').startsWith(label) && !item.closest('[data-pane]'));
		if (!tab) throw new Error(`Missing tab: ${label} / ${[...target.querySelectorAll('button')].map(item => item.getAttribute('aria-label')).join(', ')}`);
		tab.click();
		await settle();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hata-side-studio'));
		resume!();
		await settle();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(destination);
	});

	test('＋メニューのピンから開く画面も引き止め、開いている画面のピンでは聞かない', async () => {
		appPins.value = ['hatask.side-studio', 'hatask.recipe'];
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		router().pushByPath(hatagoesUrl('/hata-side-studio'));
		await settle();
		let resume: (() => void) | undefined;
		const guard = vi.fn((leave: () => void) => { resume = leave; return true; });
		fixture.leaveGuards!.add(guard);
		(await showCreate(target)).querySelector<HTMLButtonElement>('button[aria-label="HataSideStudio"]')!.click();
		await settle();
		expect(guard).not.toHaveBeenCalled();
		(await showCreate(target)).querySelector<HTMLButtonElement>('button[aria-label="レシピ"]')!.click();
		await settle();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hata-side-studio'));
		resume!();
		await settle();
		expect(guard).toHaveBeenCalledTimes(1);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=recipe'));
	});

	// 2026-11-26 段階8：Hatady の PC の見出しは融合型になり、Apps は置かない（キャンバス HatadyPC の他のアプリは Hatask・HataFeed）。
	// Apps へは Hatask を開いてから行ける（陽性対照：Hatask の見出しには Apps がある）
	test('the PC Hatady header offers the other apps instead of Apps', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=records'));
		await resizeShell(target, 1000);
		expect(target.querySelector('header nav[aria-label="Hatady"] button[aria-label="Apps"]')).toBeNull();
		target.querySelector<HTMLButtonElement>('header nav[aria-label="Hatady"] button[aria-label="Hatask"]')!.click();
		await settle();
		const entry = target.querySelector<HTMLButtonElement>('header nav[aria-label="アプリ"] button[aria-label="Apps"]');
		if (!entry) throw new Error('Missing Apps in Hatask header');
		entry.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
	});

	// 利用者の指摘（2026-11-17）：支援情報のボタンを押しても、その左に同じ「支援情報」の一時タブを足さない。ボタンを選択中にする。
	// 段階①b：PC では画面タブを見出しに置かないので、支援情報の画面はパネルの題名で分かる。
	test('opening the support page selects its button instead of adding a duplicate temporary tab', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=support'));
		await resizeShell(target, 390);
		const screens = target.querySelector<HTMLElement>('[data-shell-case] nav[aria-label="画面一覧"]')!;
		expect(screens.querySelectorAll('button[aria-label="支援情報"]')).toHaveLength(1);
		await resizeShell(target, 1280);
		expect(target.querySelector('header nav[aria-label="画面一覧"]')).toBeNull();
		expect(target.querySelector('h2[class*=panelTitle]')?.textContent).toBe('支援情報');
	});
});
// 旗鯖fork: 最初のテーマ選択（新デザインのテーマをまだ選んでいない人だけ）。
describe('HataGoes first theme choice', () => {
	const welcome = () => window.document.body.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"][aria-labelledby]');

	test('people who already chose a theme never see it', async () => {
		await mount('/hatagoes');
		expect(welcome()).toBeNull();
		expect(fixture.lookMigrating).not.toHaveBeenCalled();
	});

	test('people from the previous version see the new-design wording, pick a theme and start', async () => {
		fixture.lookChoice = null;
		await mount('/hatagoes');
		await settle();
		expect(welcome()?.querySelector('h1')?.textContent).toBe('デザインが新しくなりました');
		expect(welcome()?.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute('data-theme')).toBe('sakura');
		welcome()!.querySelector<HTMLButtonElement>('[data-theme="koke"]')!.click();
		await settle();
		button(welcome()!, 'Start').click();
		await settle();
		expect(fixture.lookSaves).toEqual(['koke']);
		expect(welcome()).toBeNull();
	});

	test('new people see Choose Your Theme', async () => {
		fixture.lookChoice = null;
		fixture.lookMigrating.mockResolvedValue(false);
		await mount('/hatagoes');
		await settle();
		expect(welcome()?.textContent).toContain('Choose Your Theme');
		expect(welcome()?.textContent).not.toContain('デザインが新しくなりました');
	});

	test('a failed save says so and keeps the choice open', async () => {
		fixture.lookChoice = null;
		fixture.failLookSave = true;
		await mount('/hatagoes');
		await settle();
		button(welcome()!, 'Start').click();
		await settle();
		expect(welcome()?.querySelector('[role="alert"]')?.textContent).toBe('保存できませんでした。もう一度お試しください。');
		expect(button(welcome()!, 'Start').disabled).toBe(false);
	});

	test('when it cannot tell, it uses the previous-version wording', async () => {
		fixture.lookChoice = null;
		fixture.lookMigrating.mockRejectedValue(new Error('offline'));
		await mount('/hatagoes');
		await settle();
		expect(welcome()?.textContent).toContain('デザインが新しくなりました');
	});

	// 旗鯖fork(2026-12-25): スマホでは後ろの本物の画面が見本になるので、選択中のテーマでシェルとペインを試しに描く。保存は Start だけ
	test('the shell behind is painted with the picked theme without saving', async () => {
		fixture.lookChoice = null;
		const target = await mount(hatagoesUrl('/hatask'));
		await settle();
		const root = () => target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		welcome()!.querySelector<HTMLButtonElement>('[data-theme="yofukashi"]')!.click();
		await settle();
		expect(root().style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.yofukashi.bg);
		expect(root().dataset.kyu).toBeTruthy();
		expect(target.querySelector<HTMLElement>('[data-pane="hatask"]')!.dataset.newLook).toBe('yofukashi');
		expect(target.querySelector<HTMLElement>('[data-pane="hatask"]')!.dataset.lookChosen).toBe('false');
		expect(fixture.lookSaves).toEqual([]);
	});

	test('leaving the screen drops the trial and the window; coming back starts over', async () => {
		fixture.lookChoice = null;
		const shown = ref(true);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const Other = { render: () => h('p') };
		const app = createApp({ render: () => h(KeepAlive, null, { default: () => h(shown.value ? Hatagoes : Other) }) });
		app.mount(target);
		try {
			await settle();
			const root = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
			welcome()!.querySelector<HTMLButtonElement>('[data-theme="koke"]')!.click();
			await settle();
			expect(root.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.koke.bg);
			expect(target.inert).toBe(true);
			shown.value = false;
			await settle();
			expect(welcome()).toBeNull();
			expect(target.inert).toBe(false);
			shown.value = true;
			await settle();
			expect(welcome()?.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute('data-theme')).toBe('sakura');
			expect(root.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.sakura.bg);
			expect(fixture.lookSaves).toEqual([]);
		} finally {
			app.unmount();
			target.remove();
		}
	});
});
// 旗鯖fork(2026-12-08): 外から差し込まれた見た目（hataLookOverrideKey）。Hataskey UI V の臨時のページが、暗いガラスに合わせて
// night と「選び済み」を渡す。差し込みが無いとき（ふつうの UI・デッキ・窓）は、今までどおり利用者の look。
describe('HataGoes with a look handed in from outside', () => {
	const NIGHT: HataLookOverride = { theme: 'night', chosen: true };
	const welcome = () => window.document.body.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"][aria-labelledby]');
	const pane = (target: HTMLElement) => target.querySelector<HTMLElement>('[data-pane="hatask"]')!;

	test('the handed-in theme replaces the saved one wherever the shell reads it', async () => {
		const target = await mount(hatagoesUrl('/hatask'), { lookOverride: NIGHT });
		expect(pane(target).dataset.newLook).toBe('night');
		expect(pane(target).dataset.lookChosen).toBe('true');
		expect(target.querySelector<HTMLElement>('[data-new-home]')!.dataset.theme).toBe('night');
		expect(target.querySelector<HTMLElement>('[data-notifications]')!.dataset.theme).toBe('night');
		const root = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		expect(root.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.night.bg);
		expect(root.style.getPropertyValue('--hl-accent')).toBe(HATA_LOOK_TOKENS.night.accent);
	});

	test('a saved Hatakyu theme does not mark the shell as Hatakyu under a handed-in theme', async () => {
		fixture.lookChoice = { theme: 'yofukashi', chosenAt: '' };
		const own = await mount(hatagoesUrl('/hatask'));
		expect(own.querySelector<HTMLElement>('[data-hatagoes-root]')!.dataset.kyu).toBeTruthy();
		cleanup?.();
		cleanup = undefined;
		const handed = await mount(hatagoesUrl('/hatask'), { lookOverride: NIGHT });
		expect(handed.querySelector<HTMLElement>('[data-hatagoes-root]')!.dataset.kyu).toBeUndefined();
	});

	test('a handed-in chosen look never asks for the first theme choice', async () => {
		fixture.lookChoice = null;
		await mount('/hatagoes', { lookOverride: NIGHT });
		await settle();
		expect(welcome()).toBeNull();
		expect(fixture.lookMigrating).not.toHaveBeenCalled();
		cleanup?.();
		cleanup = undefined;
		const app = await mount(hatagoesUrl('/hatask'), { lookOverride: NIGHT });
		await settle();
		expect(pane(app).dataset.lookChosen).toBe('true');
		expect(welcome()).toBeNull();
	});

	test('without one, the saved theme and choice are used as before', async () => {
		const chose = await mount(hatagoesUrl('/hatask'));
		expect(pane(chose).dataset.newLook).toBe('sakura');
		expect(pane(chose).dataset.lookChosen).toBe('true');
		expect(chose.querySelector<HTMLElement>('[data-hatagoes-root]')!.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.sakura.bg);
		cleanup?.();
		cleanup = undefined;
		fixture.lookChoice = null;
		const fresh = await mount(hatagoesUrl('/hatask'));
		await settle();
		expect(pane(fresh).dataset.lookChosen).toBe('false');
		expect(welcome()).not.toBeNull();
	});
});
// 旗鯖fork: 新デザインの通知ページ。シェルからテーマと見せ方を渡し、件数と行き先を受け取る。
describe('HataGoes new notifications page', () => {
	test('gets the new theme and is active on its view', async () => {
		const target = await mount(hatagoesUrl('notifications'));
		const page = target.querySelector<HTMLElement>('[data-notifications]')!;
		expect(page.dataset.theme).toBe('sakura');
		expect(page.dataset.active).toBe('true');
	});

	test('is not active while the home is shown', async () => {
		const home = await mount('/hatagoes');
		expect(home.querySelector<HTMLElement>('[data-notifications]')!.dataset.active).toBe('false');
	});

	test('its count feeds the header badge and its links open inside the shell', async () => {
		const target = await mount(hatagoesUrl('notifications'));
		// スマホの通知ページの見出しは「通知の設定」だけ（キャンバス）なので、ベルのしるしは PC 幅で見る。
		await resizeShell(target, 1280);
		target.querySelector<HTMLButtonElement>('[data-notice-count]')!.click();
		await settle();
		expect(target.querySelector('[data-header-action="notifications"]')?.textContent).toContain('7');
		target.querySelector<HTMLButtonElement>('[data-notice-open]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=garden'));
	});
});
describe('HataGoes search popup', () => {
	test.each(['book', 'mediaWork', 'mediaSession', 'log'])('closing %s synchronizes the URL and allows the same result to reopen', async kind => {
		const path = `/hatady?tab=records&hgKind=${kind}&hgId=record`;
		const target = await mount(hatagoesUrl(path));
		expect(fixture.results).toHaveLength(1);
		// 2026-11-27 段階8g：旧2段の画面タブの入れ物（結果を開いている間は隠していた）は無くなった
		fixture.results[0].closed(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=records'));
		router().pushByPath(hatagoesUrl(path)); await settle();
		expect(fixture.results).toHaveLength(2);
	});

	test('an old result close cannot replace a new result or another app', async () => {
		await mount(hatagoesUrl('/hatady?tab=records&hgKind=book&hgId=first'));
		const previous = fixture.results[0];
		const next = hatagoesUrl('/hatady?tab=records&hgKind=book&hgId=second');
		router().pushByPath(next); await settle();
		previous.closed(); await settle();
		expect(router().getCurrentFullPath()).toBe(next);
		router().pushByPath(hatagoesUrl('/hatask?tab=todo')); await settle();
		fixture.results[1].closed(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=todo'));
	});

	test('a failed detail open releases the URL so it can be retried', async () => {
		fixture.failResult = true;
		const path = hatagoesUrl('/hatady?tab=records&hgKind=log&hgId=missing');
		await mount(path);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=records'));
		fixture.failResult = false;
		router().pushByPath(path); await settle();
		expect(fixture.results).toHaveLength(1);
	});

	test('forced detail disposal on KeepAlive exit cannot navigate the inactive shell', async () => {
		const active = ref(true);
		const path = hatagoesUrl('/hatady?tab=records&hgKind=book&hgId=first');
		fixture.initialPath = path;
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => () => h(KeepAlive, null, { default: () => active.value ? h(Hatagoes) : null }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const replace = vi.spyOn(router(), 'replaceByPath');
		active.value = false; await settle();
		expect(replace).not.toHaveBeenCalled();
		expect(router().getCurrentFullPath()).toBe(path);
		replace.mockRestore();
	});

	test('opens above the current app without changing its route and returns focus on close', async () => {
		const path = hatagoesUrl('/hatask?tab=todo');
		const target = await mount(path);
		const trigger = target.querySelector<HTMLButtonElement>('button[aria-label="さがす"]')!;
		trigger.click(); await settle();
		expect(router().getCurrentFullPath()).toBe(path);
		expect(target.querySelector('[data-pane="hatask"]')?.getAttribute('data-active')).toBe('true');
		expect(window.document.body.querySelector('[data-search-active="true"]')).not.toBeNull();
		// 2026-11-20 利用者の指示: 開いているアプリの中から探すところから始める
		expect(window.document.body.querySelector('[data-search-active="true"]')?.getAttribute('data-search-scope')).toBe('hatask');
		(window.document.body.querySelector('[aria-label="検索を閉じる"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(path);
		expect(window.document.body.querySelector('[data-search-active="true"]')).toBeNull();
		expect(window.document.activeElement).toBe(trigger);
	});

	test('renders a direct search URL over Home and closes to Home', async () => {
		const target = await mount('/hatagoes?view=search');
		// 段階②：ホームの Today はスマホでも Hatask の小窓
		expect(target.querySelector('[data-home-pane][data-active="true"]')).not.toBeNull();
		expect(window.document.body.querySelector('[data-search-active="true"]')).not.toBeNull();
		expect(window.document.body.querySelector('[data-search-active="true"]')?.getAttribute('data-search-scope')).toBe('all');
		(window.document.body.querySelector('[aria-label="検索を閉じる"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
	});

	test('closes the popup before opening the selected result', async () => {
		const target = await mount('/hatagoes');
		(target.querySelector('button[aria-label="さがす"]') as HTMLButtonElement).click();
		await settle();
		(window.document.body.querySelector('[aria-label="検索結果を開く"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=todo'));
		expect(window.document.body.querySelector('[data-search-active="true"]')).toBeNull();
	});
});

// 旗鯖fork: 段階6.5。設定・通知の画面は見出しの「もどる」だけ。田ボタン（全てのアプリ）と空の画面タブは出さない。
test.each(['/hatagoes?view=settings', '/hatagoes?view=notifications'])('keeps back without the directory button or an empty app capsule on %s', async path => {
	const target = await mount(path);
	const header = target.querySelector('header')!;
	expect(header.querySelector('button[aria-label="もどる"]')).not.toBeNull();
	expect(target.querySelector('button[aria-label="全てのアプリ"]')).toBeNull();
	expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
	expect(target.querySelector('[data-shell-case]')).toBeNull();
});

describe('HataGoes common create', () => {
	// 2026-11-20「Open it directly」/ 2026-11-21 利用者の指示：スマホの新しいデザインでは、カレンダーと ToDo の下の＋で、それぞれの作成欄をケースに直接開く
	test.each([['/hatask?tab=cal', '予定を作成', 'event'], ['/hatask?tab=todo', 'ToDoを作成', 'todo'], ['/hatask?tab=meal', 'ごはんを記録', 'meal']])('on a phone, the ＋ in %s is labelled %s and opens that composer directly', async (path, label, kind) => {
		const target = await mount(hatagoesUrl(path));
		await resizeShell(target, 390);
		const plus = target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
		expect(plus).not.toBeNull();
		plus!.click();
		await settle();
		expect(fixture.created.at(-1)).toMatchObject({ app: 'hatask', kind });
		const dialog = window.document.body.querySelector('[role="dialog"][aria-label="作成"]');
		expect(dialog).not.toBeNull();
		// ケースは作成欄だけ（見出しとアプリごとのメニューは出さない）
		expect(dialog!.querySelector('h2')).toBeNull();
		expect([...dialog!.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Hatady')).toBe(false);
	});

	test('Hatask support button opens the existing support page', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		(target.querySelector('[aria-label="支援情報"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=support'));
	});
	test('feeds eligible ranked screens to Home and opens launcher choices as explicit destinations', async () => {
		const target = await mount('/hatagoes');
		const launcher = target.querySelector('[data-launcher-apps]')!.textContent ?? '';
		expect(launcher.startsWith('hatask.cal,hatask.todo,hatask.mood')).toBe(true);
		expect(launcher).not.toContain('hatask.scratchpad');
		(target.querySelector('[data-action="launcher-open"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=cal'));
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Today"]') as HTMLButtonElement).click();
		await settle();
		(target.querySelector('[data-action="launcher-all"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		expect(target.querySelector('section[aria-label="Apps"] [role="group"][aria-label="Hataskey App"]')).not.toBeNull();
		expect(window.document.body.querySelector('#hatagoes-screens-heading')).toBeNull();
	});

	test('shows Home header actions and returns to top without the retired feed header', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const header = target.querySelector('header')!;
		for (const label of ['Hataskを閉じる', 'さがす', '通知', 'Hataskの設定']) {
			expect(header.querySelector(`button[aria-label="${label}"]`)).not.toBeNull();
		}
		// 段階6.5：再読み込みはキャンバスの見出しに無い。Hatask 統合の段階①a：作成の＋はあり、「投稿する」は無い（キャンバス MergedPC）。
		expect(header.querySelector('button[aria-label="再読み込み"]')).toBeNull();
		expect(header.querySelector('button[aria-label="作成"]')).not.toBeNull();
		expect([...header.querySelectorAll('button')].some(item => item.textContent?.trim() === '投稿する')).toBe(false);
		// 利用者の指摘（2026-11-26）：PC の左上の Hatask のロゴは要らない（2026-11-18 に戻したものを外した）。ホームへは真ん中のピルの「Hatask」から
		expect(header.querySelector('button[aria-label="Hatask のホーム"]')).toBeNull();
		expect(header.querySelector('[class*=lookLeft] [data-hata-app-logo]')).toBeNull();
		expect(header.querySelector('small')).toBeNull();
		expect(header.querySelector('button[aria-label="先頭へ戻る"]')).toBeNull();
		const homeScrolls = fixture.homeScrolls;
		(header.querySelector('nav[aria-label="アプリ"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(fixture.homeScrolls).toBe(homeScrolls + 1);
	});

	// 利用者の指示（2026-11-18）：タブを移るときは画面ごとクロスフェード（View Transitions）。対応していなければすぐ切り替える
	test('switching apps cross-fades with a view transition and still switches without one', async () => {
		prefer.r.animation.value = true;
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		// 型の上では必ずある関数なので、差し替えと「無いとき」の確かめのために unknown として扱う
		const doc = window.document as unknown as { startViewTransition?: unknown };
		const original = doc.startViewTransition;
		const types = new Set<string>();
		const start = vi.fn((update: () => Promise<void>) => {
			const done = update();
			return { types, ready: Promise.resolve(), finished: done, updateCallbackDone: done, skipTransition: vi.fn() };
		});
		try {
			doc.startViewTransition = start;
			const tabs = target.querySelector('header nav[aria-label="アプリ"]');
			if (!tabs) throw new Error('Missing desktop app tabs');
			button(tabs, 'Apps').click();
			await settle();
			expect(start).toHaveBeenCalledOnce();
			expect(types.has('hatask-tab')).toBe(true);
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
			const apps = target.querySelector('section[aria-label="Apps"]');
			const outgoing = apps?.querySelector('[role="group"][aria-label="Hatask App"]');
			if (!apps || !outgoing) throw new Error('Missing Apps grid');
			button(apps, 'Hataskey App').click();
			await settle();
			expect(outgoing.hasAttribute('inert')).toBe(true);
			expect(apps.querySelector('[role="group"][aria-label="Hataskey App"]:not([inert])')).not.toBeNull();
			button(tabs, 'Hatady').click();
			await settle();
			expect(start).toHaveBeenCalledTimes(2);
			expect(router().getCurrentFullPath()).toContain('hatady');
			(target.querySelector('header nav[aria-label="Hatady"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
			await settle();
			expect(start).toHaveBeenCalledTimes(3);
			expect(router().getCurrentFullPath()).toBe('/hatagoes');
			doc.startViewTransition = undefined;
			const currentTabs = target.querySelector('header nav[aria-label="アプリ"]');
			if (!currentTabs) throw new Error('Missing desktop app tabs after returning home');
			button(currentTabs, 'Apps').click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
			expect(start).toHaveBeenCalledTimes(3);
		} finally {
			doc.startViewTransition = original;
			prefer.r.animation.value = false;
		}
	});

	test('app tabs always open their Home while explicit screen routes remain available', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		const tab = (label: string) => target.querySelector<HTMLButtonElement>(`nav[aria-label="モバイルアプリ"] button[aria-label="${label}"]`)!;
		expect(tab('Today').getAttribute('aria-label')).toBe('Today');
		// 段階6.5：下のナビはキャンバスどおり、いつも名前を出す。
		expect(tab('Today').textContent).toContain('Today');
		tab('Hatady').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		router().pushByPath(hatagoesUrl('/hatady?tab=collection')); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=collection'));
		tab('Apps').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		tab('Hatady').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		tab('HataFeed').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatafeed'));
		tab('Today').click(); await settle();
		expect(tab('Today').textContent).toContain('Today');
	});

	// 旗鯖fork: 段階6.5。HataGoes の画面と Hatask のシェルは新デザインのテーマの色（旧テーマの data-hatask-theme は付けない）。
	// 2026-11-26 段階8：PC の Hatady も新しいテーマ。2026-11-27 段階8g：スマホの Hatady も
	test('uses the new-design theme for the Home, Hatask and Hatady on both widths', async () => {
		fixture.appearance = { theme: 'akatsuki', cssVars: { '--surface': '#ffffffd1' } };
		const target = await mount('/hatagoes');
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		for (const width of [390, 1280]) {
			await resizeShell(target, width);
			expect(shell.dataset.look).toBe('true');
			expect(shell.dataset.hataskTheme).toBeUndefined();
			expect(shell.style.getPropertyValue('--hl-bg')).not.toBe('');
			router().pushByPath(hatagoesUrl('/hatask?tab=todo'));
			await settle();
			expect(shell.dataset.look).toBe('true');
			expect(shell.dataset.hataskTheme).toBeUndefined();
			expect(shell.style.getPropertyValue('--surface')).toBe('');
			router().pushByPath(hatagoesUrl('/hatady'));
			await settle();
			expect(shell.dataset.look).toBe('true');
			expect(shell.classList.contains('hatady-scope')).toBe(false);
			expect(shell.style.getPropertyValue('--hl-bg')).not.toBe('');
			expect(target.querySelector('header button[aria-label="Hatadyを閉じる"]')).not.toBeNull();
			expect(target.querySelector('header button[aria-label="終了"]')).toBeNull();
			router().pushByPath('/hatagoes');
			await settle();
		}
	});

	// 段階⑦：旧 HataGoes ホームのテーマ（クリスマスの雪の効果・帽子を含む）は部品ごと撤去した
	test('the shell carries no old home-theme or Christmas attributes', async () => {
		const target = await mount('/hatagoes');
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		expect(shell.hasAttribute('data-christmas')).toBe(false);
		expect(shell.hasAttribute('data-hatask-theme')).toBe(false);
		expect(shell.hasAttribute('data-hatask-mode')).toBe(false);
		expect(shell.hasAttribute('data-look')).toBe(true); // 陽性対照：新しいテーマの印は付いている
	});

	test('keeps Home quick actions in their owning apps and Home tab returns to top', async () => {
		const target = await mount('/hatagoes');
		for (const action of ['mood', 'water', 'meal']) {
			(target.querySelector(`[data-action="${action}"]`) as HTMLButtonElement).click();
			await settle();
		}
		// ごはんは記録画面を開くまでの待ちが長い（以前は後ろの読書の操作のぶん待てていた）。
		await settle();
		expect(fixture.homeActions).toEqual(['mood:3', 'water:2026-10-03', 'meal:lunch']);
		expect(fixture.homeUsage.mock.calls).toEqual(['mood', 'water', 'meal'].map(id => ['owner', id]));
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(target.querySelector('[data-hatagoes-mobile-create] form[data-meal-slot="lunch"]')).not.toBeNull();
		const mobileNav = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		for (const app of ['Today', 'Apps', 'Hatady', 'HataFeed']) expect(mobileNav.textContent).toContain(app);
		expect(mobileNav.textContent).not.toContain('HataIgo');
		expect(mobileNav.querySelector('button[aria-label="作成を閉じる"]')).not.toBeNull();
		expect(mobileNav.parentElement?.querySelector(':scope > button[aria-label="作成を閉じる"]')).toBeNull();
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Today"]') as HTMLButtonElement).click();
		expect(fixture.homeScrolls).toBe(1);
	});

	test.each(['mood', 'water', 'meal', 'todo'])('does not count a failed %s action as home usage', async action => {
		fixture.failHomeActions = true;
		const target = await mount('/hatagoes');
		(target.querySelector(`[data-action="${action}"]`) as HTMLButtonElement).click();
		await settle();
		expect(fixture.homeUsage).not.toHaveBeenCalled();
	});

	test.each(['mood', 'water', 'meal', 'todo'])('counts %s only once after its owning app accepts the pending operation', async action => {
		let finish: (() => void) | undefined;
		fixture.pendingHomeAction = new Promise<void>(resolve => { finish = resolve; });
		const target = await mount('/hatagoes');
		const trigger = target.querySelector(`[data-action="${action}"]`) as HTMLButtonElement;
		trigger.click(); trigger.click();
		await settle();
		expect(fixture.homeUsage).not.toHaveBeenCalled();
		if (!finish) throw new Error('Missing pending operation');
		finish(); await settle();
		expect(fixture.homeUsage.mock.calls).toEqual([['owner', action]]);
	});

	test('keeps one plus button in the third mobile tab on Home and app screens', async () => {
		const target = await mount('/hatagoes');
		const nav = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		const labels = () => [...nav.querySelectorAll('button')].map(item => item.getAttribute('aria-label'));
		// 利用者の指摘（2026-11-17）：ホームの＋は Timeline のタブのときだけ「投稿する」（投稿シート）。Today とアプリの画面では「作成」。
		expect(labels()).toEqual(['Today', 'Apps', '作成', 'Hatady', 'HataFeed']);
		const plus = nav.querySelector<HTMLButtonElement>('button[aria-label="作成"]')!;
		button(target.querySelector<HTMLElement>('[data-shell-case]')!, 'Timeline').click(); await settle();
		expect(nav.querySelector('button[aria-label="投稿する"]')).toBe(plus);
		(nav.querySelector('button[aria-label="Apps"]') as HTMLButtonElement).click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		expect(nav.querySelector('button[aria-label="作成"]')).toBe(plus);
		expect(labels()).toEqual(['Today', 'Apps', '作成', 'Hatady', 'HataFeed']);
		(nav.querySelector('button[aria-label="Today"]') as HTMLButtonElement).click(); await settle();
		expect(nav.querySelector('button[aria-label="投稿する"]')).toBe(plus);
		expect(nav.parentElement?.querySelector(':scope > button[aria-label="投稿する"]')).toBeNull();
		expect(nav.querySelector('button[aria-label="HataIgo"]')).toBeNull();
	});

	test('the phone home ＋ opens the create menu on Today and the post sheet on Timeline', async () => {
		const target = await mount('/hatagoes');
		const plus = () => target.querySelector<HTMLButtonElement>('nav[aria-label="モバイルアプリ"] button[aria-label="作成"], nav[aria-label="モバイルアプリ"] button[aria-label="投稿する"]')!;
		plus().click(); await settle();
		expect(fixture.openCompose).not.toHaveBeenCalled();
		expect(target.querySelector('[data-hatagoes-mobile-create]')).not.toBeNull();
		target.querySelector<HTMLButtonElement>('button[aria-label="作成を閉じる"]')!.click(); await settle();
		await vi.waitFor(() => expect(target.querySelector('[data-hatagoes-mobile-create]')).toBeNull());
		button(target.querySelector<HTMLElement>('[data-shell-case]')!, 'Timeline').click(); await settle();
		plus().click(); await settle();
		expect(fixture.openCompose).toHaveBeenCalledOnce();
	});

	// 利用者の指摘（2026-11-17）：投稿シートを開いたままほかの画面へ移るとき、入力中なら破棄してよいか確かめてから閉じる。
	test('leaving Home with the post sheet open asks before discarding typed text', async () => {
		const target = await mount('/hatagoes');
		const nav = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		fixture.composeOpen = true;
		fixture.composeDirty = true;
		fixture.confirm.mockResolvedValueOnce({ canceled: true });
		(nav.querySelector('button[aria-label="Apps"]') as HTMLButtonElement).click(); await settle();
		expect(fixture.confirm).toHaveBeenCalledOnce();
		expect(fixture.confirm.mock.calls[0][0].text).toBe('入力中の内容は破棄されます。移動しますか？');
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(fixture.closeCompose).not.toHaveBeenCalled();
		fixture.confirm.mockResolvedValueOnce({ canceled: false });
		(nav.querySelector('button[aria-label="Apps"]') as HTMLButtonElement).click(); await settle();
		expect(fixture.closeCompose).toHaveBeenCalledWith(true);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
	});

	test('leaving Home with an empty post sheet closes it without asking', async () => {
		const target = await mount('/hatagoes');
		fixture.composeOpen = true;
		fixture.composeDirty = false;
		(target.querySelector('header button[aria-label="通知"]') as HTMLButtonElement).click(); await settle();
		expect(fixture.confirm).not.toHaveBeenCalled();
		expect(fixture.closeCompose).toHaveBeenCalledWith(false);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('notifications'));
	});
	test('empty plus-menu pins expand on demand and collapse when reopening the menu after editing', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		const dialog = await showCreate(target);
		const label = '＋メニューに表示する項目';
		const disclosure = button(dialog, label);
		const pins = disclosure.closest('section');
		if (!pins) throw new Error('Missing app pins');
		expect(disclosure.getAttribute('aria-expanded')).toBe('false');
		expect(pins.querySelectorAll('button')).toHaveLength(1);
		disclosure.click();
		await settle();
		expect(disclosure.getAttribute('aria-expanded')).toBe('true');
		expect(pins.querySelector('button[aria-label="＋メニューに表示する項目を編集"]')).not.toBeNull();
		button(pins, '追加').click();
		await settle();
		const editor = window.document.body.querySelector('[role="dialog"][aria-label="＋メニューに表示する項目"]');
		if (!editor) throw new Error('Missing plus-menu pin editor');
		editor.querySelector<HTMLButtonElement>('button[aria-label="閉じる"]')?.click();
		await settle();
		expect(button(await showCreate(target), label).getAttribute('aria-expanded')).toBe('false');
	});
	test('loaded pins appear immediately and removing the last pin restores the collapsed heading', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		const dialog = await showCreate(target);
		const label = '＋メニューに表示する項目';
		expect(button(dialog, label).getAttribute('aria-expanded')).toBe('false');
		appPins.value = ['hatask.recipe'];
		await settle();
		const pin = dialog.querySelector('button[aria-label="レシピ"]');
		expect(pin).not.toBeNull();
		expect(pin?.closest('section')?.querySelector('h3')?.textContent).toBe(label);
		expect(dialog.querySelector('button[aria-label="＋メニューに表示する項目を編集"]')).not.toBeNull();
		appPins.value = [];
		await settle();
		expect(button(dialog, label).getAttribute('aria-expanded')).toBe('false');
		expect(dialog.querySelector('button[aria-label="＋メニューに表示する項目を編集"]')).toBeNull();
	});
	test('joins the mobile create panel to the bottom nav and reuses the same plus button to close it', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		const nav = target.querySelector<HTMLElement>('nav[aria-label="モバイルアプリ"]')!.parentElement!;
		const plus = nav.querySelector<HTMLButtonElement>('button[aria-label="作成"]')!;
		expect(plus.closest('nav')).toBe(nav.querySelector('nav[aria-label="モバイルアプリ"]'));
		expect(plus).toBe(nav.querySelector('nav[aria-label="モバイルアプリ"]')?.querySelectorAll('button')[2]);
		plus.click();
		await settle();
		const panel = target.querySelector<HTMLElement>('[data-hatagoes-mobile-create]');
		expect(panel?.nextElementSibling).toBe(nav);
		expect(nav.dataset.createExpanded).toBe('true');
		expect(plus.dataset.open).toBe('true');
		expect(plus.getAttribute('aria-label')).toBe('作成を閉じる');
		expect(panel?.querySelector('[aria-label="作成"]')).not.toBeNull();
		const returnFocus = vi.spyOn(plus, 'focus');
		plus.click();
		await settle();
		expect(plus.dataset.open).toBe('false');
		await vi.waitFor(() => expect(target.querySelector('[data-hatagoes-mobile-create]')).toBeNull());
		expect(returnFocus).toHaveBeenCalledWith({ preventScroll: true });
		expect(nav.dataset.createExpanded).toBe('false');
	});

	test('cancels a mobile close when plus is pressed again and closes with Escape', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		const nav = target.querySelector<HTMLElement>('nav[aria-label="モバイルアプリ"]')!.parentElement!;
		const plus = nav.querySelector<HTMLButtonElement>('button[aria-label="作成"]')!;
		plus.click(); await settle();
		plus.click(); plus.click();
		await settle();
		expect(target.querySelector('[data-hatagoes-mobile-create]')).not.toBeNull();
		expect(nav.dataset.createExpanded).toBe('true');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(plus.dataset.open).toBe('false');
		await vi.waitFor(() => expect(nav.dataset.createExpanded).toBe('false'));
	});

	test('caps the mobile sheet, preserves an open form across width changes, then adopts the new layout on reopen', async () => {
		// ToDo の画面の＋は ToDo の作成欄を直接開く（2026-11-21）ので、作成メニューのある きもち の画面で確かめる
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		const header = shell.querySelector<HTMLElement>('header')!;
		// 段階6.5：スマホの Hatask では、見出しの下の入れ物（data-shell-case）が2段目にあたる。
		const screens = shell.querySelector<HTMLElement>('[data-shell-case]')!;
		const nav = shell.querySelector<HTMLElement>('nav[aria-label="モバイルアプリ"]')!.parentElement!;
		Object.defineProperty(shell, 'clientWidth', { configurable: true, value: 400 });
		Object.defineProperty(shell, 'clientHeight', { configurable: true, value: 300 });
		Object.defineProperty(header, 'offsetHeight', { configurable: true, value: 60 });
		Object.defineProperty(screens, 'offsetHeight', { configurable: true, value: 70 });
		Object.defineProperty(nav, 'offsetHeight', { configurable: true, value: 60 });
		Object.defineProperty(nav.querySelector('nav'), 'offsetHeight', { configurable: true, value: 60 });
		window.dispatchEvent(new Event('resize'));
		(nav.querySelector('button[aria-label="作成"]') as HTMLButtonElement).click();
		await settle();
		expect(shell.querySelector<HTMLElement>('[data-hatagoes-mobile-create] > div')?.style.maxHeight).toBe('78px');
		button(shell.querySelector<HTMLElement>('[data-hatagoes-mobile-create]')!, 'ToDo').click();
		await settle();
		const surface = fixture.created.at(-1)?.surface;
		if (!surface) throw new Error('Missing inline create surface');
		const draft = window.document.createElement('input');
		draft.value = '入力途中のToDo';
		surface.append(draft);
		Object.defineProperty(shell, 'clientWidth', { configurable: true, value: 1000 });
		window.dispatchEvent(new Event('resize'));
		await settle();
		expect(shell.querySelector('[data-hatagoes-mobile-create]')).not.toBeNull();
		expect(fixture.created.at(-1)?.surface).toBe(surface);
		expect(surface.querySelector('input')).toBe(draft);
		expect(draft.value).toBe('入力途中のToDo');
		expect(window.document.body.querySelectorAll('[role="dialog"][aria-label="作成"]')).toHaveLength(1);
		(nav.querySelector('button[data-open="true"]') as HTMLButtonElement).click();
		await settle();
		await vi.waitFor(() => expect(shell.querySelector('[data-hatagoes-mobile-create]')).toBeNull());
		(nav.querySelector('button[aria-label="作成"]') as HTMLButtonElement).click();
		await settle();
		expect(shell.querySelectorAll('[data-hatagoes-mobile-create]')).toHaveLength(0);
		expect(window.document.body.querySelectorAll('[role="dialog"][aria-label="作成"]')).toHaveLength(1);
	});
	// 2026-11-27 段階8g：「設定の選択」（Hatady の設定／共通設定）は旧い2段の見出しの歯車だけの機能。スマホの Hatady の設定は Hatady の画面の歯車（Hatady の設定）。旧い見出しの撤去は段階9

	// 段階6.5：Hatask の中の歯車はキャンバスどおり「Hataskの設定」。選択のポップアップを挟まずに開く。
	// 統合（2026-11-18）：Hatask の設定はシェルの設定画面にまとめたので、ポップアップ（bridge.openSettings）は開かない。
	test('opens the unified settings view directly from the gear inside Hatask', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		for (const width of [390, 1280]) {
			router().pushByPath(hatagoesUrl('/hatask?tab=todo'));
			await settle();
			await resizeShell(target, width);
			fixture.settingsCalls.length = 0;
			expect(router().getCurrentFullPath()).not.toBe(hatagoesUrl('settings')); // 陽性対照: まだ設定画面ではない
			(target.querySelector('header button[aria-label="Hataskの設定"]') as HTMLButtonElement).click();
			await settle();
			expect(window.document.body.querySelector('[aria-label="設定の選択"]')).toBeNull();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('settings'));
			expect(fixture.settingsCalls).toEqual([]);
		}
	});

	// 再読み込みのボタンはキャンバスの見出しに無いので、今は2段のままの Hatady・HataFeed にだけ残る。
	// 2026-11-27 段階8g：再読み込みのボタンは旧い2段の見出しだけにあった（キャンバスの見出しには無い。Hatady は引っ張って再読み込み）。旧い見出しの撤去は段階9

	test('routes Hatady and HataFeed status notices through the shell queue', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		hatadyNotice.value = { id: 1, message: '記録しました', duration: 5000 };
		await settle();
		expect(context.items.value[0]).toMatchObject({ source: 'status', message: '記録しました' });
		expect(hatadyNotice.value).toBeNull();
		(target.querySelector('button[aria-label="HataFeed"]') as HTMLButtonElement).click();
		await settle();
		hataFeedNotify('更新しました。');
		await settle();
		expect(context.items.value[0]).toMatchObject({ source: 'status', message: '更新しました' });
		expect(context.surface.value?.target.value?.isConnected).toBe(true);
	});
	// 段階6.5：スマホのホームと Hatask は見出しの下の入れ物で通知を見せる。入れ物の無い画面（設定など）は見出しの下の控え、
	// 2026-11-27 段階8g：スマホの Hatady も見出しの下の入れ物。
	test('moves the mobile notification host between the new case and its fallback, also for Hatady', async () => {
		const target = await mount('/hatagoes');
		const context = getNotificationPageContext()!;
		const outline = () => context.surface.value?.outline.value ?? null;
		const host = () => context.surface.value?.target.value ?? null;
		const homeCase = outline();
		expect(target.querySelector('[data-shell-case]')?.contains(homeCase)).toBe(true);
		expect(homeCase?.contains(host())).toBe(true);
		router().pushByPath(hatagoesUrl('settings'));
		await settle();
		const fallback = outline();
		expect(fallback).not.toBe(homeCase);
		expect(target.querySelector('header')?.contains(fallback)).toBe(true);
		expect(fallback?.contains(host())).toBe(true);
		(target.querySelector('button[aria-label="Hatady"]') as HTMLButtonElement).click();
		await settle();
		const central = outline();
		expect(central).not.toBe(fallback);
		expect(central?.contains(host())).toBe(true);
		expect(target.querySelector('[data-shell-case][data-hatady="true"]')?.contains(central)).toBe(true);
	});
	// 旗鯖fork(2026-11-27 利用者の指摘「モーダルが出ているときなどに、見出しの通知の枠が枠に沿わない」): 入れ物のにじみは、入れ物の大きさが変わる
	// （通知が来て伸びる・幅が動く）たびに測り直す。拡大縮小の動きの途中の見た目の大きさではなく、レイアウトの大きさで測る
	test('the shell notice glow follows its outline when the outline resizes, using the layout size', async () => {
		const observers: { callback: () => void; targets: Element[] }[] = [];
		vi.stubGlobal('ResizeObserver', class {
			targets: Element[] = [];
			callback: () => void;
			constructor(callback: () => void) { this.callback = callback; observers.push(this); }
			observe(element: Element) { this.targets.push(element); }
			unobserve() {}
			disconnect() { this.targets = []; }
		});
		try {
			const target = await mount('/hatagoes');
			const outline = target.querySelector<HTMLElement>('[data-shell-case] > div')!;
			let size = { width: 358, height: 50 };
			Object.defineProperty(outline, 'offsetWidth', { configurable: true, get: () => size.width });
			Object.defineProperty(outline, 'offsetHeight', { configurable: true, get: () => size.height });
			// 拡大の動きの途中（0.9倍）に見える大きさ
			vi.spyOn(outline, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, size.width * 0.9, size.height * 0.9));
			const resize = () => { for (const observer of observers) if (observer.targets.includes(outline)) observer.callback(); };
			getNotificationPageContext()!.enqueueStatus('保存しました');
			await settle();
			resize();
			await settle();
			const glow = () => outline.querySelector('[class*=noticeBloom] svg');
			expect(glow()?.getAttribute('viewBox')).toBe('0 0 358 50');
			// 通知が来て入れ物が伸びた
			size = { width: 358, height: 122 };
			resize();
			await settle();
			expect(glow()?.getAttribute('viewBox')).toBe('0 0 358 122');
		} finally {
			vi.unstubAllGlobals();
		}
	});
	// 旗鯖fork: お知らせの間、進み具合は毎フレーム変わる。線だけが追い、外枠（とペイン）は描き直さない
	test('the notice glow follows the elapsed time without re-rendering the shell', async () => {
		const target = await mount('/hatagoes');
		const outline = target.querySelector<HTMLElement>('[data-shell-case] > div')!;
		Object.defineProperty(outline, 'offsetWidth', { configurable: true, value: 358 });
		Object.defineProperty(outline, 'offsetHeight', { configurable: true, value: 50 });
		const context = getNotificationPageContext()!;
		context.enqueueStatus('保存しました');
		window.dispatchEvent(new Event('resize'));
		await settle();
		const bloom = outline.querySelector<HTMLElement>('[class*=noticeBloom]')!;
		expect(bloom.parentElement).toBe(outline);
		expect(bloom.getAttribute('aria-hidden')).toBe('true');
		expect(bloom.dataset.leaving).toBe('false');
		const offset = () => String(bloom.querySelector('path')!.style.strokeDashoffset);
		expect(offset()).toBe('100');
		context.items.value[0].elapsed = 2500;
		await settle();
		expect(offset()).toBe('50');
		const shell = readFileSync(resolve(process.cwd(), 'src/pages/hatagoes.vue'), 'utf8');
		expect(shell.slice(0, shell.indexOf('<script'))).not.toContain('noticeProgress');
	});
	test('pauses a mobile notice only while a mouse is over its actual notification surface', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		context.enqueueStatus('更新しました');
		await settle();
		const actualSurface = context.surface.value?.outline.value;
		const bottomApps = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		// 2026-11-27 段階8g：お知らせの面の外側は、見出しの下の入れ物の行（旧2段の画面一覧は無くなった）
		const outerNav = target.querySelector('header')!;

		function pointer(element: Element, type: string, pointerType: string) {
			const event = new window.Event(type);
			Object.defineProperty(event, 'pointerType', { value: pointerType });
			element.dispatchEvent(event);
		}

		expect(actualSurface).not.toBe(outerNav);
		pointer(bottomApps, 'pointerenter', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(false);
		pointer(outerNav, 'pointerenter', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(false);
		pointer(actualSurface!, 'pointerenter', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(true);
		pointer(actualSurface!, 'pointerleave', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(false);
		pointer(actualSurface!, 'pointerenter', 'touch');
		expect(context.surface.value?.paused?.value).toBe(false);
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		Object.defineProperty(shell, 'clientWidth', { configurable: true, value: 1000 });
		window.dispatchEvent(new Event('resize'));
		await settle();
		const desktopSurface = context.surface.value?.outline.value;
		expect(desktopSurface).not.toBe(actualSurface);
		pointer(actualSurface!, 'pointerenter', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(false);
		pointer(desktopSurface!, 'pointerenter', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(true);
		pointer(desktopSurface!, 'pointerleave', 'mouse');
		expect(context.surface.value?.paused?.value).toBe(false);
	});
	test('holds the notification host through glow exit and cancels the exit for a new notice', async () => {
		await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		const host = context.surface.value?.target.value as HTMLElement;
		vi.useFakeTimers();
		try {
			context.enqueueStatus('一件目');
			context.height.value = 72;
			await settle();
			expect(host.style.height).toBe('72px');
			context.dismiss(context.items.value[0].id);
			await settle();
			expect(host.style.height).toBe('72px');
			vi.advanceTimersByTime(300);
			context.enqueueStatus('二件目');
			await settle();
			expect(host.style.height).toBe('72px');
			vi.advanceTimersByTime(550);
			await settle();
			expect(host.style.height).toBe('72px');
			context.dismiss(context.items.value[0].id);
			await settle();
			vi.advanceTimersByTime(550);
			await settle();
			expect(host.style.height).toBe('0px');
		} finally { vi.useRealTimers(); }
	});
	test('札の部品を読み終えるまでは、お知らせの枠を開かない', async () => {
		await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		const host = context.surface.value?.target.value as HTMLElement;
		const card = hataskeyToastCard as ShallowRef<object | null>;
		const loaded = card.value;
		try {
			card.value = null;
			context.enqueueStatus('記録しました');
			await settle();
			expect(host.style.height).toBe('0px');
			card.value = loaded;
			await settle();
			expect(host.style.height).not.toBe('0px');
		} finally { card.value = loaded; }
	});
	test('uses the dialog as the notification target and outline while it is active', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		context.enqueueStatus('保存しました');
		await settle();
		const shellOutline = context.surface.value?.outline.value;
		const hover = new window.Event('pointerenter');
		Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
		shellOutline?.dispatchEvent(hover);
		expect(context.surface.value?.paused?.value).toBe(true);
		const dialog = window.document.createElement('div');
		window.document.body.append(dialog);
		hatadyDialogSurfaces.value = [dialog];
		await settle();
		expect(context.surface.value?.target.value).toBe(dialog);
		expect(context.surface.value?.outline.value).toBe(dialog);
		expect(context.surface.value?.paused?.value).toBe(false);
		expect(target.querySelectorAll('[aria-hidden="true"] svg[data-integrated="true"]')).toHaveLength(0);
		// 面の中の入れ物に出すときは、入れ物のまわりをなぞる
		const panelCase = window.document.createElement('div');
		panelCase.setAttribute('data-notice-outline', '');
		const host = window.document.createElement('div');
		panelCase.append(host);
		window.document.body.append(panelCase);
		hatadyDialogSurfaces.value = [dialog, host];
		await settle();
		expect(context.surface.value?.target.value).toBe(host);
		expect(context.surface.value?.outline.value).toBe(panelCase);
		panelCase.remove();
		hatadyDialogSurfaces.value = [];
		await settle();
		expect(context.surface.value?.outline.value).toBe(shellOutline);
		dialog.remove();
	});
	test('does not revive a dismissed glow when a dialog opens during its exit', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext()!;
		const host = context.surface.value?.target.value as HTMLElement;
		const dialog = window.document.createElement('div');
		window.document.body.append(dialog);
		vi.useFakeTimers();
		try {
			context.enqueueStatus('保存しました');
			await settle();
			context.dismiss(context.items.value[0].id);
			await settle();
			expect(host.style.height).toBe('64px');
			hatadyDialogSurfaces.value = [dialog];
			await settle();
			expect(host.style.height).toBe('0px');
			hatadyDialogSurfaces.value = [];
			await settle();
			vi.advanceTimersByTime(550);
			await settle();
			expect(host.style.height).toBe('0px');
			expect(target.querySelector('[data-leaving="true"]')).toBeNull();
		} finally { vi.useRealTimers(); dialog.remove(); }
	});
	test('keeps browser metadata owned by the shell across embedded app changes', async () => {
		fixture.initialPath = hatagoesUrl('/hatask?tab=todo');
		const titles: string[] = [];
		const target = window.document.createElement('div'); window.document.body.append(target);
		const app = createApp({ setup: () => {
			provideMetadataReceiver(getter => { titles.push(getter().title); });
			return () => h(Hatagoes);
		} });
		app.mount(target); cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(titles.at(-1)).toBe('Hatask');
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Today"]') as HTMLButtonElement).click();
		await settle();
		expect(titles.at(-1)).toBe('Hatask');
		(target.querySelector('button[aria-label="Hatady"]') as HTMLButtonElement).click();
		await settle();
		expect(titles.at(-1)).toBe('Hatady');
		expect(titles).not.toContain('Embedded hatask');
		expect(titles).not.toContain('Embedded hatady');
	});
	// 2026-11-26 段階8：PC の Hatady の画面タブは融合型のナビの中（旧2段の画面一覧・戻る・ロゴは出さない）
	test('uses the owning app screens in the fused PC Hatady nav', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=collection&hgScope=mine'));
		await resizeShell(target, 1000);
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		const nav = target.querySelector('header nav[aria-label="Hatady"]')!;
		expect(nav.querySelector('button[aria-label="コレクション"]')?.getAttribute('aria-current')).toBe('page');
		expect(nav.querySelector('button[aria-label="タイムライン"]')).not.toBeNull();
		expect(nav.querySelector('button[aria-label="ToDo"]')).toBeNull();
		expect(target.querySelector('header button[class*=brand]')).toBeNull();
		expect(target.querySelector('header [aria-label="戻る"]')).toBeNull();
		nav.querySelector<HTMLButtonElement>('button[aria-label="ホーム"]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=home'));
	});

	// 2026-11-26 段階8：旧2段の見出しの置き場（日付・記録）はスマホの Hatady だけ。PC は融合型の見出しの置き場（右の先頭・2段目・メニュー）
	test('places the Hatady action targets for each header and hides them for other apps', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=records'));
		await resizeShell(target, 1000);
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(target.querySelector('[class*=hatadyActions]')).toBeNull();
		expect(target.querySelector('header [class*=dyActions]')).not.toBeNull();
		// 2026-11-27 段階8g：スマホも新しい見出しの置き場（右＝見出しの右、2段目＝見出しの下の入れ物）。旧い置き場は無い
		await resizeShell(target, 390);
		expect(target.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(target.querySelector('[class*=hatadyActions]')).toBeNull();
		expect(target.querySelector('header [class*=dyActions]')).not.toBeNull();
		expect(target.querySelector('[data-shell-case] [class*=dyRowMobile]')).not.toBeNull();
		target.querySelector<HTMLButtonElement>('nav[aria-label="モバイルアプリ"] button[aria-label="Today"], button[aria-label="Hatask"]')?.click();
		await settle();
		expect(target.querySelector('[class*=hatadyActions]')).toBeNull();
		expect(target.querySelector('[class*=dyActions]')).toBeNull();
	});

	test('background layout follows the actual shell width when resizing across the mobile boundary', async () => {
		const target = await mount('/hatagoes');
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]');
		if (!shell) throw new Error('Missing HataGoes shell');
		for (const width of [390, 1280, 850, 851, 320]) {
			Object.defineProperty(shell, 'clientWidth', { configurable: true, value: width });
			window.dispatchEvent(new Event('resize'));
			await settle();
			expect(shell.dataset.narrow).toBe(String(width <= 850));
		}
	});

	// 2026-11-27 段階8g：旧い2段の見出しの並びのテストは、新しい見出しのテスト（the phone Hatady header comes from the canvas…）に置き換えた

	// 2026-11-27 段階8g：旧い2段の見出しの「戻る」は無くなった（結果の詳細は自分の窓で閉じる。住所の同期は HataGoes search popup のテスト）

	// 旗鯖fork: 段階6.5。Hatask の画面タブは、スマホでは見出しの下の入れ物。田ボタン（全てのアプリ）は置かず、支援情報・スタッフの画面は入れ物の端。
	// 段階①b：PC では画面タブを置かず、見出しはアプリの切り替えのまま。中身はパネルになり、← ・ホーム・題名の帯が付く（キャンバス MergedPC）。
	test('puts the Hatask screens in the case below the phone header and opens them on the PC as a panel', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		await resizeShell(target, 320);
		const mobileCase = target.querySelector<HTMLElement>('[data-shell-case]')!;
		const screens = mobileCase.querySelector<HTMLElement>('nav[aria-label="画面一覧"]')!;
		expect(screens.querySelector('button[aria-label="ToDo"]')?.getAttribute('aria-current')).toBe('page');
		expect(screens.querySelector('button[aria-label="ToDo"]')?.textContent).toBe('ToDo');
		expect(screens.querySelector('button[aria-label="カレンダー"]')?.textContent).toBe('');
		for (const label of ['支援情報', 'モデレーション']) expect(screens.querySelectorAll(`:scope > button[aria-label="${label}"]`)).toHaveLength(1);
		expect(target.querySelector('button[aria-label="全てのアプリ"]')).toBeNull();
		const header = target.querySelector('header')!;
		expect(header.querySelector('h1')?.textContent).toBe('Hatask');
		expect(Array.from(header.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['もどる', 'さがす', '通知', 'Hataskの設定']);
		await resizeShell(target, 1280);
		expect(target.querySelector('[data-shell-case]')).toBeNull();
		expect(header.querySelector('nav[aria-label="画面一覧"]')).toBeNull();
		expect(header.querySelector('nav[aria-label="ほかの行き先"]')).toBeNull();
		expect(header.querySelector('nav[aria-label="アプリ"] button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Hatask');
		expect(header.querySelector('button')?.getAttribute('aria-label')).toBe('Hataskを閉じる');
		expect(Array.from(header.querySelectorAll('[class*=lookRight] > button'), item => item.getAttribute('aria-label'))).toEqual(['作成', 'さがす', '通知', 'Hataskの設定']);
		expect([...header.querySelectorAll('button')].some(item => item.textContent?.trim() === '投稿する')).toBe(false);
		const content = target.querySelector<HTMLElement>('[data-panel]')!;
		expect(content.dataset.panel).toBe('true');
		const bar = content.querySelector<HTMLElement>('[class*=panelBar]')!;
		expect(Array.from(bar.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['もどる', 'ホーム']);
		expect(bar.querySelector('h2')?.textContent).toBe('ToDo');
		(bar.querySelector('button[aria-label="ホーム"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(content.dataset.panel).toBe('false');
		expect(content.querySelector('[class*=panelBar]')).toBeNull();
	});

	// 段階③：デッキ UI の窓（MkPageWindow）の中。窓の枠に × があるので中には置かず、幅が狭くても PC の見出しと統合ホームで出す（キャンバス MergedDeck）。
	test('in a deck window it keeps the PC header without its own close button and shows the merged home', async () => {
		const closeWindow = vi.fn();
		fixture.initialPath = '/hatagoes';
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => { provide(DI.pageWindowClose, closeWindow); return () => h(Hatagoes); } });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		await resizeShell(target, 760);
		expect(target.querySelector<HTMLElement>('[data-hatagoes-root]')!.dataset.window).toBe('true');
		const header = target.querySelector('header')!;
		expect(header.dataset.narrow).toBe('false');
		expect(header.querySelector('button[aria-label="Hataskを閉じる"]')).toBeNull();
		expect(header.querySelector('button[aria-label="もどる"]')).toBeNull();
		expect(header.querySelector('h1')).toBeNull();
		expect(Array.from(header.querySelectorAll('nav[aria-label="アプリ"] button'), item => item.getAttribute('aria-label'))).toEqual(['Hatask', 'Apps', 'Hatady', 'HataFeed']);
		expect(target.querySelector('[data-shell-case]')).toBeNull();
		const pane = target.querySelector<HTMLElement>('[data-pane="hatask"]')!;
		expect(pane.dataset.homePane).toBe('true');
		expect(pane.getAttribute('windowed')).toBe('true');
		router().pushByPath(hatagoesUrl('notifications'));
		await settle();
		expect(header.querySelector('button[aria-label="もどる"]')).not.toBeNull();
		expect(closeWindow).not.toHaveBeenCalled();
	});

	// 2026-11-24：デッキの窓の HataFeed（キャンバス HataFeedDeck）。× は窓の枠にあるので置かない。選んでいるタブの押し直しは画面へ伝える
	test('in a deck window the HataFeed header has no close button and reports a press on the current tab', async () => {
		fixture.initialPath = hatagoesUrl('/hatafeed?tab=issues');
		fixture.reselected.length = 0;
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => { provide(DI.pageWindowClose, vi.fn()); return () => h(Hatagoes); } });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		await resizeShell(target, 760);
		const header = target.querySelector<HTMLElement>('header')!;
		expect([header.dataset.mode, header.dataset.narrow]).toEqual(['hatafeed', 'false']);
		expect(header.querySelector('button[aria-label="HataFeedを閉じる"]')).toBeNull();
		const left = [...header.querySelectorAll<HTMLButtonElement>('[class*=lookLeft] > button')];
		expect(left).toHaveLength(1);
		expect(left[0].getAttribute('aria-label')).toMatch(/^プロジェクトを切り替え（現在：.+）$/u);
		expect(left[0].title).not.toBe('');
		const tab = (label: string) => header.querySelector<HTMLButtonElement>(`nav[aria-label="HataFeed"] button[aria-label="${label}"]`)!;
		tab('ホーム').click();
		await settle();
		// 陽性対照：別のタブを押しても伝えない
		expect(fixture.reselected).toEqual([]);
		tab('ホーム').click();
		await settle();
		expect(fixture.reselected).toEqual(['hatafeed']);
		header.querySelector<HTMLButtonElement>('[class*=lookRight] > button[title="作成"]')!.click();
		await settle();
		expect(window.document.body.querySelector('[role="dialog"][aria-label="作成"]')?.getAttribute('data-window')).toBe('true');
	});

	// 旗鯖fork: PC では見せない HatagoesNewHome を作らない（隠れたままタイムラインを読み続けるため）。スマホ幅になったら作り、広げても外さない
	test('creates the mobile home only once the shell has been narrow', async () => {
		const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1280);
		try {
			const target = await mount('/hatagoes');
			expect(target.querySelector('[data-hatagoes-home-scroll]')).not.toBeNull();
			expect(target.querySelector('[data-new-home]')).toBeNull();
			await resizeShell(target, 400);
			expect(target.querySelector('[data-new-home]')?.getAttribute('data-new-home')).toBe('mobile');
			await resizeShell(target, 1280);
			expect(target.querySelector('[data-new-home]')).not.toBeNull();
		} finally {
			width.mockRestore();
		}
	});

	// 旗鯖fork: PC の並びで一度描いてから作り直すと、Hatask のホームの欄が同じ読み取りを 2 回する。スマホでは最初の描画からスマホの並びにする
	test.each([
		{ name: 'a phone', viewport: 390, shell: 390, inWindow: false, first: 'true', settled: 'true' },
		{ name: 'a PC', viewport: 1280, shell: 1280, inWindow: false, first: 'false', settled: 'false' },
		{ name: 'a narrow column on a wide screen', viewport: 1280, shell: 400, inWindow: false, first: 'false', settled: 'true' },
		{ name: 'a deck window on a phone', viewport: 390, shell: 390, inWindow: true, first: 'false', settled: 'false' },
	])('the first render on $name already has the layout for the screen width', async ({ viewport, shell, inWindow, first, settled }) => {
		const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(shell);
		vi.stubGlobal('innerWidth', viewport);
		fixture.initialPath = '/hatagoes';
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => { if (inWindow) provide(DI.pageWindowClose, vi.fn()); return () => h(Hatagoes); } });
		try {
			app.mount(target);
			cleanup = () => { app.unmount(); target.remove(); };
			const root = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
			const pane = () => target.querySelector<HTMLElement>('[data-pane="hatask"]')!;
			const layout = () => [root.dataset.narrow, pane().getAttribute('wide'), pane().dataset.active];
			expect(layout()).toEqual([first, String(first === 'false'), 'true']);
			await settle();
			expect(layout()).toEqual([settled, String(settled === 'false'), 'true']);
			expect(pane().style.display).not.toBe('none');
		} finally {
			width.mockRestore();
			vi.unstubAllGlobals();
		}
	});

	// 段階①b：PC のホームは Hatask の小窓の「きょう」。スマホのホーム（HatagoesNewHome）は隠して読み込まない。
	test('shows the Hatask pane as the PC home and opens a Hatask screen from it in place', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const pane = () => target.querySelector<HTMLElement>('[data-pane="hatask"]')!;
		expect(pane().dataset.homePane).toBe('true');
		expect(pane().dataset.path).toBe('/hatask');
		expect(pane().dataset.active).toBe('true');
		expect(target.querySelector<HTMLElement>('[data-hatagoes-home-scroll]')!.style.display).toBe('none');
		expect(target.querySelector('[data-home-active]')?.getAttribute('data-home-active')).toBe('false');
		router().pushByPath(hatagoesUrl('/hatask?tab=cal'));
		await settle();
		expect(pane().dataset.path).toBe('/hatask?tab=cal');
		expect(pane().dataset.homePane).toBeUndefined();
		(target.querySelector('header nav[aria-label="アプリ"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(pane().dataset.path).toBe('/hatask');
		if (!$i) throw new Error('Missing mock account');
		$i.isAdmin = false;
		($i.policies as Record<string, unknown>).canAccessHataFeed = false;
		try {
			cleanup?.();
			const limited = await mount('/hatagoes');
			await resizeShell(limited, 1280);
			expect(Array.from(limited.querySelectorAll('header nav[aria-label="アプリ"] button'), item => item.getAttribute('aria-label'))).toEqual(['Hatask', 'Apps', 'Hatady']);
		} finally { ($i.policies as Record<string, unknown>).canAccessHataFeed = true; }
	});

	// Hatask 統合の段階①a：スマホは題名を出す。PC の左上の Hatask のロゴは 2026-11-26 の利用者の指摘で外した（どの幅でも出さない）。
	test.each([
		[hatagoesUrl('/hatask?tab=todo'), 'Hatask'],
		['/hatagoes?view=settings', 'Hatask'],
		['/hatagoes?view=apps', 'Apps'],
	])('the new header names %s on the phone and shows no left Hatask logo on the PC', async (path, label) => {
		const target = await mount(path);
		for (const width of [320, 390, 850, 851, 1280]) {
			await resizeShell(target, width);
			router().pushByPath(path);
			await settle();
			const header = target.querySelector('header')!;
			expect(header.querySelector('button[aria-label="Hatask のホーム"]')).toBeNull();
			if (width <= 850) expect(header.querySelector('h1')?.textContent).toBe(label);
			else expect(header.querySelector('h1')).toBeNull();
		}
	});

	test('shows only five saved Hatask screens and a temporary current screen', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=recipe'));
		const screens = target.querySelector('nav[aria-label="画面一覧"]')!;
		for (const label of ['きょう', 'カレンダー', 'ToDo', 'きもち', 'ごはん', 'レシピ']) {
			expect(screens.querySelector(`button[aria-label="${label}"]`)).not.toBeNull();
		}
		expect(screens.querySelector('button[aria-label="おはな"]')).toBeNull();
		expect(screens.querySelector('button[aria-label="レシピ"]')?.className).toContain('lookTemporary');
	});

	test('shows a current Hatask tool as a temporary tab', async () => {
		const target = await mount(hatagoesUrl('/hatask/emotion-analysis'));
		const screen = target.querySelector('nav[aria-label="画面一覧"] button[aria-label="HATAlyze"]');
		expect(screen?.getAttribute('aria-current')).toBe('page');
		expect(screen?.className).toContain('lookTemporary');
	});

	// 段階6.5：スマホの Hatask の画面タブはキャンバスどおり、選んだタブだけが伸びて名前を出す（横に送らず、1列に収める）。
	test('the phone Hatask tabs show the name only on the selected tab', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		await resizeShell(target, 390);
		const screens = target.querySelector<HTMLElement>('[data-shell-case] nav[aria-label="画面一覧"]')!;
		const named = () => [...screens.querySelectorAll('button')].filter(item => item.textContent?.trim()).map(item => item.getAttribute('aria-label'));
		expect(named()).toEqual(['ToDo']);
		screens.querySelector<HTMLButtonElement>('button[aria-label="ごはん"]')!.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask?tab=meal'));
		expect(named()).toEqual(['ごはん']);
	});

	test.each(['admin', 'moderator', 'user'])('keeps staff access and places Hatady moderation inside its capsule for %s', async role => {
		if (!$i) throw new Error('Missing mock account');
		$i.isAdmin = role === 'admin';
		$i.isModerator = role === 'moderator';
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		const hataskNav = target.querySelector('nav[aria-label="画面一覧"]')!;
		const hataskModeration = hataskNav.querySelector('button[aria-label="モデレーション"]');
		if (role === 'user') expect(hataskModeration).toBeNull();
		else expect(hataskModeration?.parentElement).toBe(hataskNav);
		expect(hataskNav.querySelector('button[aria-label="支援管理"]')).toBeNull();
		expect(target.querySelector('button[aria-label="スタッフ画面"]')).toBeNull();
		(target.querySelector('button[aria-label="Hatady"]') as HTMLButtonElement).click();
		await settle();
		// 2026-11-27 段階8g：スマホの Hatady の見出しにシェルの管理のボタンは無い（Hatady の画面の「…」）。PC の融合型のナビで確かめる
		expect(target.querySelector('header button[aria-label="管理"]')).toBeNull();
		await resizeShell(target, 1280);
		const nav = target.querySelector('header nav[aria-label="Hatady"]')!;
		const capsule = nav;
		const moderation = nav.querySelector<HTMLButtonElement>('button[aria-label="管理"]');
		expect(Array.from(nav.querySelectorAll('button[aria-current], button[aria-label="ホーム"], button[aria-label="コレクション"], button[aria-label="タイムライン"], button[aria-label="じぶん"], button[aria-label="管理"]'), item => item.getAttribute('aria-label'))).toEqual(['ホーム', 'コレクション', 'タイムライン', 'じぶん', ...(role === 'user' ? [] : ['管理'])]);
		if (role === 'user') {
			expect(moderation).toBeNull();
		} else {
			expect(moderation?.parentElement).toBe(capsule);
			moderation?.click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=moderation'));
			expect(nav.querySelector<HTMLButtonElement>('button[aria-label="管理"]')?.getAttribute('aria-current')).toBe('page');
			expect(nav.querySelector<HTMLButtonElement>('button[aria-label="管理"]')?.textContent).toContain('管理');
		}
		expect(nav.querySelector('button[aria-label="支援管理"]')).toBeNull();
	});

	// 段階6.5：田ボタンを外したので、Hatask のすべてのアプリへは Hatask ホームの「ALL」（openAllApps）から入る。
	test('includes the existing Hatask moderation tab in the Hatask app directory', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		(target.querySelector('[data-open-all-apps]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		const apps = target.querySelector('section[aria-label="Apps"] [role="group"][aria-label="Hatask App"]')!;
		expect(apps.querySelector('button[title="Hatask モデレーション"]')).not.toBeNull();
	});

	// 2026-11-27 段階8g：旧い2段の見出しの「全てのアプリ」は無くなった（スマホの Hatady もシェルと同じ新しいテーマ）

	// 段階6.5：Hatask のシェルとポップアップは、アプリが知らせる旧テーマの色ではなく新デザインのテーマの色を使う。
	test('does not carry the Hatask app colors into the new-design shell or its overlay', async () => {
		fixture.appearance = { theme: 'akatsuki', cssVars: { '--bg': 'oklab(0.1 0 0)', '--bg-image': 'linear-gradient(#111, #222)', '--surface': '#ffffffd1', '--fg': '#2b1f2c' } };
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		const root = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		for (const name of ['--bg', '--bg-image', '--surface', '--fg']) expect(root.style.getPropertyValue(name)).toBe('');
		expect(root.style.getPropertyValue('--hl-panel')).not.toBe('');
		// ALL は Apps タブへ移る。旧一覧のテーマ継承は直接の URL で確認する。
		router().pushByPath(hatagoesUrl('screens'));
		await settle();
		const overlay = window.document.body.querySelector('#hatagoes-screens-heading')?.closest<HTMLElement>('[data-look="true"]');
		expect(overlay).not.toBeNull();
		expect(overlay?.dataset.hataskTheme).toBeUndefined();
		expect(overlay?.style.getPropertyValue('--surface')).toBe('');
		expect(overlay?.style.getPropertyValue('--hl-panel')).toBe(root.style.getPropertyValue('--hl-panel'));
	});
	test('a kept-alive shell ignores moves made while it is hidden, and catches up once when it returns', async () => {
		const todo = hatagoesUrl('/hatask?tab=todo');
		const feed = hatagoesUrl('/hatafeed?tab=issues');
		const record = hatagoesUrl('/hatady?tab=records&hgKind=book&hgId=first');
		fixture.initialPath = todo;
		fixture.router = null;
		const shown = ref('a');
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => () => h(KeepAlive, null, { default: () => h(Hatagoes, { key: shown.value }) }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const first = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		const panes = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-pane]')].map(pane => [pane.dataset.pane, pane.dataset.path, pane.dataset.active]);
		const kept = first.querySelector<HTMLElement>('[data-pane="hatask"]')!;
		expect(panes(first)).toEqual([['hatask', '/hatask?tab=todo', 'true']]);
		// 書きかけの入力は、隠れて戻っても残る
		const draft = window.document.createElement('input');
		draft.value = '書きかけ';
		kept.append(draft);
		// 別の殻に移り、そこで画面を移動する
		router().pushByPath(feed);
		shown.value = 'b';
		await settle();
		const second = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		expect(second).not.toBe(first);
		const opened = fixture.results.length;
		router().pushByPath(record);
		await settle();
		expect(panes(second).map(([name, , active]) => [name, active])).toContainEqual(['hatady', 'true']);
		expect(fixture.results.length).toBe(opened + 1);
		expect(panes(first).map(([name]) => name)).not.toContain('hatady');
		// 戻ったら、今の行き先に 1 回で合う
		shown.value = 'a';
		await settle(); await settle();
		expect(target.querySelector('[data-hatagoes-root]')).toBe(first);
		expect(panes(first).filter(([, , active]) => active === 'true').map(([name]) => name)).toEqual(['hatady']);
		router().pushByPath(todo);
		await settle();
		expect(first.querySelector('[data-pane="hatask"]')).toBe(kept);
		expect(kept.dataset.active).toBe('true');
		expect(first.contains(draft)).toBe(true);
		expect(draft.value).toBe('書きかけ');
	});

	test('hides the screen picker on KeepAlive exit and restores it on return', async () => {
		fixture.initialPath = '/hatagoes?view=screens';
		const active = ref(true);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => () => h(KeepAlive, null, { default: () => active.value ? h(Hatagoes) : null }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(window.document.body.querySelector('[aria-labelledby="hatagoes-screens-heading"]')).not.toBeNull();
		active.value = false;
		await settle();
		expect(window.document.body.querySelector('[aria-labelledby="hatagoes-screens-heading"]')).toBeNull();
		active.value = true;
		await settle();
		expect(window.document.body.querySelector('[aria-labelledby="hatagoes-screens-heading"]')).not.toBeNull();
	});

	test('resets Home scroll on KeepAlive return but preserves it across tabs in one session', async () => {
		fixture.initialPath = '/hatagoes';
		const active = ref(true);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => () => h(KeepAlive, null, { default: () => active.value ? h(Hatagoes) : null }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		const homeScroll = target.querySelector<HTMLElement>('[data-hatagoes-home-scroll]')!;
		homeScroll.scrollTop = 180;
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Apps"]') as HTMLButtonElement).click();
		await settle();
		expect(homeScroll.scrollTop).toBe(180);
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Today"]') as HTMLButtonElement).click();
		await settle();
		expect(homeScroll.scrollTop).toBe(180);
		active.value = false;
		await settle();
		active.value = true;
		await settle();
		expect(target.querySelector('[data-hatagoes-home-scroll]')).toBe(homeScroll);
		expect(homeScroll.scrollTop).toBe(0);
	});

	test('app switching preserves its session popup until shell exit', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		expect(fixture.closePopup).not.toBeNull();
		(target.querySelector('button[aria-label="Hatady"]') as HTMLButtonElement).click();
		await settle();
		expect(fixture.popupClosed).not.toHaveBeenCalled();
		(target.querySelector('header button[aria-label="Hatadyを閉じる"]') as HTMLButtonElement).click();
		await settle();
		expect(fixture.popupClosed).not.toHaveBeenCalled();
		button(target.querySelector('[data-shell-case] [role="alertdialog"]')!, '閉じる').click();
		await settle();
		expect(fixture.popupClosed).toHaveBeenCalledOnce();
	});

	// 2026-11-27 段階8g：スマホの Hatady も、見出しの下の入れ物で閉じる確認をする（Hatask と同じ）
	test('mobile exit confirmation can be cancelled and returns focus', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const trigger = target.querySelector<HTMLButtonElement>('header button[aria-label="Hatadyを閉じる"]')!;
		await closeFromCase(target, 'キャンセル');
		expect(target.querySelector('[data-shell-case] [role="alertdialog"]')).toBeNull();
		expect(window.document.activeElement).toBe(trigger);
		expect(fixture.popupClosed).not.toHaveBeenCalled();
	});

	test('KeepAlive deactivation closes the session popup and deactivates home', async () => {
		const active = ref(true);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		fixture.initialPath = hatagoesUrl('/hatask?tab=todo');
		const app = createApp({ setup: () => () => h(KeepAlive, null, { default: () => active.value ? h(Hatagoes) : null }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await settle();
		expect(fixture.closePopup).not.toBeNull();
		active.value = false;
		await settle();
		expect(fixture.popupClosed).toHaveBeenCalledOnce();
		active.value = true;
		await settle();
		expect(target.querySelector('[data-home-active]')?.getAttribute('data-home-active')).toBe('false');
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Apps"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('apps'));
		expect(target.querySelector('[data-home-active]')?.getAttribute('data-home-active')).toBe('false');
	});

	test('opens meal capture from another mobile tab without leaving it', async () => {
		const original = hatagoesUrl('/hatask?tab=mood');
		const target = await mount(original);
		await resizeShell(target, 390);
		const dialog = await showCreate(target);
		button(dialog, 'ごはんを記録').click();
		await settle();
		expect(fixture.created.at(-1)).toMatchObject({ app: 'hatask', kind: 'meal' });
		expect(router().getCurrentFullPath()).toBe(original);
	});
	test('opens mood and meal pages from the desktop common button without quick capture', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
		await resizeShell(target, 1280);
		for (const [label, kind] of [['予定', 'event'], ['ToDo', 'todo']]) {
			const dialog = await showCreate(target);
			button(dialog, label).click();
			await settle();
			expect(fixture.created.at(-1)).toMatchObject({ app: 'hatask', kind });
		}
		expect(fixture.created.map(item => item.kind)).toEqual(['event', 'todo']);
		for (const [label, tab] of [['きもちを開く', 'mood'], ['ごはんを開く', 'meal']]) {
			const dialog = await showCreate(target);
			button(dialog, label).click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl(`/hatask?tab=${tab}`));
			expect(fixture.created.map(item => item.kind)).toEqual(['event', 'todo']);
		}
		for (const [label, tab] of [['水やり', 'garden'], ['レシピ', 'recipe']]) {
			const dialog = await showCreate(target);
			expect([...dialog.querySelectorAll('button')].filter(item => item.textContent?.trim() === '料理')).toHaveLength(0);
			button(dialog, label).click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl(`/hatask?tab=${tab}`));
		}
	});
	test('shows a legacy cooking recent as one recipe entry', async () => {
		window.localStorage.setItem('hatagoes:create:owner', JSON.stringify([
			{ app: 'hatask', kind: 'cooking', label: '料理' },
			{ app: 'hatask', kind: 'recipe', label: 'レシピ' },
		]));
		// 最近使った作成はアプリの外の作成メニューに出る。ホームの＋は投稿シートなので、設定の画面の下の＋から開く。
		const target = await mount('/hatagoes?view=settings');
		const dialog = await showCreate(target);
		const recent = [...dialog.querySelectorAll('button')].filter(item => item.textContent?.trim() === 'Hatask · レシピ');
		expect(recent).toHaveLength(1);
		expect([...dialog.querySelectorAll('button')].some(item => item.textContent?.trim() === 'Hatask · 料理')).toBe(false);
	});

	test('opens the ToDo form chosen from the common sheet and cancels it on close', async () => {
		// ToDo の画面の＋は ToDo の作成欄を直接開く（2026-11-21）ので、作成メニューのある きもち の画面から選ぶ
		const original = hatagoesUrl('/hatask?tab=mood');
		const target = await mount(original);
		const dialog = await showCreate(target);
		expect(fixture.created).toEqual([]);
		button(dialog, 'ToDo').click();
		await settle();
		const captured = fixture.created[0];
		expect(captured.kind).toBe('todo');
		expect(captured.surface?.isConnected).toBe(true);
		expect(captured.surface?.dataset.embedded).toBe('true');
		expect(dialog.contains(captured.surface!)).toBe(true);
		expect(router().getCurrentFullPath()).toBe(original);
		expect(dialog.querySelector('[aria-label="閉じる"]')).toBeNull();
		const closeCreateButton = target.querySelector<HTMLButtonElement>('[aria-label="作成を閉じる"]')!;
		closeCreateButton.focus();
		closeCreateButton.click();
		await settle();
		expect(captured.signal.aborted).toBe(true);
		expect(window.document.activeElement?.getAttribute('aria-label')).toBe('作成');
	});

	// 段階6.5：× は HataGoes のホームと、2段の見出しのままの Hatady・HataFeed にある（Hatask は「もどる」）。
	test('late bridge registration after exit cannot create or change the exit URL', async () => {
		fixture.delayedApps.add('hatady');
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		// 2026-11-27 段階8g：スマホの Hatady の下のナビの＋は「活動を記録」をすぐ開く
		(target.querySelector('button[aria-label="活動を記録"]') as HTMLButtonElement).click();
		await settle();
		expect(fixture.registrations.has('hatady')).toBe(true);
		await closeFromCase(target);
		expect(router().getCurrentFullPath()).toBe('/');
		fixture.registrations.get('hatady')?.();
		await settle();
		expect(fixture.created.filter(item => item.app === 'hatady')).toEqual([]);
		expect(router().getCurrentFullPath()).toBe('/');
	});

	test('aborts the AbortSignal passed to an in-flight bridge on exit', async () => {
		fixture.pendingCreate = new Promise<void>(() => {});
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		// 2026-11-27 段階8g：スマホの Hatady の下のナビの＋は「活動を記録」をすぐ開く
		(target.querySelector('button[aria-label="活動を記録"]') as HTMLButtonElement).click();
		await settle();
		expect(fixture.created).toHaveLength(1);
		expect(fixture.created[0]).toMatchObject({ app: 'hatady', kind: 'activity' });
		const signal = fixture.created[0].signal;
		expect(signal.aborted).toBe(false);
		await closeFromCase(target);
		expect(signal.aborted).toBe(true);
	});

	test('creating in another app keeps the visible app and path', async () => {
		// スマホの新しいデザインのカレンダー（2026-11-20）と ToDo（2026-11-21）では＋がそれぞれの作成欄を直接開くので、作成メニューのある きもち の画面で確かめる
		const original = hatagoesUrl('/hatask?tab=mood');
		const target = await mount(original);
		const dialog = await showCreate(target);
		button(dialog, 'Hatady').click();
		await settle();
		button(dialog, '記録').click();
		await settle();
		expect(fixture.created.at(-1)).toMatchObject({ app: 'hatady', kind: 'activity' });
		expect(router().getCurrentFullPath()).toBe(original);
		expect(target.querySelector('[data-pane="hatask"]')?.getAttribute('data-active')).toBe('true');
		expect(target.querySelector('[data-pane="hatady"]')?.getAttribute('data-active')).toBe('false');
	});
});
