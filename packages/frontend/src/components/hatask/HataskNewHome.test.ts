/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, provide, reactive, ref } from 'vue';

const api = vi.hoisted(() => vi.fn());
const device = vi.hoisted(() => new Map<string, string>());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(), loadHatagoesReading: vi.fn(), loadHatagoesIssues: vi.fn() }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: vi.fn(), loadHataHomeUnread: vi.fn() }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: vi.fn() }));
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({
	readHatagoesDeviceCache: (key: string) => device.get(key) ?? null,
	writeHatagoesDeviceCache: (key: string, value: unknown) => { device.set(key, JSON.stringify(value)); },
}));
vi.mock('@/preferences.js', async () => { const { ref: vueRef } = await import('vue'); return { prefer: { r: { animation: vueRef(false) }, s: { animation: false } } }; });
vi.mock('@/i.js', () => ({ $i: { id: 'me', bannerUrl: 'https://example.invalid/banner.webp', avatarUrl: null, policies: { canUseMascot: false } } }));
vi.mock('@/utility/mascot-store.js', async () => { const { ref: vueRef } = await import('vue'); return { currentExpression: vueRef(null), expressionDisplayUrl: (expression: unknown) => expression ? '/files/mascot.webp' : '', loadMascot: vi.fn(async () => {}) }; });
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature', 'size', 'mode'], render(this: { feature: string; mode: string }) { return h('i', { 'data-feature': this.feature, 'data-mode': this.mode }); } } }));
vi.mock('@/components/hatask/HataskFlowerImage.vue', () => ({ default: { render: () => h('i', { 'data-flower': '' }) } }));
// 段階①b：シェルの中の PC で足すカード。中身はそれぞれの部品とシェルのテストで見る。
const osMocks = vi.hoisted(() => ({ popup: vi.fn(() => ({ dispose: () => {} })) }));
vi.mock('@/os.js', () => ({ registerPostFormInterceptor: vi.fn(() => () => {}), popup: osMocks.popup }));
vi.mock('@/components/hataskey3/hk3-state.js', () => ({ hk3CanAdoptPostForm: () => true }));
vi.mock('@/components/hatagoes/HatagoesTimelineCard.vue', () => ({ default: { setup: (_: unknown, { expose }: { expose: (value: object) => void }) => { expose({ adopt: () => false }); return () => h('div', { 'data-timeline-card': '' }); } } }));
vi.mock('@/components/hatagoes/HatagoesTodayWindow.vue', () => ({ default: { props: ['theme', 'layout', 'carousel'], emits: ['navigate'], setup: (_: unknown, { slots }: { slots: { default?: () => unknown } }) => () => h('section', { 'data-today-window': '' }, slots.default?.() as never) } }));
// 旗鯖fork(2026-11-27): 日付カードの背景の季節の木は、描かずに目印だけ（草原は本物を描く）
vi.mock('@/components/MkSeasonalTree.vue', () => ({ default: { props: ['fit', 'animated', 'showCaption'], render: () => h('figure', { 'data-seasonal-tree': '' }) } }));
vi.mock('@/components/hatask/HataskHomeWidgets.vue', () => ({ default: { props: ['layout', 'save'], render(this: { layout: { widgets: string[] } }) { return this.layout.widgets.length ? h('div', { 'data-home-widgets': '', 'data-widgets': this.layout.widgets.join(',') }) : null; } } }));
vi.mock('@/components/hatask/HataskHomeExtra.vue', () => ({ default: { props: ['kind', 'active'], render(this: { kind: string; active: boolean }) { return h('div', { 'data-home-extra': this.kind, 'data-active': String(this.active) }); } } }));
import HataskNewHome from './HataskNewHome.vue';
import HataskDogGame from '@/components/hatask/dog-game/HataskDogGame.vue';
import type { HataskNewHomeActions, HtnTodo } from '@/utility/hatask-new-home.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { getHatagoesScreen } from '@/utility/hatagoes-catalog.js';
import { HTN_HATASK_APPS } from '@/utility/hatask-new-home.js';
import { HATASK_COMPACT_HEADINGS, defaultHataskHomeLayout, normalizeHataskHomeLayout } from '@/utility/hatask-home-layout.js';
import { hataTodayBackdrop } from '@/utility/hata-today-window.js';
import { readHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';
import { currentExpression } from '@/utility/mascot-store.js';
import type { Ref } from 'vue';
import type { HataskHomeCardId, HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';

// 本物の currentExpression は computed（読み取り専用）。上の vi.mock では書き換えられる ref にしているので、試しの中だけ型を合わせる
const mockedExpression = currentExpression as unknown as Ref<object | null>;

const now = new Date(2026, 10, 15, 14, 1);
const today = '2026-11-15';

function actions(): HataskNewHomeActions & Record<string, ReturnType<typeof vi.fn>> {
	return {
		navigate: vi.fn(), openDate: vi.fn(), openEvent: vi.fn(), createEvent: vi.fn(),
		completeTodo: vi.fn(async () => {}), skipTodo: vi.fn(async () => {}), undo: vi.fn(async () => {}), undoSkip: vi.fn(async () => {}), addTodo: vi.fn(async () => {}),
		answerRsvp: vi.fn(async () => {}), recordMood: vi.fn(async () => {}), recordMeal: vi.fn(), water: vi.fn(async () => {}),
		openApp: vi.fn(), openEarthquake: vi.fn(), openRecipe: vi.fn(),
	} as never;
}

function baseProps(overrides: Record<string, unknown> = {}) {
	return reactive({
		theme: 'night',
		layout: 'desktop',
		now,
		actions: actions(),
		events: [
			{ id: 'walk', title: '朝のさんぽ', date: today, timeStart: '09:00', timeEnd: '09:45' },
			{ id: 'dentist', title: '歯医者', date: today, timeStart: '15:30', timeEnd: '16:30' },
		],
		todos: [
			{ id: 't1', text: '年賀状の住所を確認する', done: false, due: today, folder: 'life', priority: 'high' },
			{ id: 't2', text: '企画書のたたき台', done: false, due: '2026-11-21', folder: 'work', subtasks: [{ done: true }, { done: false }, { done: false }] },
		] as HtnTodo[],
		folders: [{ id: 'life', name: 'くらし', position: 0 }, { id: 'work', name: 'しごと', position: 1 }],
		moods: [{ date: today, time: '09:00', level: 4 }],
		meals: [{ date: today, slot: 'breakfast', note: 'おにぎり' }],
		flower: { name: 'ススキ', progress: 100, drops: 14, collected: 23, canWater: false },
		rsvps: [{ eventId: 'r1', title: '旗鯖オフ会・忘年会', dateLabel: '12/20 19:00', host: '@minato', myStatus: null }],
		quakes: [{ time: '2026/11/15 13:42:10', earthquake: { time: '2026/11/15 13:42:00', maxScale: 20, hypocenter: { name: '千葉県北西部', magnitude: 3.8 } } }],
		counts: { calendar: 2, todo: 2, meal: 1, feedback: 3 },
		countsKnown: true,
		tools: ['feed', 'hatady', 'analyze', 'studio', 'earthquake', 'whatsnew'],
		undoCount: 0,
		skipUndoCount: 0,
		...overrides,
	});
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });
beforeEach(() => {
	api.mockReset();
	api.mockResolvedValue({ items: [{ id: 'rc1', title: '白菜と豚の重ね蒸し', minutes: 15, visibility: 'followers', isDraft: false, user: { name: 'みなと', username: 'minato' } }] });
	device.clear();
});

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(props: ReturnType<typeof baseProps>) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataskNewHome, props as never) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return target;
}

