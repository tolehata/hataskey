/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-28): ログイン画面のアプリ紹介の見本（WelcomeLookMock）。
// 本物の部品（Hatask のホーム・Apps・Hatady・HataFeed）は差し替えて、どの画面で何を渡しているかと、見本の中だけで変わることを確かめる。
// 見た目（本物の部品の描画）は内蔵ブラウザで確かめる。
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HataskNewHomeActions, HtnTodo } from '@/utility/hatask-new-home.js';
import WelcomeLookMock from './WelcomeLookMock.vue';
import type { WelcomeAppId } from './welcome-app-page.js';

const io = vi.hoisted(() => ({ api: vi.fn(async () => { throw new Error('The welcome sample must not call the API'); }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: io.api }));
vi.mock('@/i18n.js', () => {
	const deep = (path: string): unknown => new Proxy(() => path, {
		get: (_, key) => key === Symbol.toPrimitive ? () => path : typeof key === 'symbol' ? undefined : deep(`${path}.${String(key)}`),
		apply: () => path,
	});
	return { i18n: { ts: deep('ts'), tsx: deep('tsx') } };
});

type Seen = { name: string; props: Record<string, unknown>; host: unknown };
const seen = vi.hoisted(() => [] as Seen[]);

function stub(name: string) {
	return async () => {
		const vue = await import('vue');
		const context = await import('@/utility/hatagoes-context.js');
		return {
			default: vue.defineComponent({
				name,
				inheritAttrs: false,
				setup(_, { attrs, slots }) {
					const host = vue.inject(context.HATA_GOES_HOST, null);
					return () => { seen.push({ name, props: { ...attrs }, host }); return vue.h('div', { 'data-stub': name }, slots.timeline?.() ?? slots.default?.()); };
				},
			}),
		};
	};
}

vi.mock('@/components/hatask/HataskNewHome.vue', stub('HataskNewHome'));
vi.mock('@/components/hatagoes/HatagoesAppsView.vue', stub('HatagoesAppsView'));
vi.mock('@/components/hatady/HatadyLookHome.vue', stub('HatadyLookHome'));
vi.mock('@/components/hatady/HatadyLookFeedColumn.vue', stub('HatadyLookFeedColumn'));
vi.mock('@/components/hatafeed/HataFeedLookHome.vue', stub('HataFeedLookHome'));

const cleanups: (() => void)[] = [];
const observers: TestResizeObserver[] = [];

class TestResizeObserver implements ResizeObserver {
	private elements: Element[] = [];
	observe(target: Element) { this.elements.push(target); }
	unobserve = vi.fn();
	disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure(width: number, height: number) {
		const element = this.elements[0];
		if (!element) throw new Error('The sample must observe its frame.');
		Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
		Object.defineProperty(element, 'clientHeight', { configurable: true, value: height });
		this.callback([], this);
	}
}

beforeEach(() => {
	seen.length = 0;
	observers.length = 0;
	io.api.mockClear();
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.unstubAllGlobals();
});

async function mount(props: { app?: WelcomeAppId; dark?: boolean; lang?: 'ja' | 'en' } = {}, width = 1100, height = 640) {
	const state = reactive({ app: 'hatask' as WelcomeAppId, dark: false, lang: 'ja' as 'ja' | 'en', ...props });
	const back = vi.fn();
	const views: string[] = [];
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeLookMock, { ...state, motion: false, onBack: back, onView: (view: string) => views.push(view) }) }));
	app.mount(element);
	const observer = observers.at(-1)!;
	observer.measure(width, height);
	await flush();
	cleanups.push(() => { app.unmount(); element.remove(); });
	return { element, state, back, views, observer };
}

async function flush() { await nextTick(); await nextTick(); }

const last = (name: string) => seen.filter(item => item.name === name).at(-1);
const view = (element: HTMLElement) => element.querySelector('[data-welcome-view]')?.getAttribute('data-welcome-view');

function headerButton(element: HTMLElement, label: string): HTMLButtonElement {
	const found = [...element.querySelectorAll<HTMLButtonElement>('header button, nav button')].find(item => item.getAttribute('aria-label') === label);
	if (!found) throw new Error(`No sample button: ${label}`);
	return found;
}

