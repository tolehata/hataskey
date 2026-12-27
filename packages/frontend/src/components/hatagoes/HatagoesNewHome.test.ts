/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';

const loaders = vi.hoisted(() => ({
	daily: vi.fn(), journal: vi.fn(), planner: vi.fn(), flower: vi.fn(), reading: vi.fn(), issues: vi.fn(), notices: vi.fn(), unread: vi.fn(), carousel: vi.fn(),
}));
vi.mock('@/utility/hatagoes-home.js', () => ({
	HATAGOES_HOME_PATHS: { mood: '/hatask?tab=mood', flower: '/hatask?tab=garden', reading: '/hatady?tab=collection', issues: '/hatafeed?tab=issues' },
	loadHatagoesPlanner: loaders.planner, loadHatagoesFlower: loaders.flower, loadHatagoesReading: loaders.reading, loadHatagoesIssues: loaders.issues,
}));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: loaders.daily, loadHatagoesJournalV3: loaders.journal }));
vi.mock('@/utility/hata-home-notices.js', async importOriginal => ({ ...await importOriginal<object>(), loadHataHomeNotices: loaders.notices, loadHataHomeUnread: loaders.unread }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: loaders.carousel }));
vi.mock('@/preferences.js', async () => { const { ref: vueRef } = await import('vue'); return { prefer: { r: { animation: vueRef(false) }, s: { animation: false } } }; });
vi.mock('@/i.js', () => ({ $i: { id: 'me', policies: { canUseMascot: false } } }));
vi.mock('@/utility/mascot-store.js', async () => { const { ref: vueRef } = await import('vue'); return { currentExpression: vueRef(null), expressionDisplayUrl: () => '', loadMascot: vi.fn(async () => {}) }; });
vi.mock('@/components/hatagoes/HatagoesTodayWindow.vue', () => ({ default: { props: ['theme', 'layout', 'carousel'], emits: ['navigate'], render(this: { layout: string; carousel: { slides: { id: string }[] } | null; $emit: (e: string, v: string) => void }) { return h('section', { 'data-window': this.layout, 'data-slides': this.carousel ? this.carousel.slides.map(x => x.id).join(',') : 'none', onClick: () => this.$emit('navigate', '/announcements') }); } } }));
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { render: () => h('i', { 'data-feature': '' }) } }));
vi.mock('@/components/hatask/HataskFlowerImage.vue', () => ({ default: { render: () => h('i') } }));
vi.mock('@/components/HyBookCover.vue', () => ({ default: { render: () => h('i') } }));
const ui = vi.hoisted(() => ({ cardAdopt: vi.fn(() => true), cardReload: vi.fn(async () => {}), sheetAdopt: vi.fn(() => true), sheetFocus: vi.fn(), cardOpenCompose: vi.fn(), interceptors: [] as ((request: unknown) => boolean)[], postDirect: vi.fn(async () => {}) }));
vi.mock('@/components/hatagoes/HatagoesTimelineCard.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['layout'], setup(props, { expose }) { expose({ adopt: ui.cardAdopt, reload: ui.cardReload, openCompose: ui.cardOpenCompose }); return () => hh('div', { 'data-timeline': props.layout }); } }) };
});
vi.mock('@/components/hatagoes/HatagoesDialog.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['open', 'preferType', 'keepRendered'], setup(props, { slots }) { return () => props.open ? hh('div', { 'data-sheet': '' }, slots.default?.()) : null; } }) };
});
vi.mock('@/components/hataskey3/Hk3Composer.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['compact', 'draftId'], setup(props, { expose }) { expose({ adopt: ui.sheetAdopt, focus: ui.sheetFocus }); return () => hh('div', { 'data-composer': props.draftId }); } }) };
});
vi.mock('@/os.js', () => ({
	registerPostFormInterceptor: (fn: (request: unknown) => boolean) => { ui.interceptors.push(fn); return () => { ui.interceptors.splice(ui.interceptors.indexOf(fn), 1); }; },
	postDirect: ui.postDirect,
}));
import HatagoesNewHome from './HatagoesNewHome.vue';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';