const text = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map(el => el.textContent?.replace(/\s+/g, ' ').trim());
const button = (root: Element, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === label || el.getAttribute('aria-label') === label)!;

// Recap の入口は Apps の 2 つ（外枠と UI V）だけ。古い単独の Hatask と新しいホームの一覧には足さない
test('the home app list has no Recap tile', () => {
	expect(HTN_HATASK_APPS as readonly string[]).not.toContain('recap');
	expect(HTN_HATASK_APPS as readonly string[]).not.toContain('hatask.recap');
});

describe('Hatask new home inside the shell (PC, Hatask integration step 1b)', () => {
	/** ホーム全体を描き直した回数 */
	let homeUpdates = 0;

	function shellHost() {
		const launcher = ['hatask.cal', 'hatask.recipe', 'hatady.records', 'hatask.earthquake', 'hatask.apps', 'hatask.emotion-analysis', 'hatask.mascot', 'hatask.side-studio'].map(id => getHatagoesScreen(id)!) as HatagoesCatalogEntry[];
		return {
			active: ref(true), register: vi.fn(() => () => {}), changed: vi.fn(), launcherApps: ref(launcher), openLauncherScreen: vi.fn(), openAllApps: vi.fn(),
			home: { navigate: vi.fn(), create: vi.fn(), notifications: vi.fn() },
		};
	}

	async function mountInShell(props: ReturnType<typeof baseProps>, host: ReturnType<typeof shellHost>) {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const app = createApp({ setup: () => { provide(HATA_GOES_HOST, host as never); return () => h(HataskNewHome, props as never); } });
		homeUpdates = 0;
		app.mixin({ updated() { if (this.$options.__name === 'HataskNewHome') homeUpdates++; } });
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); };
		await flush();
		return target;
	}

	// 2026-11-30 利用者の裁定「低い画面は縦にスクロール」: 幅 1280px 以下・高さ 800px 以下（iPad mini の横向きなど）は1画面に収めない
	test.each([
		[1060, 680, false],
		[1060, 900, true],
		[1400, 680, true],
	])('幅 %ipx・高さ %ipx のとき、1画面に収めるのは %s（収めないときは段組みで縦にスクロール）', async (width, height, fit) => {
		vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
		vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
		const root = await mountInShell(baseProps(), shellHost());
		const home = root.querySelector('.hg-new-home')!;
		expect(home.hasAttribute('data-fit')).toBe(fit);
		expect(home.hasAttribute('data-flow')).toBe(!fit);
	});

	// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマの日付カードは季節の景色と右上の結び目
	test('seasonal today card', async () => {
		const props = baseProps({ theme: 'shogatsu' });
		const root = await mountInShell(props, shellHost());
		const card = root.querySelector('section[aria-label="Today"]')!;
		expect(card.querySelector('[data-season-scene="shogatsu"]')).not.toBeNull();
		expect(card.querySelector('[data-today-meadow]')).toBeNull();
		expect(card.querySelector('[data-seasonal-tree]')).toBeNull();
		expect(card.querySelector('[data-backdrop] > span')).toBeNull();
		expect(card.querySelectorAll('[data-season-knot]').length).toBe(1);
		expect(card.querySelector('[data-season-knot]')?.getAttribute('aria-hidden')).toBe('true');
		props.theme = 'day';
		await flush();
		expect(card.querySelector('[data-season-scene]')).toBeNull();
		expect(card.querySelector('[data-season-knot]')).toBeNull();
	});

	// 見直しで見つかった：結び目は窓の右上の角に重ねるので、そこにあるマスコットの○を半分ほど隠した。
	// 今日の窓を隠したときも結び目だけが残り、1 列目の最初のカード（カレンダーの送るボタンなど）に乗った
	test('season knot leaves the mascot and a hidden window alone', async () => {
		const layout = ref<HataskHomeLayout>({ ...defaultHataskHomeLayout(), hidden: ['carousel'] as HataskHomeCardId[] });
		const root = await mountInShell(baseProps({ theme: 'holly' }), { ...shellHost(), homeLayout: layout } as never);
		expect(root.querySelector('[data-home-carousel]')).toBeNull();
		expect(root.querySelector('[data-season-knot]')).toBeNull();
		layout.value = { ...layout.value, hidden: [] };
		await flush();
		expect(root.querySelector('[data-season-knot]')).not.toBeNull();
		mockedExpression.value = {};
		await flush();
		try {
			expect(root.querySelector('[data-home-carousel] img[src="/files/mascot.webp"]')).not.toBeNull();
			expect(root.querySelector('[data-season-knot]')).toBeNull();
		} finally {
			mockedExpression.value = null;
		}
	});

	test('becomes the five-column merged home with the carousel, quick apps, Frequent and the HataGoes cards', async () => {
		const host = shellHost();
		const props = baseProps();
		const root = await mountInShell(props, host);
		expect([...root.querySelectorAll('section[aria-label]')].map(el => el.getAttribute('aria-label'))).toEqual(['Today', '今日の時間割', 'Hatask ToDo', 'きろく', '通知とタイムライン']);
		expect(root.querySelector('[data-cols]')?.getAttribute('data-cols')).toBe('5');
		// 2026-11-18：シェルの中の PC は画面の高さに収める（data-fit）。シェルの外の旧 PC ホームは今までどおり
		expect(root.querySelector('.hg-new-home')?.hasAttribute('data-fit')).toBe(true);
		// 日付カードはカルーセルの1枚目
		expect(root.querySelector('[data-today-window] [data-in-window="true"]')?.textContent).toContain('11.15');
		const quick = root.querySelector<HTMLElement>('nav[aria-label="Hatask のアプリ"]')!;
		// 件数の丸はアイコンの右上（文字の並びではアイコン側が先）
		expect(text(quick, 'button')).toEqual(['2カレンダー', '2ToDo', '1ごはん', 'きもち', 'おはな']);
		button(quick, '2カレンダー').click();
		expect(props.actions.openApp).toHaveBeenCalledWith('cal');
		// Frequent はよく使う順の5つ。定番5アプリと Hatask の入口は除く
		const frequent = [...root.querySelectorAll('h2')].find(el => el.textContent === 'Frequent')!.closest('div')!.parentElement!;
		const tiles = [...frequent.querySelectorAll<HTMLButtonElement>('button[title]')];
		expect(tiles.map(el => el.title)).toEqual(['hatask.recipe', 'hatady.records', 'hatask.earthquake', 'hatask.emotion-analysis', 'hatask.mascot'].map(id => getHatagoesScreen(id)!.label));
		tiles[1].click();
		expect(host.openLauncherScreen).toHaveBeenCalledWith('hatady.records');
		button(frequent, 'ALL').click();
		expect(host.openAllApps).toHaveBeenCalledOnce();
		// 旧 PC の Hatask App / Hataskey App の切り替えは無い
		expect(root.querySelector('[aria-label="アプリの種類"]')).toBeNull();
		// 段階④：Server Support の欄は HataFeed の下
		expect([...root.querySelectorAll('[data-home-extra]')].map(el => el.getAttribute('data-home-extra'))).toEqual(['feed', 'support', 'login', 'reading', 'notices']);
		expect([...root.querySelectorAll('[data-home-extra]')].every(el => el.getAttribute('data-active') === 'true')).toBe(true);
		expect(root.querySelector('section[aria-label="Hatask ToDo"] [data-home-extra="feed"]')).not.toBeNull();
		expect(root.querySelector('section[aria-label="通知とタイムライン"] [data-timeline-card]')).not.toBeNull();
		host.active.value = false;
		await flush();
		expect(root.querySelector('[data-home-extra="notices"]')?.getAttribute('data-active')).toBe('false');
	});

	// 段階②：シェルの中のスマホの Today は、キャンバス MergedMobile の並びの1列（PC と同じだけのことが分かる）。
	test('lays out the phone Today in the canvas order inside the shell', async () => {
		const host = shellHost();
		const props = baseProps({ layout: 'mobile' });
		const root = await mountInShell(props, host);
		const stack = root.querySelector<HTMLElement>('[data-shell-mobile]')!;
		expect(stack).not.toBeNull();
		expect(root.querySelector('section[aria-label]')).toBeNull();
		expect(stack.firstElementChild?.firstElementChild?.hasAttribute('data-today-window')).toBe(true);
		expect(text(stack, 'h2')).toEqual(['Weekly Feeling', 'Meal1', 'Invitations1', 'Next Task', 'This Week', "Today's Plan2", 'Focus', 'Hatask ToDo2', 'Flowers', 'Hataskey App6']);
		expect([...stack.querySelectorAll('[data-home-extra]')].map(el => el.getAttribute('data-home-extra'))).toEqual(['login', 'reading', 'support', 'feed', 'notices']);
		expect(text(stack.querySelector('nav[aria-label="Hatask のアプリ"]')!, 'button')).toEqual(['2カレンダー', '2ToDo', '1ごはん', 'きもち', 'おはな']);
		expect(stack.querySelector('[aria-label="地震・津波の情報をひらく"]')).not.toBeNull();
		expect(text(stack, 'button[data-state]').map(value => value?.replace(/\s/g, ''))).toEqual(['09:00朝のさんぽ', '15:30歯医者']);
		button(stack, 'ToDoを足す').click();
		expect(host.home.create).toHaveBeenCalledWith('hatask', 'todo');
		expect(stack.querySelector('[role="timer"]')?.textContent).toBe('25:00');
		// 2026-11-30 利用者の指示: 「Hataskey App」の ALL は古いアプリ一覧（?tab=apps）ではなく、シェルの Apps タブの Hataskey App
		const apps = [...stack.querySelectorAll('h2')].find(el => el.textContent?.startsWith('Hataskey App'))!.parentElement!;
		button(apps, 'ALL').click();
		expect(host.openAllApps).toHaveBeenCalledWith('hataskey');
		expect(props.actions.navigate).not.toHaveBeenCalledWith('apps');
	});

	// 2026-12-08: お気に入りの札の名前（UI V の favoriteName）と同じ出どころ。スマホの 1 列のカードの見出しは HATASK_COMPACT_HEADINGS の字
	test('phone Today headings come from HATASK_COMPACT_HEADINGS', async () => {
		const root = await mountInShell(baseProps({ layout: 'mobile' }), shellHost());
		const stack = root.querySelector<HTMLElement>('[data-shell-mobile]')!;
		const shown = text(stack, 'h2').map(value => value?.replace(/\d+$/, ''));
		const { feeling, meal, calendar, stats, plan, focus, todo, flowers, frequent } = HATASK_COMPACT_HEADINGS;
		for (const heading of [feeling, meal, calendar, stats, plan, focus, todo, flowers, frequent]) expect(shown).toContain(heading);
	});

	// 段階③：デッキ UI の窓の中は、キャンバス MergedDeck の2列。通知とタイムライン（後ろの列で見えている）と、カレンダー・This Week は出さない。
	test('becomes the two-column deck home inside a deck window', async () => {
		const host = { ...shellHost(), windowed: ref(true) };
		const props = baseProps();
		const root = await mountInShell(props, host as never);
		const deck = root.querySelector<HTMLElement>('[data-shell-deck]')!;
		expect(deck).not.toBeNull();
		expect(root.querySelector('[data-cols]')).toBeNull();
		const columns = [...deck.children];
		expect(columns).toHaveLength(2);
		expect(text(columns[0], 'h2')).toEqual(['Now Feeling', 'Meal1', 'Flowers']);
		expect(text(columns[1], 'h2')).toEqual(['Hatask ToDo2', 'Next Task', 'Invitations1', "Today's Plan2", 'Focus', 'Frequent']);
		expect(columns[0].firstElementChild?.hasAttribute('data-today-window')).toBe(true);
		expect([...deck.querySelectorAll('[data-home-extra]')].map(el => el.getAttribute('data-home-extra'))).toEqual(['login', 'reading', 'feed', 'support']);
		expect(deck.querySelector('[data-timeline-card]')).toBeNull();
		expect(deck.querySelector('[aria-label="地震・津波の情報をひらく"]')).not.toBeNull();
		button(deck, 'きもちをとてもいいで記録').click();
		await flush();
		expect(props.actions.recordMood).toHaveBeenCalledWith(5, '');
	});

	// 段階⑥：ホームの配置（表示・非表示・並べ替え中）。保存はシェルに任せ、ここは新しい値を渡すだけ
	// 旗鯖fork(2026-11-29 利用者の指示): 列ごとの入れ替えをやめ、カード1枚ずつを好きな列の好きな位置へ。カルーセルは1列目のいちばん上に固定
	test('hides cards, and moves single cards to any column while editing (the carousel stays first)', async () => {
		const layout = ref<HataskHomeLayout>({ ...defaultHataskHomeLayout(), hidden: ['meal', 'timeline', 'support'] as HataskHomeCardId[] });
		const editing = ref(false);
		const saveHomeLayout = vi.fn(async (next: HataskHomeLayout) => { layout.value = next; });
		const endHomeEdit = vi.fn();
		const host = { ...shellHost(), homeLayout: layout, saveHomeLayout, homeEditing: editing, endHomeEdit };
		const props = baseProps();
		const root = await mountInShell(props, host as never);
		const sections = () => [...root.querySelectorAll<HTMLElement>('section[aria-label]')];
		expect(text(root, 'h2')).not.toContain('Meal1');
		expect(root.querySelector('[data-timeline-card]')).toBeNull();
		expect([...root.querySelectorAll('[data-home-extra]')].map(el => el.getAttribute('data-home-extra'))).toEqual(['feed', 'login', 'reading', 'notices']);
		// 陽性対照：表示に戻すと出る
		layout.value = { ...layout.value, hidden: [] };
		await flush();
		expect(text(root, 'h2')).toContain('Meal1');
		expect(root.querySelector('[data-timeline-card]')).not.toBeNull();

		// 前の「列ごとに入れ替える」で保存した値は、その見た目のまま。ただしカルーセルは1列目のいちばん上から動かない
		layout.value = normalizeHataskHomeLayout({ ...layout.value, columns: ['social', 'plan', 'todo', 'kiroku', 'today'] });
		await flush();
		expect(sections().map(el => el.getAttribute('aria-label'))).toEqual(['1列目', '2列目', '3列目', '4列目', '5列目']);
		expect(sections()[0].firstElementChild?.hasAttribute('data-today-window')).toBe(true);
		expect(sections()[0].querySelector('[data-timeline-card]')).not.toBeNull();
		expect(sections()[4].querySelector('nav[aria-label="Hatask のアプリ"]')).not.toBeNull();
		layout.value = { ...layout.value, columns: ['today', 'plan', 'todo', 'kiroku', 'social'] };
		await flush();
		expect(sections().map(el => el.getAttribute('aria-label'))).toEqual(['Today', '今日の時間割', 'Hatask ToDo', 'きろく', '通知とタイムライン']);

		expect(root.querySelector('[data-editing]')).toBeNull();
		expect(root.querySelector('[data-home-card-bar]')).toBeNull();
		editing.value = true;
		props.rsvps = [];
		await flush();
		expect(root.querySelector('[data-editing]')).not.toBeNull();
		expect(root.textContent).toContain('カードをつかんで、好きな列の好きな位置へ動かせます');
		// カードごとに帯が付く。カルーセルには付かない。あるときだけ出るカードは、置き場所の説明を出す
		expect(root.querySelector('[data-home-slot="focus"]')?.getAttribute('draggable')).toBe('true');
		expect(root.querySelector('[data-today-window] [data-home-card-bar]')).toBeNull();
		expect(root.querySelector('[data-home-slot="rsvp"]')?.textContent).toContain('予定の参加確認が届いたときだけ出ます');
		expect(button(root, 'よく使うアプリを左の列へ').disabled).toBe(true);
		expect(button(root, 'よく使うアプリを上へ').disabled).toBe(true);

		// ボタン：Focus を右の列へ（同じ高さ＝Server Support の上）
		button(root, 'Focusを右の列へ').click();
		expect(saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ placement: [
			['quick', 'calendar', 'stats', 'frequent'], ['plan', 'rsvp', 'widgets'], ['todo', 'feed', 'focus', 'support'],
			['login', 'feeling', 'flowers', 'quake', 'meal', 'reading'], ['notices', 'timeline'],
		] }));
		await flush();
		expect(sections()[2].querySelector('[role="timer"]')).not.toBeNull();
		expect(sections()[1].querySelector('[role="timer"]')).toBeNull();
		expect(sections().map(el => el.getAttribute('aria-label'))).toEqual(['1列目', '2列目', '3列目', '4列目', '5列目']);

		// ドラッグ：Meal を1列目のカレンダーの上へ（落とした高さが、カレンダーの真ん中より上）
		const slot = (id: string) => root.querySelector<HTMLElement>(`[data-home-slot="${id}"]`)!;
		slot('calendar').getBoundingClientRect = () => ({ top: 100, height: 100, bottom: 200, left: 0, right: 100, width: 100, x: 0, y: 100, toJSON() {} }) as DOMRect;
		slot('quick').getBoundingClientRect = () => ({ top: 0, height: 50, bottom: 50, left: 0, right: 100, width: 100, x: 0, y: 0, toJSON() {} }) as DOMRect;
		slot('meal').dispatchEvent(new Event('dragstart', { bubbles: true }));
		await flush();
		expect(slot('meal').hasAttribute('data-dragging')).toBe(true);
		slot('stats').dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 120 }));
		await flush();
		expect(slot('calendar').getAttribute('data-drop')).toBe('before');
		sections()[0].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
		expect(saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ placement: [
			['quick', 'meal', 'calendar', 'stats', 'frequent'], ['plan', 'rsvp', 'widgets'], ['todo', 'feed', 'focus', 'support'],
			['login', 'feeling', 'flowers', 'quake', 'reading'], ['notices', 'timeline'],
		] }));
		await flush();
		expect(sections()[0].textContent).toContain('Meal');
		expect(root.querySelector('[data-drop]')).toBeNull();

		// 列の下の空いた所へ落とすと、その列のいちばん下
		slot('todo').dispatchEvent(new Event('dragstart', { bubbles: true }));
		sections()[4].dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 9999 }));
		await flush();
		expect(sections()[4].hasAttribute('data-drop-target')).toBe(true);
		sections()[4].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
		expect(layout.value.placement?.[4]).toEqual(['notices', 'timeline', 'todo']);

		// はじめの並びに戻す
		await flush();
		button(root, 'はじめの並びに戻す').click();
		expect(saveHomeLayout).toHaveBeenLastCalledWith(expect.objectContaining({ placement: null, columns: ['today', 'plan', 'todo', 'kiroku', 'social'] }));
		await flush();
		expect(button(root, 'はじめの並びに戻す').disabled).toBe(true);
		button(root, '完了').click();
		expect(endHomeEdit).toHaveBeenCalledOnce();
	});

	// 並べ替えの帯の上下ボタンは、設定で隠したカードを飛ばす
	test('the up and down buttons skip cards hidden in the settings', async () => {
		const layout = ref<HataskHomeLayout>({ ...defaultHataskHomeLayout(), hidden: ['feeling'] as HataskHomeCardId[] });
		const saveHomeLayout = vi.fn(async (next: HataskHomeLayout) => { layout.value = next; });
		const host = { ...shellHost(), homeLayout: layout, saveHomeLayout, homeEditing: ref(true), endHomeEdit: vi.fn() };
		const root = await mountInShell(baseProps(), host as never);
		expect(root.querySelector('[data-home-slot="feeling"]')).toBeNull();
		button(root, 'Flowersを上へ').click();
		expect(layout.value.placement?.[3]).toEqual(['flowers', 'login', 'feeling', 'quake', 'meal', 'reading']);
	});

	// 2026-11-26 利用者の指摘：予定が無いときは「今日はまっさら。」を Today's Plan の見出しの右に1行で出す（下の段に置かない）
	test('an empty Today\'s Plan card says 今日はまっさら。 on the heading line', async () => {
		const host = shellHost();
		const root = await mountInShell(baseProps({ layout: 'mobile', events: [] }), host);
		const title = [...root.querySelectorAll('h2')].find(h2 => h2.textContent?.startsWith('Today\'s Plan'))!;
		const head = title.parentElement!;
		expect(head.querySelector('[data-plan-empty-text]')?.textContent).toBe('今日はまっさら。');
		expect(title.nextElementSibling?.hasAttribute('data-plan-empty-text')).toBe(true);
		const card = head.parentElement!;
		expect(card.hasAttribute('data-plan-empty')).toBe(true);
		expect([...card.children].filter(child => child !== head && child.textContent?.includes('今日はまっさら。'))).toHaveLength(0);
	});

	test('shows the dog for empty ToDo, Meal and Next Task, and the Meal ＋ opens the meal record', async () => {
		const host = shellHost();
		const root = await mountInShell(baseProps({ todos: [], meals: [], events: [] }), host);
		expect(text(root, '[data-home-empty]')).toEqual(['Nothing to do', 'Nothing eaten yet']);
		expect(root.querySelector('[data-home-empty] .ti-dog')).not.toBeNull();
		// 旗鯖fork(2026-11-19 利用者の指示): Next Task に予定が無いときは、文字の代わりに走り回る犬（読み上げは「次の予定はありません」）
		expect(root.textContent).not.toContain('Nothing next');
		expect(root.querySelector('[data-next-dog]')?.getAttribute('aria-label')).toBe('次の予定はありません');
		button(root, 'ごはんを記録する').click();
		expect(host.home.create).toHaveBeenCalledWith('hatask', 'meal');
	});

	// 2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md：PC の犬を押すと隠しゲームの遊び場を開く。スマホの犬は押しても何も起きない
	test('the PC dog opens the hidden dog game on its own home; the phone dog does not', async () => {
		vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: fine'), media: query, addEventListener() {}, removeEventListener() {} }));
		// このファイルは動きを切った設定（animation: false）で動かしているので、この試験だけ動きありにする（切っていると犬は「また今度ね」）
		const settings = (await import('@/preferences.js')).prefer.s as { animation: boolean };
		const animationBefore = settings.animation;
		settings.animation = true;
		try {
			osMocks.popup.mockClear();
			const root = await mountInShell(baseProps({ events: [] }), shellHost());
			const dog = root.querySelector<HTMLElement>('[data-next-dog]')!;
			dog.click();
			expect(osMocks.popup).toHaveBeenCalledTimes(1);
			expect(osMocks.popup).toHaveBeenCalledWith(HataskDogGame, expect.objectContaining({ home: dog.closest('.hg-new-home'), origin: { x: expect.any(Number), y: expect.any(Number) } }), expect.objectContaining({ closed: expect.any(Function) }));
			osMocks.popup.mockClear();
			const phone = await mountInShell(baseProps({ layout: 'mobile', events: [] }), shellHost());
			phone.querySelector<HTMLElement>('[data-shell-mobile] [data-next-dog]')!.click();
			expect(osMocks.popup).not.toHaveBeenCalled();
		} finally {
			settings.animation = animationBefore;
			vi.unstubAllGlobals();
		}
	});

	test('the phone Today also shows the dog, the widgets and hides cards', async () => {
		const layout = ref({ ...defaultHataskHomeLayout(), hidden: ['flowers'] as HataskHomeCardId[] });
		const host = { ...shellHost(), homeLayout: layout, saveHomeLayout: vi.fn(async () => {}) };
		const root = await mountInShell(baseProps({ layout: 'mobile', todos: [], moods: [], events: [] }), host as never);
		const stack = root.querySelector<HTMLElement>('[data-shell-mobile]')!;
		expect(text(stack, '[data-home-empty]')).toEqual(['Nothing felt yet', 'Nothing to do']);
		expect(stack.querySelector('[data-next-dog]')).not.toBeNull();
		expect(stack.querySelector('[data-home-widgets]')?.getAttribute('data-widgets')).toBe('digitalClock,memo');
		expect(text(stack, 'h2')).not.toContain('Flowers');
		expect(stack.querySelector('[data-home-extra="reading"]')).not.toBeNull(); // 組の片方（Hatady）は残る
	});

	test('the Focus gear changes the length and a finished focus asks to record it in Hatady', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
		vi.setSystemTime(now);
		const host = shellHost();
		const root = await mountInShell(baseProps(), host);
		const focus = root.querySelector<HTMLElement>('section[aria-label="今日の時間割"]')!;
		expect(focus.querySelector('[aria-label="集中する時間"]')).toBeNull();
		button(focus, '集中と休憩の時間を変える').click();
		await flush();
		button(focus, '15分').click();
		await flush();
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('15:00');
		button(focus, 'Start').click();
		await flush();
		expect(button(focus, '25分').disabled).toBe(true); // 動いているあいだは変えられない
		expect(button(focus.querySelector('[aria-label="休憩する時間"]')!, '10分').disabled).toBe(true); // 休憩の時間も同じ
		vi.advanceTimersByTime(15 * 60_000 + 1_000);
		await flush();
		expect(focus.textContent).toContain('15分の集中、おつかれさま。');
		button(focus, '記録する').click();
		await flush();
		expect(host.home.create).toHaveBeenCalledWith('hatady', 'activity');
		expect(focus.textContent).not.toContain('おつかれさま');
	});

	test('集中が動いている間、残り時間は 1 秒ごとに進むが、ホーム全体は描き直さない', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
		vi.setSystemTime(now);
		const root = await mountInShell(baseProps(), shellHost());
		const focus = root.querySelector<HTMLElement>('section[aria-label="今日の時間割"]')!;
		button(focus, 'Start').click();
		await flush();
		homeUpdates = 0;
		for (let second = 0; second < 60; second++) { vi.advanceTimersByTime(1_000); await flush(); }
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('24:00');
		expect(homeUpdates).toBe(0);
	});

	test('集中は、画面が隠れている間に終わっても記録を聞く', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
		vi.setSystemTime(now);
		const root = await mountInShell(baseProps(), shellHost());
		const focus = root.querySelector<HTMLElement>('section[aria-label="今日の時間割"]')!;
		button(focus, 'Start').click();
		await flush();
		vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(true);
		window.document.dispatchEvent(new Event('visibilitychange'));
		await flush();
		vi.advanceTimersByTime(24 * 60_000);
		await flush();
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('25:00');
		expect(focus.textContent).not.toContain('おつかれさま');
		vi.advanceTimersByTime(60_000);
		await flush();
		expect(focus.textContent).toContain('25分の集中、おつかれさま。');
	});

	// 旗鯖fork(2026-11-28 利用者の指示): 休憩する時間も歯車で選べる。集中の時間と同じ記録（端末ごと）に残る
	test('the Focus gear also changes the break length and keeps it in the same saved timer', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
		vi.setSystemTime(now);
		const root = await mountInShell(baseProps(), shellHost());
		const focus = root.querySelector<HTMLElement>('section[aria-label="今日の時間割"]')!;
		button(focus, '集中と休憩の時間を変える').click();
		await flush();
		const breaks = focus.querySelector<HTMLElement>('[aria-label="休憩する時間"]')!;
		expect(text(breaks, 'button')).toEqual(['5分', '10分', '15分', '20分']);
		expect(button(breaks, '5分').getAttribute('aria-pressed')).toBe('true'); // 既定は5分
		button(breaks, '10分').click();
		await flush();
		expect(button(breaks, '10分').getAttribute('aria-pressed')).toBe('true');
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('25:00'); // 集中を見ているあいだ、表示はそのまま
		expect(readHatagoesFocusTimer('me', Date.now()).durationsMinutes).toEqual({ focus: 25, break: 10 });
		button(focus, '休憩').click();
		await flush();
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('10:00');
		// 集中の時間を変えても、休憩の時間は残る
		button(focus, '45分').click();
		await flush();
		expect(readHatagoesFocusTimer('me', Date.now()).durationsMinutes).toEqual({ focus: 45, break: 10 });
		// 止めているあいだに変えると、いまの回はそのままで、次の回から（集中の時間と同じ）
		button(focus, 'Start').click();
		await flush();
		vi.advanceTimersByTime(60_000);
		await flush();
		button(focus, 'Pause').click();
		await flush();
		button(breaks, '20分').click();
		await flush();
		expect(focus.querySelector('[role="timer"]')?.textContent).toBe('09:00');
		expect(readHatagoesFocusTimer('me', Date.now()).durationsMinutes.break).toBe(20);
	});
});