describe('Welcome sample of the current Hatask', () => {
	test('each app opens its real component with sample data, and the shell switches apps without leaving the page', async () => {
		const { element, views } = await mount();
		expect(view(element)).toBe('home');
		expect(last('HataskNewHome')?.props).toMatchObject({ layout: 'desktop', countsKnown: true });
		expect(headerButton(element, 'Hatask').getAttribute('aria-current')).toBe('page');

		headerButton(element, 'Apps').click();
		await flush();
		expect(view(element)).toBe('apps');
		expect((last('HatagoesAppsView')?.props.hataskApps as unknown[]).length).toBeGreaterThan(0);

		headerButton(element, 'Hatady').click();
		await flush();
		expect(view(element)).toBe('hatady');
		const hatady = last('HatadyLookHome')!.props;
		expect(hatady.active).toBe(false);
		expect(hatady.preview).toMatchObject({ books: expect.any(Array), goals: expect.any(Array), activities: expect.any(Array) });
		expect((last('HatadyLookFeedColumn')?.props.activities as unknown[]).length).toBeGreaterThan(0);

		// Hatady の見出しは融合型のナビ。ほかのアプリ（Hatask・HataFeed）へ切り替えられる
		headerButton(element, 'HataFeed').click();
		await flush();
		expect(view(element)).toBe('hatafeed');
		const feed = last('HataFeedLookHome')!.props;
		expect(feed).toMatchObject({ isStaff: false, active: false, arrangement: 'wide' });
		expect(feed.preview).toMatchObject({ notifications: expect.any(Array), issues: expect.any(Array), trail: expect.any(Array) });
		expect(element.textContent).toContain('Hataskey');

		headerButton(element, 'Hatask').click();
		await flush();
		expect(view(element)).toBe('home');
		expect(views).toEqual(['apps', 'hatady', 'hatafeed', 'home']);
		expect(io.api).not.toHaveBeenCalled();
	});

	test('the home is drawn as the in-shell home without the cards that would talk to the server', async () => {
		await mount();
		const host = last('HataskNewHome')!.host as { active: { value: boolean }; homeLayout: { value: { columns: string[]; hidden: string[]; widgets: string[] } } };
		expect(host.active.value).toBe(false);
		expect(host.homeLayout.value.columns).toEqual(['today', 'plan', 'todo', 'kiroku']);
		expect(host.homeLayout.value.hidden).toEqual(expect.arrayContaining(['feed', 'support', 'login', 'reading', 'notices', 'timeline']));
		expect(host.homeLayout.value.widgets).toEqual([]);
	});

	test('home actions change only the sample: to-dos, mood, meals and watering', async () => {
		await mount();
		const props = () => last('HataskNewHome')!.props;
		const actions = props().actions as HataskNewHomeActions;
		const open = (props().todos as HtnTodo[]).find(todo => !todo.done)!;
		await actions.completeTodo(open.id, true);
		await flush();
		expect((props().todos as HtnTodo[]).find(todo => todo.id === open.id)?.done).toBe(true);
		const moods = (props().moods as unknown[]).length;
		await actions.recordMood(5, '');
		actions.recordMeal('lunch');
		const before = props().flower as { progress: number; drops: number };
		await actions.water();
		await flush();
		expect((props().moods as unknown[]).length).toBe(moods + 1);
		expect((props().meals as { slot?: string }[]).some(meal => meal.slot === 'lunch')).toBe(true);
		expect(props().flower).toMatchObject({ progress: before.progress + 8, drops: before.drops - 1 });
		expect(io.api).not.toHaveBeenCalled();
	});

	test('a narrow frame becomes the phone layout with the bottom navigation', async () => {
		const { element } = await mount({ app: 'hatady' }, 380, 700);
		expect(view(element)).toBe('hatady');
		expect(last('HatadyLookHome')?.props.layout).toBe('mobile');
		// スマホの Hatady はタイムラインの列を出さない（本物と同じ）
		expect(last('HatadyLookFeedColumn')).toBeUndefined();
		headerButton(element, 'Today').click();
		await flush();
		expect(last('HataskNewHome')?.props.layout).toBe('mobile');
		expect(element.textContent).toContain('Timeline');
		headerButton(element, 'HataFeed').click();
		await flush();
		expect(last('HataFeedLookHome')?.props.arrangement).toBe('single');
	});

	test('the theme follows the page until one is picked, and close returns to the entrance', async () => {
		const { element, state, back } = await mount();
		expect(last('HataskNewHome')?.props.theme).toBe('day');
		state.dark = true;
		await flush();
		expect(last('HataskNewHome')?.props.theme).toBe('night');
		headerButton(element, 'テーマ').click();
		await flush();
		const sakura = [...element.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(item => item.textContent?.includes('桜'));
		expect(sakura).toBeDefined();
		sakura!.click();
		await flush();
		expect(last('HataskNewHome')?.props.theme).toBe('sakura');
		state.dark = false;
		await flush();
		expect(last('HataskNewHome')?.props.theme).toBe('sakura');
		headerButton(element, '見本を閉じる').click();
		expect(back).toHaveBeenCalledOnce();
	});

	test('choosing another app from outside resets the sample to that app', async () => {
		const { element, state } = await mount();
		headerButton(element, 'Apps').click();
		await flush();
		state.app = 'hatafeed';
		await flush();
		expect(view(element)).toBe('hatafeed');
	});
});