const today = '2026-11-16';
const apps = Array.from({ length: 20 }, (_, i) => ({ id: `app.${i}`, label: `App ${i}`, icon: 'ti ti-apps', app: 'hatask', path: `/hatask?tab=${i}` })) as unknown as HatagoesCatalogEntry[];

beforeEach(() => {
	for (const fn of Object.values(loaders)) fn.mockReset();
	ui.cardAdopt.mockClear(); ui.cardReload.mockClear(); ui.sheetAdopt.mockClear(); ui.sheetFocus.mockClear(); ui.cardOpenCompose.mockClear(); ui.postDirect.mockClear();
	loaders.daily.mockResolvedValue({ today, timezone: null, trackedSince: null, days: [{ date: today, known: true, completed: [], count: 0, complete: false }], streakDays: 0, awardedToday: 0 });
	loaders.flower.mockResolvedValue({ rows: [], flower: { emoji: '🌾', name: 'ススキ', progress: 100, drops: 1, canWater: true, harvestedCount: 0 } });
	loaders.journal.mockResolvedValue({
		today,
		mood: { id: 'm', level: 4 },
		week: [...Array.from({ length: 6 }, (_, i) => ({ date: `2026-11-1${i}`, label: '月', mood: i === 2 ? undefined : { level: 3 } })), { date: today, label: '月', mood: { level: 4 } }],
		meals: [{ slot: 'breakfast', entry: { id: 'b', note: 'おにぎり' } }, { slot: 'lunch' }, { slot: 'dinner' }],
	});
	loaders.planner.mockResolvedValue({ schedule: { rows: [] }, todo: { total: 5, rows: [
		{ id: 't1', title: '年賀状の住所を確認する', due: today, path: '/hatask?hgId=t1' },
		{ id: 't2', title: '冬用タイヤの予約', due: '2026-11-20', path: '/hatask?hgId=t2' },
		{ id: 't3', title: '図書館に本を返す', path: '/hatask?hgId=t3' },
		{ id: 't4', title: '4件目', path: '/hatask?hgId=t4' },
	] } });
	loaders.reading.mockResolvedValue({ rows: [{ id: 'b1', title: '雪国', currentPage: 112, totalPages: 208, progress: 54, path: '/hatady?hgId=b1' }] });
	loaders.issues.mockResolvedValue({ rows: [{ id: 'i1', title: '下書きが消える', detail: '#8 · 受付中 · 不具合', status: 'open', path: '/hatafeed/i1' }] });
	loaders.notices.mockResolvedValue([
		{ id: 'n1', brand: 'hatady', name: 'みなと', what: 'がリアクション', snippet: '初霜', createdAt: new Date().toISOString(), avatarUrl: null, initial: 'み', path: '/hatady?notificationId=n1' },
		{ id: 'n2', brand: 'hatask', name: 'Hatask', what: '', snippet: '花が咲きました', createdAt: new Date().toISOString(), avatarUrl: null, initial: 'H', path: null },
	]);
	loaders.unread.mockResolvedValue(3);
	loaders.carousel.mockResolvedValue({ settings: {}, greeting: {}, slides: [{ id: 'maint' }, { id: 'emoji' }] });
});

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