describe('Hatask new home (PC)', () => {
	test('four columns like the canvas, painted with the new theme', async () => {
		const root = await mount(baseProps());
		expect(root.querySelector('.hg-new-home')?.hasAttribute('data-fit')).toBe(false);
		expect([...root.querySelectorAll('section[aria-label]')].map(el => el.getAttribute('aria-label'))).toEqual(['Today', '今日の時間割', 'Hatask ToDo', 'きろく']);
		const style = root.querySelector<HTMLElement>('.hg-new-home')!.getAttribute('style') ?? '';
		expect(style).toContain('--hl-bg: #0E1117');
		expect(style).toContain('--hl-accent: #F28C9E');
		expect(root.textContent).toContain('11.15');
		expect(root.textContent).toContain('SUN');
		expect(root.textContent).toContain('15:30 歯医者');
		expect(root.textContent).toContain('1h 29m');
		expect(text(root, 'h2')).toEqual(expect.arrayContaining(['November', 'This Week', "Today's Plan2", 'Invitations1', 'Focus', 'Hatask ToDo2', 'Now Feeling', 'Flowers', 'Meal1']));
		// 2026-11-27：日付カードの背景はバナー画像ではなく、草原か季節の木。暗いテーマ（night）はいつも季節の木
		expect(root.querySelector('img[src="https://example.invalid/banner.webp"]')).toBeNull();
		expect(root.querySelector('section[aria-label="Today"] [data-seasonal-tree]')).not.toBeNull();
		expect(root.querySelector('[data-today-meadow]')).toBeNull();
		expect(root.querySelector('[role="timer"]')?.textContent).toBe('25:00');
	});

	// 旗鯖fork(2026-11-27 利用者の指示): 明るいテーマでは、草原と季節の木を日替わりで出す
	test('the date card shows the meadow or the seasonal tree by the day, the meadow only on light themes', async () => {
		const day = (offset: number) => new Date(2026, 10, 15 + offset, 14, 1);
		const offsets = Array.from({ length: 30 }, (_, i) => i);
		const meadowDay = day(offsets.find(i => hataTodayBackdrop(day(i), true) === 'meadow')!);
		const treeDay = day(offsets.find(i => hataTodayBackdrop(day(i), true) === 'tree')!);
		const props = baseProps({ theme: 'sprout', now: meadowDay });
		const root = await mount(props);
		const card = root.querySelector('section[aria-label="Today"]')!;
		expect(card.querySelector('[data-today-meadow]')).not.toBeNull();
		expect(card.querySelector('[data-seasonal-tree]')).toBeNull();
		props.now = treeDay;
		await flush();
		expect(card.querySelector('[data-today-meadow]')).toBeNull();
		expect(card.querySelector('[data-seasonal-tree]')).not.toBeNull();
		// 草原の日でも、暗いテーマなら季節の木
		props.now = meadowDay;
		props.theme = 'firefly';
		await flush();
		expect(card.querySelector('[data-today-meadow]')).toBeNull();
		expect(card.querySelector('[data-seasonal-tree]')).not.toBeNull();
	});

	test('the date card offers the ＋ when nothing is planned', async () => {
		const props = baseProps({ events: [] });
		const root = await mount(props);
		expect(root.textContent).toContain('今日はまっさら。');
		button(root, '予定を入れる').click();
		expect(props.actions.createEvent).toHaveBeenCalled();
	});

	test("Today's Plan places the next event and the line for now", async () => {
		const root = await mount(baseProps());
		const items = [...root.querySelectorAll<HTMLElement>('[data-state]')];
		expect(items.map(el => [el.textContent, el.dataset.state, el.style.top])).toEqual([['09:00朝のさんぽ', 'past', '406px'], ['15:30歯医者', 'next', '692px']]);
		expect(root.querySelector('[aria-label="いま 14:01"]')).not.toBeNull();
	});

	test('the month moves and a day opens the calendar there', async () => {
		const props = baseProps();
		const root = await mount(props);
		const days = [...root.querySelectorAll<HTMLButtonElement>('button[aria-label$="を開く"]')];
		expect(days).toHaveLength(42);
		expect(root.querySelector('[aria-current="date"]')?.getAttribute('aria-label')).toBe('2026-11-15を開く');
		days.find(el => el.getAttribute('aria-label') === '2026-11-20を開く')!.click();
		expect(props.actions.openDate).toHaveBeenCalledWith('2026-11-20');
		button(root, '次の月').click();
		await flush();
		expect(text(root, 'h2')).toContain('December');
	});

	test('apps switch between Hatask App and Hataskey App, with counts only when they are known', async () => {
		const props = baseProps();
		const root = await mount(props);
		const labels = () => [...root.querySelectorAll('[data-feature]')].map(icon => icon.closest('button')!.textContent?.trim());
		expect(labels()).toEqual(['2カレンダー', '2ToDo', 'きもち', '1ごはん', 'NEWレシピ', 'おはな', 'ランキング', 'おみくじ', '見た目']);
		expect(root.querySelector('[data-feature="settings"]')?.getAttribute('data-mode')).toBe('theme');
		button(root, 'Hataskey App').click();
		await flush();
		expect(labels()).toEqual(['3HataFeed', 'Hatady', 'HATAlyze', 'HataSideStudio', '地震・津波', '更新内容']);
		button(root, 'HATAlyze').click();
		expect(props.actions.openApp).toHaveBeenCalledWith('analyze');
		props.countsKnown = false;
		await flush();
		expect(labels()[0]).toBe('HataFeed');
		props.tools = ['hatady'];
		await flush();
		expect(labels()).toEqual(['Hatady']);
	});

	test('ToDo: sections, folders, quick add, and completing with N件完了［復元］', async () => {
		const props = baseProps();
		const root = await mount(props);
		expect(text(root, '[aria-expanded]')).toEqual(['TODAY1', 'UPCOMING1', 'DONE0']);
		expect(root.querySelector('[aria-label="大事"]')).not.toBeNull();
		expect(root.textContent).toContain('1/3');
		expect(root.querySelector('[aria-label="今日のToDo 1件のうち0件完了"]')).not.toBeNull();

		button(root, 'しごと1').click();
		await flush();
		const input = root.querySelector<HTMLInputElement>('#htn-new-todo')!;
		input.value = '牛乳を買う';
		input.dispatchEvent(new Event('input'));
		await flush();
		input.form!.dispatchEvent(new Event('submit'));
		await flush();
		expect(props.actions.addTodo).toHaveBeenCalledWith('牛乳を買う', 'work');
		expect(input.value).toBe('');

		button(root, 'すべて2').click();
		await flush();
		root.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label="年賀状の住所を確認する"]')!.click();
		await flush();
		expect(props.actions.completeTodo).toHaveBeenCalledWith('t1', true);
		props.todos = props.todos.map(todo => todo.id === 't1' ? { ...todo, done: true, doneAt: new Date(2026, 10, 15, 14, 1).toISOString() } : todo);
		props.undoCount = 1;
		await flush();
		expect(root.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, '')).toBe('1件完了復元');
		button(root, '復元').click();
		await flush();
		expect(props.actions.undo).toHaveBeenCalled();
	});

	test('ToDo: recurring tasks can be skipped and undone from the home card', async () => {
		const props = baseProps({
			todos: [
				{ id: 't1', text: '毎日のストレッチ', done: false, due: '2026-11-14', folder: 'life', recurrence: { frequency: 'daily' } },
				{ id: 't2', text: '単発タスク', done: false, due: today, folder: 'work', recurrence: { frequency: 'none' } },
			] as HtnTodo[],
		});
		const root = await mount(props);
		const skipBtn = root.querySelector<HTMLButtonElement>('[aria-label="「毎日のストレッチ」をスキップ"]');
		expect(skipBtn).not.toBeNull();
		expect(root.querySelector('[aria-label="「単発タスク」をスキップ"]')).toBeNull();

		skipBtn!.click();
		await flush();
		expect(props.actions.skipTodo).toHaveBeenCalledWith('t1');

		props.todos = props.todos.map(todo => todo.id === 't1' ? { ...todo, due: today } : todo);
		props.skipUndoCount = 1;
		await flush();
		expect(root.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, '')).toBe('1件スキップ復元');
		button(root, '復元').click();
		await flush();
		expect(props.actions.undoSkip).toHaveBeenCalled();
	});

	test('a failed quick add keeps what was typed', async () => {
		const props = baseProps();
		vi.mocked(props.actions.addTodo).mockRejectedValueOnce(new Error('nope'));
		const root = await mount(props);
		const input = root.querySelector<HTMLInputElement>('#htn-new-todo')!;
		input.value = '牛乳を買う';
		input.dispatchEvent(new Event('input'));
		input.form!.dispatchEvent(new Event('submit'));
		await flush();
		expect(input.value).toBe('牛乳を買う');
	});

	test('Invitations: answering shows Thanks! and then the row leaves; a failed answer stays', async () => {
		vi.useFakeTimers();
		const props = baseProps();
		const root = await mount(props);
		vi.mocked(props.actions.answerRsvp).mockRejectedValueOnce(new Error('nope'));
		button(root, '行く').click();
		await flush();
		expect(root.textContent).not.toContain('Thanks!');
		expect(root.textContent).toContain('@minato');

		button(root, '行く').click();
		await flush();
		expect(props.actions.answerRsvp).toHaveBeenLastCalledWith('r1', 'going');
		props.rsvps = [];
		await flush();
		expect(root.textContent).toContain('Thanks!');
		expect(text(root, 'h2')).toContain('Invitations0');
		vi.advanceTimersByTime(1300);
		await flush();
		expect(root.textContent).not.toContain('Thanks!');
		expect(root.textContent).not.toContain('Invitations');
	});

	// 旗鯖fork(2026-11-29 利用者の報告): 返事をした招待が Thanks! のあとにまた出てきて、何を押しても消えなかった。
	// 親（hatask.vue）の一覧は、自分が主催の予定を返事のあとも残し、読み直しが終わるまでは前のままになる。
	test('Invitations: an answered invitation does not come back even when the parent keeps it in the list', async () => {
		vi.useFakeTimers();
		const props = baseProps({ rsvps: [
			{ eventId: 'mine', title: '自分が主催のお花見', dateLabel: '12/21 12:00', host: '', myStatus: null },
			{ eventId: 'theirs', title: '旗鯖オフ会・忘年会', dateLabel: '12/20 19:00', host: '@minato', myStatus: null },
		] });
		const root = await mount(props);
		expect(text(root, 'h2')).toContain('Invitations2');
		button(root, '行く').click();
		await flush();
		expect(props.actions.answerRsvp).toHaveBeenLastCalledWith('mine', 'going');
		// 読み直しがまだ終わっていない（親の一覧は前のまま）うちに Thanks! の動きが終わっても、また出てこない
		vi.advanceTimersByTime(1300);
		await flush();
		expect(root.textContent).not.toContain('Thanks!');
		expect(root.textContent).not.toContain('自分が主催のお花見');
		expect(text(root, 'h2')).toContain('Invitations1');
		// 読み直しのあと、自分が主催の予定は「返事済み」として一覧に残る。それでも出さない
		props.rsvps = [{ ...props.rsvps[0], myStatus: 'going' }, props.rsvps[1]] as never;
		await flush();
		expect(root.textContent).not.toContain('自分が主催のお花見');
		expect(root.textContent).toContain('旗鯖オフ会・忘年会'); // 陽性対照：まだ返事をしていない招待は出ている
		expect(text(root, 'h2')).toContain('Invitations1');
	});

	test('Invitations: only invitations that still need an answer are listed, and the card hides when none are left', async () => {
		const root = await mount(baseProps({ rsvps: [{ eventId: 'mine', title: '自分が主催のお花見', dateLabel: '12/21 12:00', host: '', myStatus: 'going' }] }));
		expect(root.textContent).not.toContain('Invitations');
		expect(root.textContent).not.toContain('自分が主催のお花見');
	});

	test('Now Feeling records the face with the note, and shows today’s mood', async () => {
		const props = baseProps();
		const root = await mount(props);
		expect(root.querySelector('[aria-label="きもちをいいで記録"]')?.getAttribute('aria-pressed')).toBe('true');
		const note = root.querySelector<HTMLInputElement>('#htn-mood-note')!;
		note.value = 'ねむい';
		note.dispatchEvent(new Event('input'));
		await flush();
		button(root, 'きもちをふつうで記録').click();
		await flush();
		expect(props.actions.recordMood).toHaveBeenCalledWith(3, 'ねむい');
		expect(note.value).toBe('');
		expect(text(root, '[title$="記録なし"]')).toHaveLength(6);
	});

	test('Flowers, the quake band, Meal and the follower recipe', async () => {
		const props = baseProps();
		const root = await mount(props);
		expect(root.textContent).toContain('ススキ');
		expect(root.querySelector('[title="花しずく"]')?.textContent).toBe('14');
		expect(root.querySelector('[title="咲かせた花"]')?.textContent).toBe('23');
		// 旗鯖fork: 咲ききった（100%）花は水やりの代わりに Harvest。おはなの画面へ
		expect([...root.querySelectorAll('button')].some(el => el.textContent?.trim() === 'Water')).toBe(false);
		button(root, 'Harvest').click();
		expect(props.actions.navigate).toHaveBeenCalledWith('garden');
		button(root, '地震・津波の情報をひらく').click();
		expect(props.actions.openEarthquake).toHaveBeenCalled();
		expect(root.textContent).toContain('千葉県北西部 M3.8');
		expect(text(root, 'button[aria-pressed]').filter(value => /^(Morning|Noon|Night)/.test(value ?? ''))).toEqual(['Morningおにぎり', 'Noonのこす', 'Nightのこす']);
		button(root, 'Noonのこす').click();
		expect(props.actions.recordMeal).toHaveBeenCalledWith('lunch');
		expect(api).toHaveBeenCalledWith('hatask/recipes/list', { scope: 'shared', sort: 'recent', limit: 30 });
		const recipe = [...root.querySelectorAll('button')].find(el => el.textContent?.includes("TODAY'S RECIPE"))!;
		expect(recipe.textContent?.replace(/\s+/g, '')).toBe("TODAY'SRECIPE白菜と豚の重ね蒸し15min");
		recipe.click();
		expect(props.actions.openRecipe).toHaveBeenCalledWith('rc1');
	});

	test('no quake, no band; no recipe, no recipe card', async () => {
		api.mockResolvedValue({ items: [] });
		const root = await mount(baseProps({ quakes: [] }));
		expect(root.querySelector('[aria-label="地震・津波の情報をひらく"]')).toBeNull();
		expect(root.textContent).not.toContain("TODAY'S RECIPE");
	});

	test('Focus uses the same saved timer as HataGoes', async () => {
		const root = await mount(baseProps());
		button(root, 'Start').click();
		await flush();
		expect(button(root, 'Pause')).toBeTruthy();
		expect(JSON.parse(device.get('hatagoes:state:me:focus-timer')!)).toMatchObject({ mode: 'focus', status: 'running' });
		button(root, '休憩').click();
		await flush();
		expect(root.querySelector('[role="timer"]')?.textContent).toBe('05:00');
		expect(button(root, 'Start')).toBeTruthy();
	});
});

