/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeEntrancePanels from './WelcomeEntrancePanels.vue';

const observers: ControlledResizeObserver[] = [];
const scrolls: { element: HTMLElement; left: number; behavior: ScrollBehavior | undefined }[] = [];
const cleanups: (() => void)[] = [];
const frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
let media: EventTarget & { matches: boolean };
let scrollDescriptor: PropertyDescriptor | undefined;

class ControlledResizeObserver implements ResizeObserver {
	readonly targets: Element[] = [];
	readonly disconnect = vi.fn();
	readonly unobserve = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	observe(element: Element) { this.targets.push(element); }
	measure() { this.callback([], this); }
}

beforeEach(() => {
	vi.useFakeTimers();
	observers.length = 0;
	scrolls.length = 0;
	frames.clear();
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
		const id = ++frameId;
		frames.set(id, callback);
		return id;
	});
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
	media = Object.assign(new EventTarget(), { matches: false });
	vi.spyOn(window, 'matchMedia').mockImplementation(() => media as unknown as MediaQueryList);
	vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
	scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
	// Happy DOM has no native scrolling or layout. Control frame timestamps and
	// native swipe positions independently; these tests do not verify browser feel.
	Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
		configurable: true,
		value(this: HTMLElement, options: ScrollToOptions) {
			const left = options.left ?? 0;
			scrolls.push({ element: this, left, behavior: options.behavior });
			if (options.behavior !== 'smooth') this.scrollLeft = left;
		},
	});
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function required<T extends Element>(root: ParentNode, selector: string): T {
	const element = root.querySelector<T>(selector);
	if (!element) throw new Error(`Missing entrance element: ${selector}`);
	return element;
}

async function mount(initial: { modelValue?: 0 | 1; mobile?: boolean; motion?: boolean; lang?: 'ja' | 'en' } = {}) {
	const state = reactive({ modelValue: 0 as 0 | 1, mobile: false, motion: true, lang: 'ja' as 'ja' | 'en', ...initial });
	const changes = vi.fn((value: 0 | 1) => { state.modelValue = value; });
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp(defineComponent({
		setup: () => () => h(WelcomeEntrancePanels, { ...state, 'onUpdate:modelValue': changes }, {
			login: () => h('label', ['ユーザー名', h('input', { value: 'preserved-login' })]),
			apps: () => h('button', 'Hataskey Appsの長い案内'),
		}),
	}));
	app.mount(root);
	const viewport = required<HTMLElement>(root, '[data-entrance-viewport]');
	const login = required<HTMLElement>(root, '[data-entrance-panel="login"]');
	const apps = required<HTMLElement>(root, '[data-entrance-panel="apps"]');
	const observer = observers.find(candidate => candidate.targets.includes(viewport));
	if (!observer) throw new Error('The actual entrance viewport must be observed.');
	let width = 320, loginHeight = 180, appsHeight = 240;
	Object.defineProperty(viewport, 'clientWidth', { configurable: true, get: () => width });
	Object.defineProperty(login, 'offsetHeight', { configurable: true, get: () => loginHeight });
	Object.defineProperty(apps, 'offsetHeight', { configurable: true, get: () => appsHeight });
	const resize = async (nextWidth: number, nextLoginHeight = loginHeight, nextAppsHeight = appsHeight) => {
		width = nextWidth; loginHeight = nextLoginHeight; appsHeight = nextAppsHeight;
		observer.measure();
		await nextTick();
	};
	let disposed = false;
	const unmount = () => {
		if (disposed) return;
		disposed = true; app.unmount(); root.remove();
	};
	cleanups.push(unmount);
	await resize(width);
	return { root, state, changes, viewport, login, apps, observer, resize, unmount };
}

async function settle(viewport: HTMLElement, left: number, event = 'scroll') {
	viewport.scrollLeft = left;
	viewport.dispatchEvent(new Event(event));
	await vi.advanceTimersByTimeAsync(150);
	await nextTick();
}

async function paintFrame(time: number) {
	for (const [id, callback] of [...frames]) {
		frames.delete(id);
		callback(time);
	}
	await nextTick();
}