function mount(props: Record<string, unknown> = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: Record<string, unknown[][]> = {};
	const on = (name: string) => (...args: unknown[]) => { (events[name] ??= []).push(args); };
	const state = ref(props);
	const app = createApp({ render: () => h(HatagoesNewHome, {
		theme: 'night', launcherApps: apps, ...state.value,
		onNavigate: on('navigate'), onCreate: on('create'), onToggleTodo: on('toggleTodo'), onRecordMood: on('recordMood'), onWater: on('water'), onRecordMeal: on('recordMeal'), onOpenApp: on('openApp'), onAllApps: on('allApps'), onNotifications: on('notifications'),
	}) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, events, state };
}

const titles = (root: Element) => [...root.querySelectorAll('h2')].map(el => el.childNodes[0]?.textContent?.trim());

describe('HataGoes new home', () => {
	test('PC shows three columns in the designed order, with the theme variables on the root', async () => {
		const { target } = mount({ layout: 'desktop' });
		await flush();
		const columns = target.querySelectorAll('section[aria-label]:not([data-window])');
		expect([...columns].map(col => col.getAttribute('aria-label'))).toEqual(['Today', '今日のこと', '通知とタイムライン']);
		expect(titles(columns[0])).toEqual(['Now Feeling', 'Weekly Feeling', 'Hataskey App']);
		expect(titles(columns[1])).toEqual(['Next Task', 'Hatask ToDo', 'HataFeed', 'Flowers', 'Hatady']);
		expect(titles(columns[2])).toEqual(['Notifications']);
		expect(columns[2].querySelector('[data-timeline="desktop"]')).not.toBeNull();
		expect((target.firstElementChild as HTMLElement).style.getPropertyValue('--hl-bg')).toBe('#0E1117');
		expect(target.querySelector('[data-window="desktop"]')).not.toBeNull();
	});

	test('the today window gets the carousel from the control panel, and its in-app links navigate', async () => {
		const { target, events } = mount({ layout: 'desktop' });
		await flush();
		const win = target.querySelector<HTMLElement>('[data-window="desktop"]')!;
		expect(loaders.carousel).toHaveBeenCalledTimes(1);
		expect(win.getAttribute('data-slides')).toBe('maint,emoji');
		win.click();
		expect(events.navigate).toContainEqual(['/announcements']);
	});

	test('cards show the loaded records', async () => {
		const { target } = mount({ layout: 'desktop' });
		await flush();
		expect(target.querySelector('[aria-label="きもちをいいで記録"]')?.getAttribute('aria-pressed')).toBe('true');
		expect(target.textContent).toContain('朝 ・ おにぎり');
		expect(target.textContent).toContain('今日はまっさら。');
		// ToDo は3件まで、件数は全体の数
		expect(target.querySelectorAll('[aria-label$="を完了にする"]')).toHaveLength(3);
		expect(target.textContent).toContain('Today');
		expect(target.textContent).toContain('11/20');
		expect(target.querySelector('[aria-label="進み具合：受付"]')).not.toBeNull();
		expect(target.textContent).toContain('P.112 / 208');
		// 週の棒：記録なしの日は点線
		expect(target.querySelectorAll('[data-empty="true"]')).toHaveLength(1);
		// 旗鯖fork: PC のアプリは2行（6列 × 2 = 12）まで。1画面の固定配置で途中で切れないよう、↓ で開かず残りは ALL から（利用者の指摘 2026-11-17）
		expect(target.querySelectorAll('button[title^="App "]')).toHaveLength(12);
		expect(target.querySelector('[aria-label="ぜんぶ見る"]')).toBeNull();
	});

	test('a fully grown flower offers Harvest, which opens the flower page instead of watering', async () => {
		const { target, events } = mount({ layout: 'desktop' });
		await flush();
		expect(target.querySelector('[aria-label="水をあげる"]')).toBeNull();
		const harvest = [...target.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === 'Harvest')!;
		harvest.click();
		expect(events.navigate).toEqual([['/hatask?tab=garden']]);
	});

	test('actions go to the parent', async () => {
		loaders.flower.mockResolvedValue({ rows: [], flower: { emoji: '🌾', name: 'ススキ', progress: 40, drops: 1, canWater: true, harvestedCount: 0 } });
		const { target, events } = mount({ layout: 'desktop' });
		await flush();
		target.querySelector<HTMLButtonElement>('[aria-label="きもちをとてもいいで記録"]')!.click();
		target.querySelector<HTMLButtonElement>('[aria-label="年賀状の住所を確認するを完了にする"]')!.click();
		target.querySelector<HTMLButtonElement>('[aria-label="予定を入れる"]')!.click();
		target.querySelector<HTMLButtonElement>('[aria-label="水をあげる"]')!.click();
		const notices = [...target.querySelectorAll('button')].filter(el => el.textContent?.includes('みなと') || el.textContent?.includes('花が咲きました'));
		notices[0].click();
		notices[1].click();
		expect(events.recordMood).toEqual([[5]]);
		expect(events.toggleTodo).toEqual([['t1']]);
		expect(events.create).toEqual([['hatask', 'event']]);
		expect(events.water).toEqual([[today]]);
		expect(events.navigate).toEqual([['/hatady?notificationId=n1']]);
		expect(events.notifications).toHaveLength(1);
	});

	test('HataFeed card disappears when the account cannot use HataFeed', async () => {
		loaders.issues.mockResolvedValue({ rows: [], unavailable: true });
		const { target } = mount({ layout: 'desktop' });
		await flush();
		expect(titles(target)).not.toContain('HataFeed');
	});

	test('a failed source offers a retry on its own card only', async () => {
		loaders.planner.mockRejectedValue(new Error('offline'));
		const { target } = mount({ layout: 'desktop' });
		await flush();
		expect(target.querySelectorAll('[role="alert"]')).toHaveLength(2);
		loaders.planner.mockResolvedValue({ schedule: { rows: [] }, todo: { rows: [] } });
		target.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
		await flush();
		expect(target.querySelectorAll('[role="alert"]')).toHaveLength(0);
	});

	test('phone: Today / Timeline tabs, design order, no mood picker', async () => {
		const { target } = mount({ layout: 'mobile' });
		await flush();
		const tabs = target.querySelectorAll<HTMLButtonElement>('[aria-label="表示"] button');
		expect([...tabs].map(tab => tab.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
		expect(titles(target)).toEqual(['Weekly Feeling', 'Next Task', 'Hatask ToDo', 'Flowers', 'Hatady', 'HataFeed', 'Notifications', 'Hataskey App']);
		expect(target.querySelector('[data-window="mobile"]')).not.toBeNull();
		// アプリはスマホ 4列 × 3行 = 12
		expect(target.querySelectorAll('button[title^="App "]')).toHaveLength(12);
		// Timeline は開くまで読み込まない
		expect(target.querySelector('[data-timeline]')).toBeNull();
		tabs[1].click();
		await nextTick();
		expect(tabs[1].getAttribute('aria-pressed')).toBe('true');
		const today = target.querySelector<HTMLElement>('section[aria-label="Today"]')!;
		expect(today.style.display).toBe('none');
		expect(target.querySelector('[data-timeline="mobile"]')).not.toBeNull();
		// Today に戻しても Timeline は残る（読み直さない）
		tabs[0].click();
		await nextTick();
		expect(today.style.display).toBe('');
		expect(target.querySelector('[data-timeline="mobile"]')).not.toBeNull();
	});

	test('the tab icon rests hidden, so it never covers the word when motion is off', async () => {
		const { target } = mount({ layout: 'mobile' });
		await flush();
		const icon = target.querySelector<SVGElement>('[aria-label="表示"] button[aria-pressed="true"] svg')!;
		expect(icon.style.opacity).toBe('0');
		expect(target.firstElementChild!.getAttribute('data-motion')).toBe('false');
	});

	test('reloads when the shell revision changes, not while inactive', async () => {
		const { state } = mount({ layout: 'desktop', revision: 0, active: true });
		await flush();
		expect(loaders.planner).toHaveBeenCalledTimes(1);
		state.value = { layout: 'desktop', revision: 1, active: false };
		await flush();
		expect(loaders.planner).toHaveBeenCalledTimes(1);
		state.value = { layout: 'desktop', revision: 1, active: true };
		await flush();
		expect(loaders.planner).toHaveBeenCalledTimes(2);
	});

	test('PC: replies and quotes go to the timeline card composer while the home is shown', async () => {
		const { state } = mount({ layout: 'desktop', active: true });
		await flush();
		const intercept = ui.interceptors.at(-1)!;
		expect(intercept({ reply: { id: 'n1' } })).toBe(true);
		expect(ui.cardAdopt).toHaveBeenCalledWith({ reply: { id: 'n1' } });
		// 文脈なしの新規投稿や、ホームを見ていないときは受け取らない
		expect(intercept({})).toBe(false);
		state.value = { layout: 'desktop', active: false };
		await flush();
		expect(intercept({ reply: { id: 'n2' } })).toBe(false);
		expect(ui.cardAdopt).toHaveBeenCalledTimes(1);
	});

	test('phone: openCompose shows the UI S composer sheet; replies open it too', async () => {
		let home!: { openCompose: () => void };
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ render: () => h(HatagoesNewHome, { theme: 'day', layout: 'mobile', launcherApps: apps, ref: (el: unknown) => { if (el) home = el as typeof home; } }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await flush();
		expect(target.querySelector('[data-sheet]')).toBeNull();
		home.openCompose();
		await flush();
		expect(target.querySelector('[data-composer="hatagoes:composer:mobile"]')).not.toBeNull();
		expect(ui.sheetFocus).toHaveBeenCalled();
		const intercept = ui.interceptors.at(-1)!;
		expect(intercept({ renote: { id: 'q' } })).toBe(true);
		await flush();
		expect(ui.sheetAdopt).toHaveBeenCalledWith({ renote: { id: 'q' } });
		// 投稿欄が受け取れなかったら通常の投稿フォームを開く
		ui.sheetAdopt.mockReturnValueOnce(false);
		expect(intercept({ reply: { id: 'r' } })).toBe(true);
		await flush();
		expect(ui.postDirect).toHaveBeenCalledWith({ reply: { id: 'r' } });
	});

	test('phone: pulling down at the top refreshes the Today cards', async () => {
		const { target } = mount({ layout: 'mobile' });
		await flush();
		expect(loaders.planner).toHaveBeenCalledTimes(1);
		const root = target.firstElementChild!;
		const touch = (type: string, y: number) => { const event = new Event(type); Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 0, clientY: y }] }); root.dispatchEvent(event); };
		touch('touchstart', 100);
		touch('touchmove', 300);
		touch('touchend', 0);
		await flush();
		expect(loaders.planner).toHaveBeenCalledTimes(2);
	});
});

