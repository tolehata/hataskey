/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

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
vi.mock('@/utility/mascot-store.js', async () => { const { ref: vueRef } = await import('vue'); return { currentExpression: vueRef(null), expressionDisplayUrl: () => '', loadMascot: vi.fn(async () => {}) }; });
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature', 'size', 'mode'], render(this: { feature: string; mode: string }) { return h('i', { 'data-feature': this.feature, 'data-mode': this.mode }); } } }));
vi.mock('@/components/hatask/HataskFlowerImage.vue', () => ({ default: { render: () => h('i', { 'data-flower': '' }) } }));
import HataskNewHome from './HataskNewHome.vue';
import type { HataskNewHomeActions, HtnTodo } from '@/utility/hatask-new-home.js';

const now = new Date(2026, 10, 15, 14, 1);
const today = '2026-11-15';

function actions(): HataskNewHomeActions & Record<string, ReturnType<typeof vi.fn>> {
	return {
		navigate: vi.fn(), openDate: vi.fn(), openEvent: vi.fn(), createEvent: vi.fn(),
		completeTodo: vi.fn(async () => {}), undo: vi.fn(async () => {}), addTodo: vi.fn(async () => {}),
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
		tools: ['feed', 'hatady', 'analyze', 'studio', 'earthquake', 'intro', 'whatsnew'],
		undoCount: 0,
		...overrides,
	});
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });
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

describe('Hatask new home (PC)', () => {
	test('four columns like the canvas, painted with the new theme', async () => {
		const root = await mount(baseProps());
		expect([...root.querySelectorAll('section[aria-label]')].map(el => el.getAttribute('aria-label'))).toEqual(['Today', '今日の時間割', 'Hatask ToDo', 'きろく']);
		const style = root.querySelector<HTMLElement>('.hg-new-home')!.getAttribute('style') ?? '';
		expect(style).toContain('--hl-bg: #0E1117');
		expect(style).toContain('--hl-accent: #F28C9E');
		expect(root.textContent).toContain('11.15');
		expect(root.textContent).toContain('SUN');
		expect(root.textContent).toContain('15:30 歯医者');
		expect(root.textContent).toContain('1h 29m');
		expect(text(root, 'h2')).toEqual(expect.arrayContaining(['November', 'This Week', "Today's Plan2", 'Invitations1', 'Focus', 'Hatask ToDo2', 'Now Feeling', 'Flowers', 'Meal1']));
		expect(root.querySelector<HTMLImageElement>('img')?.getAttribute('src')).toBe('https://example.invalid/banner.webp');
		expect(root.querySelector('[role="timer"]')?.textContent).toBe('25:00');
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
		expect(labels()).toEqual(['2カレンダー', '2ToDo', 'きもち', '1ごはん', 'NEWレシピ', 'おはな', 'ランキング', '見た目']);
		expect(root.querySelector('[data-feature="settings"]')?.getAttribute('data-mode')).toBe('theme');
		button(root, 'Hataskey App').click();
		await flush();
		expect(labels()).toEqual(['3HataFeed', 'Hatady', 'HATAlyze', 'HataSideStudio', '地震・津波', 'HataIntro', '更新内容']);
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
		expect(text(root, 'h2')).toEqual(['Next Task', 'Invitations1', 'Hatask App', 'Hatask ToDo2', 'Now Feeling', 'Flowers', 'Meal', 'Hataskey App7']);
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