describe('Welcome entrance panels', () => {
	test('desktop arrow moves to the return side and reverses a timed slide from its displayed position', async () => {
		const { root, state, viewport, login, apps, changes } = await mount();
		const input = required<HTMLInputElement>(login, 'input');
		const arrow = required<HTMLButtonElement>(root, '[data-entrance-arrow]');
		expect(login.inert).toBe(false);
		expect(apps.inert).toBe(true);
		expect(apps.getAttribute('aria-hidden')).toBe('true');
		expect(arrow.getAttribute('aria-label')).toBe('Hataskey Appsを表示');
		arrow.click();
		await nextTick();
		expect(state.modelValue).toBe(1);
		expect(viewport.scrollLeft).toBe(0);
		expect(viewport.style.height).toBe('180px');
		expect(viewport.style.scrollSnapType).toBe('none');
		expect(required<HTMLElement>(root, '[data-welcome-entrance-panels]').getAttribute('data-panel')).toBe('1');
		expect(login.inert).toBe(true);
		expect(apps.inert).toBe(false);
		expect(apps.getAttribute('aria-hidden')).toBe('false');
		expect(arrow.getAttribute('aria-label')).toBe('ログインを表示');
		await paintFrame(0);
		await paintFrame(280);
		expect(viewport.scrollLeft).toBe(160);
		expect(viewport.style.height).toBe('210px');
		await settle(viewport, 160, 'scrollend');
		expect(changes.mock.calls).toEqual([[1]]);
		const cancelledFrame = frames.values().next().value;
		if (!cancelledFrame) throw new Error('The forward slide must still be running at its midpoint.');
		arrow.click();
		await nextTick();
		expect(viewport.scrollLeft).toBe(160);
		expect(viewport.style.height).toBe('210px');
		expect(required<HTMLElement>(root, '[data-welcome-entrance-panels]').getAttribute('data-panel')).toBe('0');
		expect(required<HTMLButtonElement>(root, '[data-entrance-arrow]')).toBe(arrow);
		cancelledFrame(560);
		expect(viewport.scrollLeft).toBe(160);
		await paintFrame(300);
		await paintFrame(580);
		expect(viewport.scrollLeft).toBe(80);
		expect(viewport.style.height).toBe('195px');
		await paintFrame(860);
		expect(viewport.scrollLeft).toBe(0);
		expect(viewport.style.height).toBe('180px');
		expect(viewport.style.scrollSnapType).toBe('');
		expect(frames.size).toBe(0);
		await settle(viewport, 0, 'scrollend');
		expect(changes.mock.calls).toEqual([[1], [0]]);
		expect(required<HTMLInputElement>(login, 'input')).toBe(input);
		expect(input.value).toBe('preserved-login');
		expect(login.inert).toBe(false);
	});

	test('mobile dots and native snapped scrolling synchronize the controlled panel without committing a paused half-swipe', async () => {
		const { root, state, viewport, changes } = await mount({ mobile: true, lang: 'en' });
		expect(root.querySelector('[data-entrance-arrow]')).toBeNull();
		const loginDot = required<HTMLButtonElement>(root, '[data-entrance-dot="0"]');
		const appsDot = required<HTMLButtonElement>(root, '[data-entrance-dot="1"]');
		expect(loginDot.getAttribute('aria-label')).toBe('Show login');
		expect(appsDot.getAttribute('aria-label')).toBe('Show Hataskey Apps');
		appsDot.click();
		await nextTick();
		await paintFrame(0);
		await paintFrame(560);
		await settle(viewport, 320, 'scrollend');
		expect(appsDot.getAttribute('aria-pressed')).toBe('true');
		expect(loginDot.getAttribute('aria-pressed')).toBe('false');
		expect(changes.mock.calls).toEqual([[1]]);
		// 旗鯖fork(2026-11-19): 指が触れたまま途中で止まっているあいだは決めない。離して落ち着いたら近いほうの面（iPhone の小数の位置でも決まる）
		viewport.dispatchEvent(new Event('pointerdown'));
		await settle(viewport, 90);
		expect(state.modelValue).toBe(1);
		viewport.dispatchEvent(new Event('pointerup'));
		await settle(viewport, 0.4);
		expect(state.modelValue).toBe(0);
		expect(loginDot.getAttribute('aria-pressed')).toBe('true');
		expect(changes.mock.calls).toEqual([[1], [0]]);
	});

	test.each(['pointerdown', 'wheel'])('%s hands an unfinished button slide back to native scrolling without cancelling the event', async eventType => {
		const { root, viewport, state } = await mount({ mobile: true });
		required<HTMLButtonElement>(root, '[data-entrance-dot="1"]').click();
		await nextTick();
		await paintFrame(0);
		await paintFrame(280);
		const event = new Event(eventType, { cancelable: true });
		viewport.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(viewport.scrollLeft).toBe(160);
		expect(viewport.style.scrollSnapType).toBe('');
		expect(frames.size).toBe(0);
		if (eventType === 'pointerdown') viewport.dispatchEvent(new Event('pointerup'));
		await settle(viewport, 0);
		expect(state.modelValue).toBe(0);
	});

	test('width changes realign immediately and selected content growth changes height without restarting scrolling', async () => {
		const { root, state, viewport, resize } = await mount({ modelValue: 1 });
		expect(viewport.scrollLeft).toBe(320);
		expect(viewport.style.height).toBe('240px');
		state.modelValue = 0;
		await nextTick();
		await paintFrame(0);
		await paintFrame(280);
		expect(viewport.scrollLeft).toBe(160);
		state.modelValue = 1;
		await nextTick();
		await resize(480, 180, 360);
		expect(scrolls.at(-1)).toMatchObject({ left: 480, behavior: 'instant' });
		expect(viewport.scrollLeft).toBe(480);
		expect(viewport.style.height).toBe('360px');
		expect(frames.size).toBe(0);
		expect(viewport.style.scrollSnapType).toBe('');
		const count = scrolls.length;
		await resize(480, 900, 420);
		expect(viewport.style.height).toBe('420px');
		expect(scrolls).toHaveLength(count);
		state.mobile = true;
		await nextTick();
		expect(state.modelValue).toBe(1);
		expect(root.querySelectorAll('[data-entrance-dot]')).toHaveLength(2);
		expect(viewport.scrollLeft).toBe(480);
		state.modelValue = 0;
		await nextTick();
		expect(viewport.style.height).toBe('420px');
		await paintFrame(0);
		await paintFrame(560);
		expect(viewport.style.height).toBe('900px');
	});

	test.each([false, true])('mobile=%s keeps height synchronized when content changes during a slide or reversal', async mobile => {
		const { state, viewport, resize } = await mount({ mobile });
		state.modelValue = 1;
		await nextTick();
		expect(viewport.style.height).toBe('180px');
		await paintFrame(0);
		await paintFrame(140);
		const position = viewport.scrollLeft;
		expect(viewport.style.height).toBe('189.375px');
		// The viewport's own ResizeObserver delivery must leave the frame intact.
		await resize(320);
		expect(viewport.style.height).toBe('189.375px');
		// An inner opening animation supplies changing natural panel heights.
		await resize(320, 180, 270);
		expect(viewport.style.height).toBe('194.0625px');
		await resize(320, 180, 300);
		expect(viewport.style.height).toBe('198.75px');
		expect(viewport.scrollLeft).toBe(position);
		expect(frames.size).toBe(1);
		state.modelValue = 0;
		await nextTick();
		expect(viewport.style.height).toBe('198.75px');
		await resize(320, 220, 300);
		expect(viewport.style.height).toBe('232.5px');
		await resize(320, 280, 300);
		await resize(320, 280, 480);
		expect(viewport.style.height).toBe('311.25px');
		await paintFrame(280);
		await paintFrame(840);
		expect(viewport.scrollLeft).toBe(0);
		expect(viewport.style.height).toBe('280px');
		await resize(320, 280, 900);
		expect(viewport.style.height).toBe('280px');
	});

	test.each([false, true])('mobile=%s animates a large height difference in both directions without jumping on selection', async mobile => {
		const { root, viewport, resize } = await mount({ mobile });
		await resize(320, 900, 120);
		const clickPanel = (index: 0 | 1) => required<HTMLButtonElement>(root, mobile ? `[data-entrance-dot="${index}"]` : '[data-entrance-arrow]').click();
		clickPanel(1);
		await nextTick();
		expect(viewport.style.height).toBe('900px');
		await paintFrame(0);
		await paintFrame(280);
		expect(viewport.style.height).toBe('510px');
		await paintFrame(560);
		expect(viewport.style.height).toBe('120px');
		clickPanel(0);
		await nextTick();
		expect(viewport.style.height).toBe('120px');
		await paintFrame(600);
		await paintFrame(880);
		expect(viewport.style.height).toBe('510px');
		await paintFrame(1160);
		expect(viewport.style.height).toBe('900px');
	});

	// 旗鯖fork(2026-11-19 利用者の指摘): 指で動かしているあいだは高さを変えない（毎フレーム変えると下の中身が動いてガタついた）。
	// 落ち着いたら、なめらかに（data-height-ease のあいだ CSS の transition）行き先の高さへ
	test('native swiping keeps the height while moving, then eases to the settled panel height and selects it', async () => {
		const { state, viewport, changes } = await mount({ mobile: true });
		const swipe = async (left: number) => {
			viewport.scrollLeft = left;
			viewport.dispatchEvent(new Event('scroll'));
			await nextTick();
		};
		viewport.dispatchEvent(new Event('pointerdown'));
		await swipe(-20);
		expect(viewport.style.height).toBe('180px');
		await swipe(80);
		await swipe(160);
		await swipe(340);
		expect(viewport.style.height).toBe('180px');
		expect(state.modelValue).toBe(0);
		viewport.dispatchEvent(new Event('pointerup'));
		await settle(viewport, 320);
		expect(state.modelValue).toBe(1);
		expect(viewport.style.height).toBe('240px');
		expect(viewport.hasAttribute('data-height-ease')).toBe(true);
		await vi.advanceTimersByTimeAsync(400);
		await nextTick();
		expect(viewport.hasAttribute('data-height-ease')).toBe(false);
		expect(frames.size).toBe(0);
		await swipe(160);
		expect(viewport.style.height).toBe('240px');
		await settle(viewport, 0);
		expect(viewport.style.height).toBe('180px');
		expect(changes.mock.calls).toEqual([[1], [0]]);
	});

	test.each(['preference', 'system'] as const)('%s motion changes stop an active slide at the selected panel', async source => {
		const { root, state, viewport } = await mount();
		required<HTMLButtonElement>(root, '[data-entrance-arrow]').click();
		await nextTick();
		viewport.scrollLeft = 120;
		viewport.dispatchEvent(new Event('scroll'));
		if (source === 'preference') state.motion = false;
		else {
			media.matches = true;
			media.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
		}
		await nextTick();
		expect(scrolls.at(-1)).toMatchObject({ left: 320, behavior: 'instant' });
		expect(viewport.scrollLeft).toBe(320);
		expect(viewport.style.height).toBe('240px');
		expect(frames.size).toBe(0);
		expect(viewport.style.scrollSnapType).toBe('');
		expect(required<HTMLElement>(root, '[data-welcome-entrance-panels]').getAttribute('data-motion')).toBe('false');
		state.modelValue = 0;
		await nextTick();
		expect(scrolls.at(-1)).toMatchObject({ left: 0, behavior: 'instant' });
		expect(viewport.style.height).toBe('180px');
		await vi.advanceTimersByTimeAsync(150);
		expect(state.modelValue).toBe(0);
	});

	test('initial reduced motion is honored and unmount removes pending scroll work and observation', async () => {
		media.matches = true;
		const { root, state, viewport, changes, observer, unmount } = await mount();
		required<HTMLButtonElement>(root, '[data-entrance-arrow]').click();
		await nextTick();
		expect(scrolls.at(-1)).toMatchObject({ left: 320, behavior: 'instant' });
		viewport.scrollLeft = 0;
		viewport.dispatchEvent(new Event('scroll'));
		const count = scrolls.length;
		unmount();
		await vi.advanceTimersByTimeAsync(150);
		media.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
		expect(observer.disconnect).toHaveBeenCalledOnce();
		expect(changes.mock.calls).toEqual([[1]]);
		expect(state.modelValue).toBe(1);
		expect(scrolls).toHaveLength(count);
	});

	test('unmount cancels animation frames and stale callbacks cannot move the old viewport', async () => {
		const { root, viewport, unmount } = await mount();
		required<HTMLButtonElement>(root, '[data-entrance-arrow]').click();
		await nextTick();
		await paintFrame(0);
		await paintFrame(280);
		const callback = frames.values().next().value;
		if (!callback) throw new Error('An animation frame must be pending before unmount.');
		unmount();
		expect(frames.size).toBe(0);
		callback(560);
		expect(viewport.scrollLeft).toBe(160);
	});
});