// 旗鯖fork: 段階6.5。スマホの Today / Timeline の入れ物はシェルが出し、v-model:tab で受け渡す。PC の見出しの「投稿する」はタイムラインの投稿欄を開く。
describe('HataGoes new home with the shell', () => {
	test('phone: the shell can own the Today / Timeline case through the tab model', async () => {
		const { target, state } = mount({ layout: 'mobile', externalCase: true, tab: 'today' });
		await flush();
		expect(target.querySelector('[aria-label="表示"]')).toBeNull();
		expect(target.querySelector<HTMLElement>('section[aria-label="Today"]')?.style.display).toBe('');
		state.value = { ...state.value, tab: 'timeline' };
		await flush();
		expect(target.querySelector<HTMLElement>('section[aria-label="Today"]')?.style.display).toBe('none');
		expect(target.querySelector('[data-timeline="mobile"]')).not.toBeNull();
	});

	test('phone: with the shell-owned case it makes no Today cards and reads none of their data', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
		try {
			vi.setSystemTime(new Date('2026-11-16T23:59:50'));
			const { target, state } = mount({ layout: 'mobile', externalCase: true, tab: 'timeline', active: true, revision: 0 });
			await flush();
			state.value = { ...state.value, revision: 1 };
			await flush();
			vi.advanceTimersByTime(30_000); // 日付が変わる
			await flush();
			for (const load of Object.values(loaders)) expect(load).not.toHaveBeenCalled();
			expect(target.querySelector('[data-window]')).toBeNull();
			expect(titles(target)).toEqual([]);
			// 広げて自分で Today を出すときは読む
			state.value = { ...state.value, layout: 'desktop', externalCase: false };
			await flush();
			expect(loaders.planner).toHaveBeenCalledTimes(1);
			expect(target.querySelector('[data-window="desktop"]')).not.toBeNull();
		} finally { vi.useRealTimers(); }
	});

	test('PC: openCompose opens the composer of the timeline card instead of the phone sheet', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const home = ref<{ openCompose: () => void } | null>(null);
		const app = createApp({ render: () => h(HatagoesNewHome, { ref: home, theme: 'night', layout: 'desktop', launcherApps: apps }) });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await flush();
		home.value?.openCompose();
		await flush();
		expect(ui.cardOpenCompose).toHaveBeenCalledOnce();
		expect(target.querySelector('[data-sheet]')).toBeNull();
	});
});
