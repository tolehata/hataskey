/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-28): 見本の中身（今の Hatask を本物の部品で描く）は WelcomeLookMock.test.ts で確かめる。
// ここは見本のまわり（見出し・説明・特徴・戻る）と、見出しの文字の動きを確かめる。見本は差し替えて、開いた画面だけを伝える。
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeAppPage from './WelcomeAppPage.vue';
import WelcomeAppMark from './WelcomeAppMark.vue';
import type { WelcomeAppId } from './welcome-app-page.js';

const mock = vi.hoisted(() => ({ props: [] as Record<string, unknown>[], emitView: null as null | ((view: string) => void), emitBack: null as null | (() => void) }));
vi.mock('./WelcomeLookMock.vue', async () => {
	const { defineComponent: define, h: render } = await import('vue');
	return {
		default: define({
			props: ['app', 'lang', 'dark', 'motion'],
			emits: ['view', 'back'],
			setup(props, { emit }) {
				mock.emitView = view => emit('view', view);
				mock.emitBack = () => emit('back');
				return () => { mock.props.push({ ...props }); return render('div', { 'data-stub': 'welcome-look-mock' }); };
			},
		}),
	};
});

type Effect = { element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
const effects: Effect[] = [];
const cleanups: (() => void)[] = [];
const observers: TestResizeObserver[] = [];
let animateDescriptor: PropertyDescriptor | undefined;

class TestResizeObserver implements ResizeObserver {
	private elements: Element[] = [];
	observe(target: Element) { this.elements.push(target); }
	unobserve = vi.fn();
	disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure(width: number) {
		const element = this.elements[0];
		if (!element) throw new Error('The preview must observe its stage.');
		Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
		this.callback([], this);
	}
}

beforeEach(() => {
	effects.length = 0;
	observers.length = 0;
	mock.props.length = 0;
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
		const cancel = vi.fn();
		effects.push({ element: this, frames, options, cancel });
		return { cancel, finished: new Promise(() => {}) };
	} });
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function mount(props: { app?: WelcomeAppId; active?: boolean; motion?: boolean; dark?: boolean; lang?: 'ja' | 'en' } = {}, width = 1100) {
	const state = reactive({ app: 'hatask' as WelcomeAppId, active: true, motion: false, dark: false, lang: 'ja' as 'ja' | 'en', ...props });
	const back = vi.fn();
	const element = window.document.createElement('div');
	window.document.body.append(element);
	const app = createApp(defineComponent({ setup: () => () => h(WelcomeAppPage, { ...state, onBack: back }) }));
	app.mount(element);
	const observer = observers.at(-1)!;
	observer.measure(width);
	let disposed = false;
	const unmount = () => { if (!disposed) { disposed = true; app.unmount(); element.remove(); } };
	cleanups.push(unmount);
	return { element, state, back, observer, unmount };
}

async function flush() {
	await nextTick();
	await nextTick();
}

const heading = (element: HTMLElement) => element.querySelector<HTMLHeadingElement>('h2[data-title-motion]')!;
const features = (element: HTMLElement) => [...element.querySelectorAll('.previewFeatures strong')].map(item => item.textContent);