describe('Hatask new home (phone)', () => {
	test('one column in the canvas order, without the PC-only cards', async () => {
		const root = await mount(baseProps({ layout: 'mobile' }));
		expect(text(root, 'h2')).toEqual(['Next Task', 'Invitations1', 'Hatask App', 'Hatask ToDo2', 'Now Feeling', 'Flowers', 'Meal', 'Hataskey App6']);
		expect(root.querySelector('[aria-label="今週"]')).not.toBeNull();
		expect(root.querySelector('[aria-label="地震・津波の情報をひらく"]')).not.toBeNull();
		expect(root.querySelector('[role="timer"]')).toBeNull();
		expect(root.querySelector('#htn-new-todo')).toBeNull();
		expect(root.querySelector('#htn-mood-note')).toBeNull();
		expect(api).not.toHaveBeenCalled();
	});

	test('the week strip opens a day; the list keeps what was just finished until the undo is gone', async () => {
		const props = baseProps({ layout: 'mobile' });
		const root = await mount(props);
		root.querySelector<HTMLButtonElement>('[aria-current="date"]')!.click();
		expect(props.actions.openDate).toHaveBeenCalledWith(today);
		root.querySelector<HTMLButtonElement>('[role="checkbox"][aria-label="年賀状の住所を確認する"]')!.click();
		await flush();
		props.todos = props.todos.map(todo => todo.id === 't1' ? { ...todo, done: true, doneAt: new Date(2026, 10, 15, 14, 1).toISOString() } : todo);
		props.undoCount = 1;
		await flush();
		expect(root.querySelector('[role="checkbox"][aria-label="年賀状の住所を確認する"]')?.getAttribute('aria-checked')).toBe('true');
		props.undoCount = 0;
		props.todos = props.todos.map(todo => ({ ...todo, doneAt: new Date(2026, 10, 14).toISOString() }));
		await flush();
		expect(root.querySelector('[role="checkbox"][aria-label="年賀状の住所を確認する"]')).toBeNull();
	});

	test('meals show — until recorded, and the mood is recorded without a note', async () => {
		const props = baseProps({ layout: 'mobile' });
		const root = await mount(props);
		expect(text(root, 'button[aria-pressed]').filter(value => /^(Morning|Noon|Night)/.test(value ?? ''))).toEqual(['Morningおにぎり', 'Noon—', 'Night—']);
		button(root, 'きもちをとてもいいで記録').click();
		await flush();
		expect(props.actions.recordMood).toHaveBeenCalledWith(5, '');
	});
});

// 利用者の指摘（前からあったこと）：日付カードの点は右上の空き（HatagoesTodayWindow の --hgt-slot-dots-right）へ上げる。
// マスコットの丸があるときはその左に、丸を省く細い列では端に置く
describe('Hatask new home date card dots', () => {
	test('dots clear the mascot ring', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatask/HataskNewHome.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		const rooms = [...style.matchAll(/\.window:has\(\.ring\) \{ --hgt-slot-dots-right: ([^;]+); \}/g)].map(match => match[1]);
		// 丸の大きさ（62px・5 列で 46px）と、丸を省く列（1180px 以下）の 3 つ
		expect([...rooms].sort()).toEqual(['12px', 'calc(12px + 46px + 8px)', 'calc(16px + 62px + 8px)']);
		const ringSizes = [...style.matchAll(/\.ring \{[^}]*?width: (\d+)px;/g)].map(match => match[1]);
		expect(ringSizes).toContain('62');
		expect(ringSizes).toContain('46');
	});
});
