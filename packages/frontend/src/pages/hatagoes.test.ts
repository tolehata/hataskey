/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, inject, KeepAlive, nextTick, ref } from 'vue';
import Hatagoes from './hatagoes.vue';
import type { PropType } from 'vue';
import { HATA_GOES_SESSION } from '@/utility/hatagoes-context.js';
import { getNotificationPageContext } from '@/utility/hataskey-notification-toast.js';
import { hatadyDialogSurfaces, hatadyNotice } from '@/utility/hatady-ui.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import type { Nirax } from '@/lib/nirax.js';
import { hatagoesUrl } from '@/utility/hatagoes-navigation.js';
import { definePage, provideMetadataReceiver } from '@/page.js';
import { $i } from '@/i.js';
import { store } from '@/store.js';
import { prefer } from '@/preferences.js';
import type { HatagoesHomeTheme } from '@/utility/hatagoes-preferences.js';

const appPins = ref<string[]>([]);
const homeTheme = ref<HatagoesHomeTheme>({ theme: 'akatsuki', darkMode: false, autoTheme: true });
const fixture = vi.hoisted(() => ({
	initialPath: '/hatagoes',
	router: null as unknown,
	delayedApps: new Set<string>(),
	registrations: new Map<string, () => void>(),
	created: [] as { app: string; kind: string; signal: AbortSignal; surface?: HTMLElement }[],
	settingsCalls: [] as string[],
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

vi.mock('@/os.js', () => ({ popup: vi.fn(() => ({ dispose: vi.fn() })), popupMenu: vi.fn(), post: fixture.post, confirm: fixture.confirm }));
vi.mock('@/utility/hatagoes-home-usage.js', () => ({ recordHatagoesHomeUsage: fixture.homeUsage }));
vi.mock('@/components/hataskey3/hk3-composer-menu.js', () => ({ captureHk3ComposerMenu: vi.fn(() => null) }));
vi.mock('@/components/MkHataskeyNotificationToasts.vue', () => ({ default: { render: () => null } }));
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
		pins: ref([]), hataskPins: ref(['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal']), hataskPinsDesktop: ref(['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal']), appPins, cards: ref([]), theme: homeTheme,
		ready: ref(true), saving: ref(false), error: ref(false), load: vi.fn().mockResolvedValue(undefined), save: vi.fn().mockResolvedValue(undefined),
	}) };
});
vi.mock('@/components/hatagoes/HatagoesPane.vue', async () => {
	const { defineComponent, h, onMounted, onUnmounted, Teleport } = await import('vue');
	return { default: defineComponent({
		props: { app: { type: String, required: true }, path: { type: String, required: true }, active: Boolean, hatadyHeaderDate: Object as PropType<HTMLElement>, hatadyHeaderActions: Object as PropType<HTMLElement>, hatadyHeaderOverview: { type: Object as PropType<HTMLElement | null>, default: null }, newLook: { type: String as PropType<string | null>, default: null } },
		emits: ['register', 'unregister', 'appearance', 'mode', 'openAllApps'],
		setup(props, { emit }) {
			const session = inject(HATA_GOES_SESSION, null);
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
				return h('div', { 'data-pane': props.app, 'data-path': props.path, 'data-active': props.active, 'data-new-look': props.newLook ?? undefined }, props.active && props.app === 'hatask' ? [
				// Hatask のホームの「ALL」（すべてのアプリ）。段階6.5で田ボタンを外したので、一覧へはここから入る。
				h('button', { 'data-open-all-apps': '', onClick: () => emit('openAllApps') }),
			] : props.active && props.app === 'hatady' ? [
					props.hatadyHeaderDate && h(Teleport, { to: props.hatadyHeaderDate }, h('time', { 'data-pane-date': '' })),
					props.hatadyHeaderActions && h(Teleport, { to: props.hatadyHeaderActions }, h('span', { 'data-pane-record': '' })),
					overview && h(Teleport, { to: overview }, h('span', { 'data-pane-overview': '' })),
				] : []);
			};
		},
	}) };
});
vi.mock('@/components/hatagoes/HatagoesSearch.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { active: Boolean }, emits: ['close', 'open'], setup(props, { emit }) {
		return () => h('section', { 'data-search-active': String(props.active) }, [
			h('button', { 'aria-label': '検索を閉じる', onClick: () => emit('close') }),
			h('button', { 'aria-label': '検索結果を開く', onClick: () => emit('open', { url: '/hatask?tab=todo', kind: 'todo' }) }),
		]);
	} }) };
});
vi.mock('@/components/hatagoes/HataNotifications.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { theme: String, layout: String, active: Boolean }, emits: ['count', 'navigate'], setup(props, { emit }) {
		return () => h('section', { 'data-notifications': props.layout, 'data-theme': props.theme, 'data-active': String(props.active) }, [
			h('button', { 'data-notice-count': '', onClick: () => emit('count', 7) }),
			h('button', { 'data-notice-open': '', onClick: () => emit('navigate', '/hatask?tab=garden') }),
		]);
	} }) };
});
vi.mock('@/components/hatagoes/HatagoesChristmasEffects.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { active: Boolean, animation: Boolean }, setup(props) {
		return () => h('div', { 'data-christmas-effects': '', 'data-active': props.active, 'data-animation': props.animation });
	} }) };
});
vi.mock('@/components/hatagoes/HatagoesSettings.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/hatask/HatagoesSupportButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['open'], setup(_props, { emit }) { return () => h('button', { 'aria-label': '支援情報', onClick: () => emit('open') }); } }) };
});
vi.mock('@/components/hatagoes/HatagoesDialog.vue', async () => {
	const { defineComponent, h, watch } = await import('vue');
	return { default: defineComponent({ props: { open: Boolean }, emits: ['closed'], setup(props, { slots, emit }) {
		watch(() => props.open, open => { if (!open) emit('closed'); });
		const content = slots.default ?? (() => []);
		return () => props.open ? h('div', content()) : null;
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

async function mount(path: string) {
	fixture.initialPath = path;
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp(Hatagoes);
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	return target;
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
	homeTheme.value = { theme: 'akatsuki', darkMode: false, autoTheme: true };
	if (!$i) throw new Error('Missing mock account');
	$i.isAdmin = true;
	$i.isModerator = false;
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
	homeScrollSpy = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (this: HTMLElement) { if (this.hasAttribute('data-hatagoes-home-scroll')) fixture.homeScrolls++; });
	fixture.refreshCount = 0;
	fixture.pendingRefresh = null;
	fixture.pendingCreate = null;
	fixture.closePopup = null;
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
	test.each([[390, '/hatask'], [390, '/hatask?tab=todo'], [1280, '/hatask?tab=cal']])('at %i px, the ＋ in %s opens the create menu without opening a form', async (width, path) => {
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
			expect(Array.from(tabs.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['HataGoesホーム', 'Hatask', 'Hatady', 'HataFeed']);
			expect(Array.from(tabs.querySelectorAll('button'), item => item.textContent?.trim())).toEqual(['Today', '', '', '']);
			expect(tabs.querySelector('button[aria-current="page"]')?.textContent).toBe('Today');
		} finally { delete account.name; vi.useRealTimers(); }
	});

	test('a shell opened in a legacy app skips Welcome', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		expect(target.querySelector('[role="status"]')).toBeNull();
	});

	test('the PC home header posts a note from the timeline composer, and other views use the post form', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		button(target.querySelector('header')!, '投稿する').click();
		expect(fixture.openCompose).toHaveBeenCalledOnce();
		expect(fixture.post).not.toHaveBeenCalled();
		router().pushByPath(hatagoesUrl('notifications'));
		await settle();
		button(target.querySelector('header')!, '投稿する').click();
		expect(fixture.post).toHaveBeenCalledOnce();
	});

	// 利用者の裁定（2026-11-17）：PC の見出しにも作成の＋。ホームでは最近使った作成つきのメニュー、Hatask では今いる画面に合わせた作成。
	test('the PC header ＋ opens the create menu on Home and inside Hatask', async () => {
		window.localStorage.setItem('hatagoes:create:owner', JSON.stringify([{ app: 'hatask', kind: 'recipe', label: 'レシピ' }]));
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const plus = () => target.querySelector<HTMLButtonElement>('header button[aria-label="作成"]')!;
		expect(plus().dataset.mode).toBe('home');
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
		expect(plus().dataset.mode).toBe('hatask');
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
			(target.querySelector('header button[aria-label="HataGoesを閉じる"]') as HTMLButtonElement).click();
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
		(target.querySelector('header button[aria-label="HataGoesを閉じる"]') as HTMLButtonElement).click();
		expect(router().getCurrentFullPath()).toBe('/');
	});

	test('the phone close asks in the case below the header, cancels with Escape or キャンセル and returns focus', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 390);
		const close = target.querySelector<HTMLButtonElement>('header button[aria-label="HataGoesを閉じる"]')!;
		const confirm = () => target.querySelector<HTMLElement>('[data-shell-case] [role="alertdialog"]');
		close.click();
		await settle();
		expect(close.getAttribute('aria-expanded')).toBe('true');
		expect(confirm()?.textContent).toContain('HataGoesを閉じる？');
		expect(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')).toBeNull();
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
		expect(header.querySelector('h1')?.textContent).toBe('HataGoes');
		expect(Array.from(header.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['HataGoesを閉じる', 'さがす', '通知', 'HataGoesの設定']);
		(header.querySelector('button[aria-label="通知"]') as HTMLButtonElement).click();
		await settle();
		expect(Array.from(header.querySelectorAll('button'), item => item.getAttribute('aria-label'))).toEqual(['もどる', '通知の設定']);
		const push = vi.spyOn(router(), 'pushByPath').mockImplementation(() => {});
		(header.querySelector('button[aria-label="通知の設定"]') as HTMLButtonElement).click();
		expect(push).toHaveBeenCalledWith('/settings/notifications');
		push.mockRestore();
	});

	test('the phone bottom nav keeps every name and puts ＋ in the middle', async () => {
		const target = await mount(hatagoesUrl('/hatask'));
		await resizeShell(target, 390);
		const nav = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		expect(Array.from(nav.querySelectorAll('button'), item => item.textContent?.trim())).toEqual(['Today', 'Hatask', '', 'Hatady', 'HataFeed']);
		expect(nav.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Hatask');
	});

	// 利用者の指摘（2026-11-17）：支援情報のボタンを押しても、その左に同じ「支援情報」の一時タブを足さない。ボタンを選択中にする。
	test('opening the support page selects its button instead of adding a duplicate temporary tab', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=support'));
		for (const width of [390, 1280]) {
			await resizeShell(target, width);
			const screens = target.querySelector<HTMLElement>('nav[aria-label="画面一覧"]')!;
			expect(screens.querySelectorAll('button[aria-label="支援情報"]')).toHaveLength(1);
		}
	});

	// 利用者の指摘（2026-11-17）：ほかの行き先の入れ物は画面タブの左に置き、アイコンだけにする。
	test('puts the side case of other destinations on the left of the Hatask tabs with icons only', async () => {
		const target = await mount(hatagoesUrl('/hatask'));
		await resizeShell(target, 1280);
		const side = target.querySelector<HTMLElement>('header [data-open]')!;
		const tabs = target.querySelector<HTMLElement>('header nav[aria-label="画面一覧"]')!;
		expect(side.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(Array.from(side.querySelectorAll('button'), item => item.textContent?.trim())).toEqual(['', '', '']);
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

	test('people from the previous version see NEW LOOK, pick a theme and start', async () => {
		fixture.lookChoice = null;
		await mount('/hatagoes');
		await settle();
		expect(welcome()?.textContent).toContain('NEW LOOK');
		expect(welcome()?.textContent).toContain('デザインが、新しくなりました。');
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
		expect(welcome()?.textContent).not.toContain('NEW LOOK');
	});

	test('a failed save says so and keeps the choice open', async () => {
		fixture.lookChoice = null;
		fixture.failLookSave = true;
		await mount('/hatagoes');
		await settle();
		button(welcome()!, 'Start').click();
		await settle();
		expect(welcome()?.querySelector('[role="alert"]')?.textContent).toBe('保存できませんでした。もう一度お試しください。');
	});

	test('when it cannot tell, it uses the previous-version wording', async () => {
		fixture.lookChoice = null;
		fixture.lookMigrating.mockRejectedValue(new Error('offline'));
		await mount('/hatagoes');
		await settle();
		expect(welcome()?.textContent).toContain('NEW LOOK');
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
		const capsule = () => target.querySelector<HTMLElement>('[aria-label="画面一覧"] > [class*=screenCapsuleSlot]')!;
		expect(capsule().style.display).toBe('none');
		fixture.results[0].closed(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=records'));
		expect(capsule().style.display).not.toBe('none');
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
		(window.document.body.querySelector('[aria-label="検索を閉じる"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(path);
		expect(window.document.body.querySelector('[data-search-active="true"]')).toBeNull();
		expect(window.document.activeElement).toBe(trigger);
	});

	test('renders a direct search URL over Home and closes to Home', async () => {
		const target = await mount('/hatagoes?view=search');
		expect(target.querySelector('[data-home-active="true"]')).not.toBeNull();
		expect(window.document.body.querySelector('[data-search-active="true"]')).not.toBeNull();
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

test.each(['/hatask/intro', '/hata-docs', '/hatask/intro?from=guide#home', '/hata-docs?from=guide#home'])('hides the outer back button only while HataIntro is active at %s', async path => {
	const target = await mount(hatagoesUrl('/hatask'));
	const backButton = () => target.querySelector<HTMLButtonElement>('header button[aria-label="もどる"]');
	expect(backButton()).not.toBeNull();
	router().pushByPath(hatagoesUrl(path));
	await settle();
	expect(backButton()).toBeNull();
	expect(target.querySelector('[data-active="true"][data-path]')?.getAttribute('data-path')).toBe(path);
	router().pushByPath('/hatagoes?view=settings');
	await settle();
	expect(backButton()).not.toBeNull();
	backButton()?.click();
	await settle();
	expect(router().getCurrentFullPath()).toBe(hatagoesUrl(path));
	expect(backButton()).toBeNull();
});

describe('HataGoes common create', () => {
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
		(target.querySelector('button[aria-label="HataGoesホーム"]') as HTMLButtonElement).click();
		await settle();
		(target.querySelector('[data-action="launcher-all"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('screens'));
		expect(window.document.body.querySelector('#hatagoes-screens-heading')?.textContent).toBe('全てのアプリ');
	});

	test('shows Home header actions and returns to top without the retired feed header', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const header = target.querySelector('header')!;
		for (const label of ['HataGoesを閉じる', 'さがす', '通知', 'HataGoesの設定']) {
			expect(header.querySelector(`button[aria-label="${label}"]`)).not.toBeNull();
		}
		// 段階6.5：再読み込みはキャンバスの見出しに無い。「投稿する」と、利用者の裁定（2026-11-17）で作成の＋を置く。
		expect(header.querySelector('button[aria-label="再読み込み"]')).toBeNull();
		expect(header.querySelector('button[aria-label="作成"]')).not.toBeNull();
		expect(button(header, '投稿する')).not.toBeNull();
		expect(header.querySelector('small')).toBeNull();
		expect(header.querySelector('button[aria-label="先頭へ戻る"]')).toBeNull();
		const homeScrolls = fixture.homeScrolls;
		(header.querySelector('button[class*=lookBrand]') as HTMLButtonElement).click();
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(fixture.homeScrolls).toBe(homeScrolls + 1);
	});

	test('app tabs always open their Home while explicit screen routes remain available', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		const tab = (label: string) => target.querySelector<HTMLButtonElement>(`nav[aria-label="モバイルアプリ"] button[aria-label="${label}"]`)!;
		expect(tab('HataGoesホーム').getAttribute('aria-label')).toBe('HataGoesホーム');
		// 段階6.5：下のナビはキャンバスどおり、いつも名前を出す。
		expect(tab('HataGoesホーム').textContent).toContain('Today');
		tab('Hatady').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		router().pushByPath(hatagoesUrl('/hatady?tab=collection')); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=collection'));
		tab('Hatask').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask'));
		tab('Hatady').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		tab('HataFeed').click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatafeed'));
		tab('HataGoesホーム').click(); await settle();
		expect(tab('HataGoesホーム').textContent).toContain('Today');
	});

	// 旗鯖fork: 段階6.5。HataGoes の画面と Hatask のシェルは新デザインのテーマの色（旧テーマの data-hatask-theme は付けない）。
	// Hatady・HataFeed はモックができるまで今までの色と2段の見出し。
	test('uses the new-design theme for the Home and Hatask shell and keeps Hatady on its own palette', async () => {
		fixture.appearance = { theme: 'akatsuki', cssVars: { '--surface': '#ffffffd1' } };
		const target = await mount('/hatagoes');
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		const nav = () => target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		for (const width of [390, 1280]) {
			await resizeShell(target, width);
			expect(shell.dataset.look).toBe('true');
			expect(shell.dataset.hataskTheme).toBeUndefined();
			expect(shell.style.getPropertyValue('--hl-bg')).not.toBe('');
			(nav().querySelector('[aria-label="Hatask"]') as HTMLButtonElement).click();
			await settle();
			expect(shell.dataset.look).toBe('true');
			expect(shell.dataset.hataskTheme).toBeUndefined();
			expect(shell.style.getPropertyValue('--surface')).toBe('');
			(nav().querySelector('[aria-label="Hatady"]') as HTMLButtonElement).click();
			await settle();
			expect(shell.dataset.look).toBeUndefined();
			expect(shell.classList.contains('hatady-scope')).toBe(true);
			expect(target.querySelector('header button[aria-label="終了"]')).not.toBeNull();
			(nav().querySelector('[aria-label="HataGoesホーム"]') as HTMLButtonElement).click();
			await settle();
		}
	});

	test('the old Christmas home theme no longer decorates the new-design shell', async () => {
		homeTheme.value = { theme: 'christmas', darkMode: true, autoTheme: false };
		const target = await mount('/hatagoes');
		const shell = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		for (const width of [390, 1280]) {
			await resizeShell(target, width);
			expect(shell.dataset.christmas).toBe('false');
			expect(target.querySelector('[data-christmas-effects]')).toBeNull();
			expect(target.querySelector('[data-christmas-snow-cap]')).toBeNull();
		}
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
		for (const app of ['Today', 'Hatask', 'Hatady', 'HataFeed']) expect(mobileNav.textContent).toContain(app);
		expect(mobileNav.textContent).not.toContain('HataIgo');
		expect(mobileNav.querySelector('button[aria-label="作成を閉じる"]')).not.toBeNull();
		expect(mobileNav.parentElement?.querySelector(':scope > button[aria-label="作成を閉じる"]')).toBeNull();
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="HataGoesホーム"]') as HTMLButtonElement).click();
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
		expect(labels()).toEqual(['HataGoesホーム', 'Hatask', '作成', 'Hatady', 'HataFeed']);
		const plus = nav.querySelector<HTMLButtonElement>('button[aria-label="作成"]')!;
		button(target.querySelector<HTMLElement>('[data-shell-case]')!, 'Timeline').click(); await settle();
		expect(nav.querySelector('button[aria-label="投稿する"]')).toBe(plus);
		(nav.querySelector('button[aria-label="Hatask"]') as HTMLButtonElement).click(); await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask'));
		expect(nav.querySelector('button[aria-label="作成"]')).toBe(plus);
		expect(labels()).toEqual(['HataGoesホーム', 'Hatask', '作成', 'Hatady', 'HataFeed']);
		(nav.querySelector('button[aria-label="HataGoesホーム"]') as HTMLButtonElement).click(); await settle();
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
		(nav.querySelector('button[aria-label="Hatask"]') as HTMLButtonElement).click(); await settle();
		expect(fixture.confirm).toHaveBeenCalledOnce();
		expect(fixture.confirm.mock.calls[0][0].text).toBe('入力中の内容は破棄されます。移動しますか？');
		expect(router().getCurrentFullPath()).toBe('/hatagoes');
		expect(fixture.closeCompose).not.toHaveBeenCalled();
		fixture.confirm.mockResolvedValueOnce({ canceled: false });
		(nav.querySelector('button[aria-label="Hatask"]') as HTMLButtonElement).click(); await settle();
		expect(fixture.closeCompose).toHaveBeenCalledWith(true);
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask'));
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
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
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
	test('offers an explicit app or common settings choice and lets cancel preserve the page', async () => {
		const original = hatagoesUrl('/hatafeed?tab=home');
		const target = await mount(original);
		(target.querySelector('button[aria-label="設定"]') as HTMLButtonElement).click();
		await settle();
		const choice = window.document.body.querySelector('[aria-label="設定の選択"]')!;
		expect(choice.textContent).toContain('HataFeed設定に移動しますか？');
		expect(choice.className).toContain('hatady-scope');
		for (const label of ['HataFeed の設定', '共通設定', 'キャンセル']) {
			expect(button(choice, label).querySelector('i[aria-hidden="true"]')).not.toBeNull();
		}
		button(choice, 'キャンセル').click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(original);
		expect(fixture.settingsCalls).toEqual([]);
		(target.querySelector('button[aria-label="設定"]') as HTMLButtonElement).click();
		await settle();
		button(window.document.body.querySelector('[aria-label="設定の選択"]')!, 'HataFeed の設定').click();
		await settle();
		expect(fixture.settingsCalls).toEqual(['hatafeed']);
		(target.querySelector('button[aria-label="設定"]') as HTMLButtonElement).click();
		await settle();
		button(window.document.body.querySelector('[aria-label="設定の選択"]')!, '共通設定').click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('settings'));
	});

	// 段階6.5：Hatask の中の歯車はキャンバスどおり「Hataskの設定」。選択のポップアップを挟まずに開く。
	test('opens the Hatask settings directly from the gear inside Hatask', async () => {
		const target = await mount(hatagoesUrl('/hatask'));
		for (const width of [390, 1280]) {
			await resizeShell(target, width);
			fixture.settingsCalls.length = 0;
			(target.querySelector('header button[aria-label="Hataskの設定"]') as HTMLButtonElement).click();
			await settle();
			expect(window.document.body.querySelector('[aria-label="設定の選択"]')).toBeNull();
			expect(fixture.settingsCalls).toEqual(['hatask']);
		}
	});

	// 再読み込みのボタンはキャンバスの見出しに無いので、今は2段のままの Hatady・HataFeed にだけ残る。
	test('holds a single refresh until the app bridge finishes and keeps the existing notice queue', async () => {
		let finish!: () => void;
		fixture.pendingRefresh = new Promise<void>(resolve => { finish = resolve; });
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const context = getNotificationPageContext();
		expect(context).toBeDefined();
		context?.enqueueStatus('保存しました');
		const refresh = target.querySelector<HTMLButtonElement>('button[aria-label="再読み込み"]')!;
		refresh.click(); refresh.click();
		await settle();
		expect(fixture.refreshCount).toBe(1);
		expect(refresh.disabled).toBe(true);
		(target.querySelector('button[aria-label="HataFeed"]') as HTMLButtonElement).click();
		await settle();
		expect(getNotificationPageContext()).toBe(context);
		expect(context?.items.value[0]?.source).toBe('status');
		finish();
		await settle();
		expect(refresh.disabled).toBe(false);
	});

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
	// 2段のままの Hatady は今までどおり画面タブの入れ物。
	test('moves the mobile notification host between the new case, its fallback and the legacy capsule', async () => {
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
		expect(target.querySelector('nav[aria-label="画面一覧"]')?.contains(central)).toBe(true);
	});
	test('pauses a mobile notice only while a mouse is over its actual notification surface', async () => {
		const target = await mount(hatagoesUrl('/hatafeed?tab=home'));
		const context = getNotificationPageContext()!;
		context.enqueueStatus('更新しました');
		await settle();
		const actualSurface = context.surface.value?.outline.value;
		const bottomApps = target.querySelector('nav[aria-label="モバイルアプリ"]')!;
		const outerNav = target.querySelector('nav[aria-label="画面一覧"]')!;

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
		(target.querySelector('button[aria-label="HataGoesホーム"]') as HTMLButtonElement).click();
		await settle();
		expect(titles.at(-1)).toBe('HataGoes');
		(target.querySelector('button[aria-label="Hatady"]') as HTMLButtonElement).click();
		await settle();
		expect(titles.at(-1)).toBe('Hatady');
		expect(titles).not.toContain('Embedded hatask');
		expect(titles).not.toContain('Embedded hatady');
	});
	test('uses the owning app screens and puts Back beside the desktop capsule', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=collection&hgScope=mine'));
		await resizeShell(target, 1000);
		const screens = target.querySelector('nav[aria-label="画面一覧"]')!;
		expect(screens.querySelector('button[aria-label="コレクション"]')?.getAttribute('aria-current')).toBe('page');
		expect(screens.querySelector('button[aria-label="記録"]')).not.toBeNull();
		expect(screens.querySelector('button[aria-label="ToDo"]')).toBeNull();
		expect(screens.firstElementChild).toBe(screens.querySelector('[class*=hatadyDate]'));
		expect(screens.firstElementChild?.nextElementSibling?.getAttribute('aria-label')).toBe('戻る');
		expect(screens.querySelector('button[aria-label="全てのアプリ"]')).toBeNull();
		expect(target.querySelector('[class*="breadcrumb"]')).toBeNull();
		expect(target.querySelector('nav[aria-label="共通ピン"]')).toBeNull();
		expect(target.querySelector('select[aria-label="画面"]')).toBeNull();
		expect(target.querySelector('header button[class*=brand]')?.textContent).toBe('Hatady');
		expect(screens.querySelector('button[aria-current="page"]')?.textContent).toBe('コレクション');
		(target.querySelector('header button[class*=brand]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		expect(target.querySelector('header button[class*=brand]')?.textContent).toBe('Hatady');
	});

	test('places the Hatady action target beside its capsule and hides it for other apps', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=records'));
		Object.defineProperty(target.querySelector('[data-hatagoes-root]'), 'clientWidth', { configurable: true, value: 1000 });
		window.dispatchEvent(new Event('resize'));
		await settle();
		const nav = target.querySelector<HTMLElement>('nav[aria-label="画面一覧"]');
		expect(nav?.dataset.hatady).toBe('true');
		const actions = nav?.querySelector<HTMLElement>('[class*=hatadyActions]');
		const date = nav?.querySelector<HTMLElement>('[class*=hatadyDate]');
		expect(nav?.querySelector('[class*=hatadyHeading]')).toBeNull();
		expect(nav?.querySelector('button[aria-label="記録"]')).not.toBeNull();
		expect(nav?.querySelector('button[aria-label="コレクション"]')).not.toBeNull();
		expect(actions?.parentElement).toBe(nav);
		expect(date?.parentElement).toBe(nav);
		expect(actions?.querySelector('[data-pane-record]')).toBeTruthy();
		expect(date?.querySelector('[data-pane-date]')).toBeTruthy();
		target.querySelector<HTMLButtonElement>('button[aria-label="Hatask"]')?.click();
		await settle();
		// 段階6.5：Hatask は新しい見出しなので、Hatady の2段の見出し（日付・記録の置き場）ごと外れる。
		expect(nav?.isConnected).toBe(false);
		expect(target.querySelector('[class*=hatadyActions]')).toBeNull();
		expect(target.querySelector('[class*=hatadyDate]')).toBeNull();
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

	test('mobile Hatady puts Back to the left of its tabs and overview and record to their right', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const header = target.querySelector('header');
		const nav = target.querySelector('nav[aria-label="画面一覧"]');
		if (!header || !nav) throw new Error('Missing HataGoes header or navigation');
		for (const width of [320, 360, 390, 600, 850]) {
			await resizeShell(target, width);
			const topRow = header.querySelectorAll(':scope > div > button:not([aria-label="作成"]), [data-pane-date]');
			expect(Array.from(topRow, el => el.hasAttribute('data-pane-date') ? '日付' : el.getAttribute('aria-label')))
				.toEqual(['終了', '横断検索', '3アプリの通知', '日付', '設定', '再読み込み', '全てのアプリ']);
			expect(header.querySelector('button[class*=brand]')).toBeNull();
			expect(header.querySelector('[aria-label="戻る"], [data-pane-overview], [data-pane-record]')).toBeNull();
			expect(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Hatady"]')?.textContent).toContain('Hatady');
			const capsule = nav.querySelector('[class*=screenCapsuleSlot]');
			expect(capsule?.previousElementSibling?.getAttribute('aria-label')).toBe('戻る');
			expect(capsule?.querySelectorAll('button')).toHaveLength(5);
			const tools = capsule?.nextElementSibling?.querySelectorAll('[data-pane-overview], [data-pane-record]');
			expect(Array.from(tools ?? [], el => el.hasAttribute('data-pane-overview') ? 'overview' : 'record')).toEqual(['overview', 'record']);
			expect(nav.querySelector('[aria-label="全てのアプリ"], [data-pane-date]')).toBeNull();
		}
		await resizeShell(target, 851);
		expect(header.querySelector('button[class*=brand]')?.textContent).toBe('Hatady');
		expect(header.querySelector('button[aria-label="3アプリの通知"]')).not.toBeNull();
		expect(header.querySelector('[data-pane-date], [data-pane-record], [data-pane-overview]')).toBeNull();
		for (const selector of ['[aria-label="戻る"]', '[data-pane-date]', '[data-pane-record]', '[data-pane-overview]']) {
			expect(nav.querySelector(selector)).not.toBeNull();
		}
	});

	test('the mobile Hatady header returns from a detail to its records tab', async () => {
		const recordsPath = hatagoesUrl('/hatady?tab=records');
		const target = await mount(recordsPath);
		await resizeShell(target, 390);
		router().pushByPath(hatagoesUrl('/hatady?tab=records&hgKind=book&hgId=detail'));
		await settle();
		const header = target.querySelector('header');
		if (!header) throw new Error('Missing HataGoes header');
		expect(header.querySelector('button[aria-label="全てのアプリ"]')).toBeNull();
		header.querySelector<HTMLButtonElement>('button[aria-label="戻る"]')?.click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(recordsPath);
		expect(header.querySelector('button[aria-label="全てのアプリ"]')).not.toBeNull();
		expect(header.querySelector('button[aria-label="戻る"]')).toBeNull();
		expect(target.querySelector('nav[aria-label="画面一覧"] button[aria-label="戻る"]')).not.toBeNull();
	});

	// 旗鯖fork: 段階6.5。Hatask の画面タブは、スマホでは見出しの下の入れ物、PC では見出しの真ん中の入れ物（キャンバス）。
	// 田ボタン（全てのアプリ）は置かず、支援情報・スタッフの画面はスマホでは入れ物の端、PC では見出しの右に置く。
	test('puts the Hatask screens in the case below the phone header and in the PC header case', async () => {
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
		const desktop = header.querySelector<HTMLElement>('nav[aria-label="画面一覧"]')!;
		expect(desktop.querySelector('button[aria-label="ToDo"]')?.getAttribute('aria-current')).toBe('page');
		// 選んでいないタブはアイコンだけ（Hatady・HataFeed の画面タブにそろえる）
		expect(desktop.querySelector('button[aria-label="カレンダー"]')?.textContent).toBe('');
		// 実機で見出しの右に置くと横の入れ物に重なったので、PC でも画面タブの入れ物の端に置く。
		expect(desktop.querySelector(':scope > button[aria-label="支援情報"]')).not.toBeNull();
		expect(desktop.querySelector(':scope > button[aria-label="モデレーション"]')).not.toBeNull();
		expect(Array.from(header.querySelectorAll('[class*=lookRight] > button'), item => item.getAttribute('aria-label'))).toEqual(['さがす', '通知', '作成', 'Hataskの設定']);
		expect([...header.querySelectorAll('button')].some(item => item.textContent?.trim() === '投稿する')).toBe(false);
	});

	// Hatask を開いているときだけ、画面タブの横にほかの行き先（ホーム・Hatady・HataFeed）の入れ物が伸びて出る（利用者の裁定 2026-11-17）。
	test('opens the side case of other destinations only while Hatask is open on the PC', async () => {
		const target = await mount('/hatagoes');
		await resizeShell(target, 1280);
		const side = () => target.querySelector<HTMLElement>('header [data-open]')!;
		const labels = () => Array.from(side().querySelectorAll('button'), item => item.getAttribute('aria-label'));
		expect(side().dataset.open).toBe('false');
		expect(side().hasAttribute('inert')).toBe(true);
		(target.querySelector('header nav[aria-label="アプリ"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
		await settle();
		expect(side().dataset.open).toBe('true');
		expect(side().hasAttribute('inert')).toBe(false);
		expect(labels()).toEqual(['HataGoesホーム', 'Hatady', 'HataFeed']);
		if (!$i) throw new Error('Missing mock account');
		$i.isAdmin = false;
		($i.policies as Record<string, unknown>).canAccessHataFeed = false;
		try {
			cleanup?.();
			const limited = await mount(hatagoesUrl('/hatask'));
			await resizeShell(limited, 1280);
			expect(Array.from(limited.querySelectorAll('header [data-open] button'), item => item.getAttribute('aria-label'))).toEqual(['HataGoesホーム', 'Hatady']);
			(limited.querySelector('header [data-open] button[aria-label="Hatady"]') as HTMLButtonElement).click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady'));
		} finally { ($i.policies as Record<string, unknown>).canAccessHataFeed = true; }
	});

	test('header brand returns from the legacy HataFeed header to its owning Home', async () => {
		const path = hatagoesUrl('/hatafeed?tab=issues');
		const target = await mount(path);
		for (const width of [320, 390, 850, 851, 1280]) {
			await resizeShell(target, width);
			router().pushByPath(path);
			await settle();
			const header = target.querySelector('header');
			const brand = header?.querySelector<HTMLButtonElement>('button[class*=brand]');
			if (!header || !brand) throw new Error('Missing HataGoes header brand');
			expect(brand.getAttribute('aria-label')).toBe('HataFeed');
			for (const action of ['終了', '横断検索', '3アプリの通知', '設定', '再読み込み']) {
				expect(header.querySelectorAll(`button[aria-label="${action}"]`)).toHaveLength(1);
			}
			brand.click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatafeed'));
		}
	});

	test.each([
		[hatagoesUrl('/hatask?tab=todo'), 'Hatask', hatagoesUrl('/hatask')],
		['/hatagoes?view=settings', 'HataGoes', '/hatagoes'],
	])('the new header names %s and its PC brand returns to its owning Home', async (path, label, home) => {
		const target = await mount(path);
		for (const width of [320, 390, 850, 851, 1280]) {
			await resizeShell(target, width);
			router().pushByPath(path);
			await settle();
			const header = target.querySelector('header')!;
			const brand = header.querySelector<HTMLButtonElement>('button[class*=lookBrand]');
			if (width <= 850) {
				expect(brand).toBeNull();
				expect(header.querySelector('h1')?.textContent).toBe(label);
				continue;
			}
			expect(brand?.getAttribute('aria-label')).toBe(label);
			brand?.click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(home);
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
		// Hatady は2段の見出しのまま。Hatask の入れ物とは別の要素になる。
		const nav = target.querySelector('nav[aria-label="画面一覧"]')!;
		const capsule = nav.querySelector('[class*=screenCapsuleSlot] [class*=screenCapsule]');
		const moderation = nav.querySelector<HTMLButtonElement>('button[aria-label="管理"]');
		expect(capsule?.querySelectorAll('button')).toHaveLength(role === 'user' ? 4 : 5);
		expect(capsule?.querySelector('button[aria-label="じぶん"]')).not.toBeNull();
		expect(nav.querySelector(':scope > button[aria-label="管理"]')).toBeNull();
		if (role === 'user') {
			expect(moderation).toBeNull();
		} else {
			expect(moderation?.parentElement).toBe(capsule);
			moderation?.click();
			await settle();
			expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatady?tab=moderation'));
			expect(moderation?.getAttribute('aria-current')).toBe('page');
			expect(moderation?.textContent).toBe('管理');
		}
		expect(nav.querySelector('button[aria-label="支援管理"]')).toBeNull();
	});

	// 段階6.5：田ボタンを外したので、Hatask のすべてのアプリへは Hatask ホームの「ALL」（openAllApps）から入る。
	test('includes the existing Hatask moderation tab in the Hatask app directory', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		(target.querySelector('[data-open-all-apps]') as HTMLButtonElement).click();
		await settle();
		const picker = window.document.body.querySelector('[role="dialog"][aria-labelledby="hatagoes-screens-heading"]')!;
		expect(picker.querySelector('button[aria-label="Hatask モデレーション"]')).not.toBeNull();
		expect(picker.querySelector('button[aria-label="Hata Docs"]')).toBeNull();
	});

	test('keeps the owning app palette in its directory', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=records'));
		(target.querySelector('header button[aria-label="全てのアプリ"]') as HTMLButtonElement).click();
		await settle();
		expect(target.firstElementChild?.classList.contains('hatady-scope')).toBe(true);
		expect(window.document.body.querySelector('#hatagoes-screens-heading')?.textContent).toBe('Hatady の全てのアプリ');
	});

	// 段階6.5：Hatask のシェルとポップアップは、アプリが知らせる旧テーマの色ではなく新デザインのテーマの色を使う。
	test('does not carry the Hatask app colors into the new-design shell or its overlay', async () => {
		fixture.appearance = { theme: 'akatsuki', cssVars: { '--bg': 'oklab(0.1 0 0)', '--bg-image': 'linear-gradient(#111, #222)', '--surface': '#ffffffd1', '--fg': '#2b1f2c' } };
		const target = await mount(hatagoesUrl('/hatask?tab=todo'));
		const root = target.querySelector<HTMLElement>('[data-hatagoes-root]')!;
		for (const name of ['--bg', '--bg-image', '--surface', '--fg']) expect(root.style.getPropertyValue(name)).toBe('');
		expect(root.style.getPropertyValue('--hl-panel')).not.toBe('');
		(target.querySelector('[data-open-all-apps]') as HTMLButtonElement).click();
		await settle();
		const overlay = window.document.body.querySelector('#hatagoes-screens-heading')?.closest<HTMLElement>('[data-look="true"]');
		expect(overlay).not.toBeNull();
		expect(overlay?.dataset.hataskTheme).toBeUndefined();
		expect(overlay?.style.getPropertyValue('--surface')).toBe('');
		expect(overlay?.style.getPropertyValue('--hl-panel')).toBe(root.style.getPropertyValue('--hl-panel'));
	});
	test('uses short HataFeed screen names while the brand names the app', async () => {
		const target = await mount(hatagoesUrl('/hatafeed?tab=home'));
		const screens = target.querySelector('nav[aria-label="画面一覧"]')!;
		expect(target.querySelector('header button[class*=brand]')?.textContent).toBe('HataFeed');
		expect(screens.querySelector('button[aria-label="ホーム"]')?.getAttribute('aria-current')).toBe('page');
		expect(screens.querySelector('button[aria-label="全てのアプリ"]')).toBeNull();
		expect(screens.querySelector('button[aria-label^="プロジェクト切替"]')).not.toBeNull();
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
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
		await settle();
		expect(homeScroll.scrollTop).toBe(180);
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="HataGoesホーム"]') as HTMLButtonElement).click();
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
		(target.querySelector('button[aria-label="終了"]') as HTMLButtonElement).click();
		await settle();
		expect(fixture.popupClosed).not.toHaveBeenCalled();
		button(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')!, '終了する').click();
		expect(fixture.popupClosed).toHaveBeenCalledOnce();
	});

	// 段階6.5：Hatady などの2段の見出しでは、今までどおりダイアログで閉じる確認をする。
	test('mobile exit confirmation can be cancelled and returns focus', async () => {
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		const trigger = target.querySelector<HTMLButtonElement>('button[aria-label="終了"]')!;
		trigger.click();
		await settle();
		expect(fixture.popupClosed).not.toHaveBeenCalled();
		button(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')!, 'キャンセル').click();
		await settle();
		expect(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')).toBeNull();
		expect(window.document.activeElement).toBe(trigger);
		expect(fixture.popupClosed).not.toHaveBeenCalled();
	});

	test('KeepAlive deactivation closes the session popup and deactivates home', async () => {
		const active = ref(true);
		const target = window.document.createElement('div');
		window.document.body.append(target);
		fixture.initialPath = hatagoesUrl('/hatask');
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
		(target.querySelector('nav[aria-label="モバイルアプリ"] button[aria-label="Hatask"]') as HTMLButtonElement).click();
		await settle();
		expect(router().getCurrentFullPath()).toBe(hatagoesUrl('/hatask'));
		expect(target.querySelector('[data-home-active]')?.getAttribute('data-home-active')).toBe('false');
	});

	test('opens mood and meal pages from the common button without quick capture', async () => {
		const target = await mount(hatagoesUrl('/hatask?tab=mood'));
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
		const original = hatagoesUrl('/hatask?tab=todo');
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
		const dialog = await showCreate(target);
		button(dialog, '記録').click();
		await settle();
		expect(fixture.registrations.has('hatady')).toBe(true);
		(target.querySelector('button[aria-label="終了"]') as HTMLButtonElement).click();
		await settle();
		button(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')!, '終了する').click();
		expect(router().getCurrentFullPath()).toBe('/');
		fixture.registrations.get('hatady')?.();
		await settle();
		expect(fixture.created.filter(item => item.app === 'hatady')).toEqual([]);
		expect(router().getCurrentFullPath()).toBe('/');
	});

	test('aborts the AbortSignal passed to an in-flight bridge on exit', async () => {
		fixture.pendingCreate = new Promise<void>(() => {});
		const target = await mount(hatagoesUrl('/hatady?tab=home'));
		button(await showCreate(target), '記録').click();
		await settle();
		expect(fixture.created).toHaveLength(1);
		const signal = fixture.created[0].signal;
		expect(signal.aborted).toBe(false);
		(target.querySelector('button[aria-label="終了"]') as HTMLButtonElement).click();
		await settle();
		button(window.document.body.querySelector('[aria-label="HataGoesの終了確認"]')!, '終了する').click();
		expect(signal.aborted).toBe(true);
	});

	test('creating in another app keeps the visible app and path', async () => {
		const original = hatagoesUrl('/hatask?tab=cal');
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