describe('Welcome app preview', () => {
	test('passes the app, language, page brightness and motion to the real-parts sample', async () => {
		const { state } = mount({ app: 'hatady', dark: true });
		await flush();
		expect(mock.props.at(-1)).toMatchObject({ app: 'hatady', lang: 'ja', dark: true, motion: false });
		state.app = 'hatafeed';
		state.lang = 'en';
		state.motion = true;
		await flush();
		expect(mock.props.at(-1)).toMatchObject({ app: 'hatafeed', lang: 'en', motion: true });
	});

	test('the copy follows the current apps: merged Hatask home, Hatady v4 and HataFeed v3', async () => {
		const { element, state } = mount();
		await flush();
		expect(heading(element).textContent).toBe('予定も、日々の記録も、アプリへの入口も。ひとつのホームから');
		expect(features(element)).toEqual(['ホーム', '予定とToDo', 'Focus', 'Apps']);
		expect(element.textContent).not.toContain('きょうの記録');
		state.app = 'hatady';
		await flush();
		expect(element.textContent).toContain('v4');
		expect(features(element)).toEqual(['記録状況', 'やれること', '軌跡', 'タイムライン']);
		state.app = 'hatafeed';
		await flush();
		expect(element.textContent).toContain('v3');
		expect(features(element)).toEqual(['対応が必要', 'イシュー', '絵文字申請', 'アクティビティ']);
	});

	test('switching apps inside the sample changes the copy, and Apps has its own explanation', async () => {
		const { element, state } = mount();
		await flush();
		mock.emitView!('apps');
		await flush();
		expect(heading(element).textContent).toBe('Apps から、いつもの画面へ');
		expect(features(element)).toContain('Hataskey App');
		mock.emitView!('hatady');
		await flush();
		expect(heading(element).dataset.titleMotion).toBe('stretch');
		expect(features(element)).toContain('記録状況');
		mock.emitView!('home');
		await flush();
		expect(features(element)).toContain('Focus');
		// 外から別のアプリを選んだら、見本の中の画面の記憶は捨てる
		mock.emitView!('hatafeed');
		state.app = 'hatady';
		await flush();
		expect(features(element)).toContain('記録状況');
	});

	test('back from the page and from the sample both return to the entrance', async () => {
		const { element, back, state } = mount({ lang: 'en' });
		await flush();
		[...element.querySelectorAll('button')].find(item => item.textContent?.includes('Back'))!.click();
		mock.emitBack!();
		expect(back).toHaveBeenCalledTimes(2);
		state.app = 'hatafeed';
		await flush();
		expect(heading(element).textContent).toBe('Watch what you reported get fixed');
	});

	test('the final motion prop reveals the heading, and pausing cancels without hiding text', async () => {
		const { element, state, unmount, observer } = mount({ motion: true, active: false });
		await flush();
		expect(effects).toHaveLength(0);
		expect(element.firstElementChild?.hasAttribute('inert')).toBe(true);
		state.active = true;
		await flush();
		const title = heading(element);
		const characters = [...title.querySelectorAll<HTMLElement>('[data-title-char]')];
		expect(effects.filter(effect => characters.includes(effect.element))).toHaveLength(characters.length);
		const running = effects.slice();
		state.motion = false;
		await flush();
		for (const effect of running) expect(effect.cancel).toHaveBeenCalledOnce();
		expect(title.textContent).toBe(title.getAttribute('aria-label'));
		for (const character of characters) {
			expect(character.style.opacity).not.toBe('0');
			expect(character.style.transform).toBe('');
		}
		state.motion = true;
		await flush();
		const last = effects.at(-1)!;
		unmount();
		expect(last.cancel).toHaveBeenCalledOnce();
		expect(observer.disconnect).toHaveBeenCalledOnce();
	});

	test('all app titles reuse the entrance character poses', async () => {
		const { element } = mount({ motion: true });
		await flush();
		for (const [view, mode, pose] of [
			['home', 'wipe', 'translate3d(0,88px,0) rotate(5deg)'],
			['hatady', 'stretch', 'translate3d(0,26px,0) scale(2.1,.58)'],
			['hatafeed', 'scatter', 'scale(.65)'],
		]) {
			mock.emitView!(view);
			await flush();
			const title = heading(element);
			const characters = [...title.querySelectorAll<HTMLElement>('[data-title-char]')];
			const reveals = effects.filter(effect => characters.includes(effect.element) && effect.cancel.mock.calls.length === 0);
			expect(title.dataset.titleMotion).toBe(mode);
			expect(reveals).toHaveLength(characters.length);
			expect(reveals[0].frames[0].transform).toContain(pose);
			expect(reveals[0].frames[0]).toMatchObject({ opacity: 0, filter: 'blur(5px)' });
			expect(reveals[0].frames.at(-1)).toMatchObject({ opacity: 1, transform: 'none', filter: 'none' });
			expect(reveals[0].options).toMatchObject({ duration: 1400, delay: 60, fill: 'backwards' });
		}
	});

	test('headings and introductions trim only final stops across languages and small layouts', async () => {
		const { element, state, observer } = mount();
		await flush();
		for (const lang of ['ja', 'en'] as const) {
			state.lang = lang;
			for (const app of ['hatask', 'hatady', 'hatafeed'] as const) {
				state.app = app;
				await flush();
				const title = heading(element);
				expect(title.textContent).not.toMatch(/[。.]$/);
				expect(title.nextElementSibling!.textContent).not.toMatch(/[。.]$/);
			}
		}
		state.lang = 'ja';
		state.app = 'hatask';
		await flush();
		expect([...heading(element).children].map(segment => segment.textContent)).toEqual(['予定も、', '日々の記録も、', 'アプリへの入口も。', 'ひとつのホームから']);
		observer.measure(360);
		await flush();
		expect(heading(element).textContent).toBe('予定も記録も、ここから');
		expect(heading(element).nextElementSibling?.textContent).toBe('予定・ToDo・Focus・きもち・おはな');
	});
});

describe('Welcome app marks', () => {
	test.each(['hatask', 'hatady', 'hatafeed'] as const)('%s keeps its vector, wordmark and dark treatment', async appId => {
		const element = window.document.createElement('div');
		const state = reactive({ app: appId, size: 32, showName: true, dark: false });
		const app = createApp(defineComponent({ setup: () => () => h(WelcomeAppMark, state) }));
		app.mount(element);
		cleanups.push(() => app.unmount());
		expect(element.textContent?.toLowerCase()).toBe(appId);
		expect(element.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
		expect(element.querySelectorAll('svg > g')).toHaveLength(1);
		expect(element.querySelector('svg > g')?.children.length).toBeGreaterThan(0);
		state.dark = true;
		await nextTick();
		const wordmark = element.querySelector<HTMLElement>('span[style*="white-space"]')!;
		const white = window.document.createElement('span');
		white.style.color = '#ffffff';
		expect(wordmark.style.color).toBe(white.style.color);
		state.size = 0;
		await nextTick();
		expect(element.querySelector('svg')).toBeNull();
		expect(element.textContent?.toLowerCase()).toBe(appId);
	});
});
