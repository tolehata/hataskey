/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createHataAppEntrance } from './hata-app-entrance.js';
import { prefer } from '@/preferences.js';

vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(true) } } }));

type Effect = { node: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; animation: Animation; complete: () => void };
const cleanups: (() => void)[] = [];
let effects: Effect[];
let media: EventTarget & { matches: boolean };
let hidden: boolean;
let animateDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
	effects = [];
	hidden = false;
	prefer.r.animation.value = true;
	media = Object.assign(new EventTarget(), { matches: false });
	vi.spyOn(window, 'matchMedia').mockReturnValue(media as MediaQueryList);
	vi.spyOn(window.document, 'hidden', 'get').mockImplementation(() => hidden);
	animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
		const { promise: finished, resolve, reject } = Promise.withResolvers<void>();
		const animation = { finished, cancel: vi.fn(() => reject(new DOMException('Canceled', 'AbortError'))) } as unknown as Animation;
		effects.push({ node: this, frames, options, animation, complete: resolve });
		return animation;
	} });
});

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	vi.restoreAllMocks();
});

function rect(node: HTMLElement, left = 0, top = 40, width = 180, height = 100) {
	return vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ left, top, width, height, right: left + width, bottom: top + height } as DOMRect);
}

function mount() {
	const root = window.document.createElement('main');
	window.document.body.append(root);
	rect(root, 0, 0, 600, 600);
	const entrance = createHataAppEntrance(root);
	cleanups.push(() => { entrance.cancel(); root.remove(); });
	return { root, entrance };
}

function panel(root: HTMLElement, left = 0, top = 40, width = 180) {
	const node = window.document.createElement('section');
	node.setAttribute('data-hata-app-entrance', '');
	node.innerHTML = '<button type="button">開く</button>';
	root.append(node);
	rect(node, left, top, width);
	return node;
}

async function settle() { await Promise.resolve(); await Promise.resolve(); }

describe('Hatady / HataFeed soft surface entrance', () => {
	test('waits for initial data, then moves only the visible child surfaces in visual order', () => {
		const { root, entrance } = mount();
		const lower = panel(root, 200, 180, 200);
		const right = panel(root, 400);
		const left = panel(root);
		entrance.update('home', false, true);
		expect(effects).toHaveLength(0);
		entrance.update('home', true, true);
		expect(effects.map(effect => effect.node)).toEqual([left, right, lower]);
		expect(effects.map(effect => effect.frames[0].transform)).toEqual(['translate(-24px,6px)', 'translate(24px,6px)', 'translate(0px,18px)']);
		expect(effects.map(effect => effect.options.delay)).toEqual([60, 105, 150]);
		expect(effects.every(effect => effect.options.duration === 560 && effect.options.fill === 'backwards')).toBe(true);
		expect(root.style.transform).toBe('');
		expect(root.querySelectorAll('button')).toHaveLength(3);
	});

	test('data refresh, pagination replacements and cached-pane activation do not replay the same visit', () => {
		const { root, entrance } = mount();
		const original = panel(root);
		entrance.update('issues', true, true);
		entrance.update('issues', false, true);
		original.remove();
		panel(root);
		entrance.update('issues', true, true);
		entrance.update('issues', true, false);
		entrance.update('issues', true, true);
		expect(effects).toHaveLength(1);
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
		entrance.update('roadmap', true, true);
		expect(effects).toHaveLength(2);
		entrance.update('issues', true, true);
		expect(effects).toHaveLength(3);
	});

	test('waits for a delayed child surface after readiness, then ignores later DOM and data arrivals', async () => {
		const { root, entrance } = mount();
		entrance.update('home', true, true);
		expect(effects).toHaveLength(0);
		const first = panel(root);
		await vi.waitFor(() => expect(effects.map(effect => effect.node)).toEqual([first]));
		panel(root);
		await settle();
		entrance.update('home', true, true);
		expect(effects).toHaveLength(1);
	});

	test('leaving while a child is pending prevents its late content from starting a hidden entrance', async () => {
		const { root, entrance } = mount();
		entrance.update('home', true, true);
		entrance.update('home', true, false);
		panel(root);
		await settle();
		expect(effects).toHaveLength(0);
		entrance.update('home', true, true);
		expect(effects).toHaveLength(1);
	});

	test('rapid tab changes cancel prior effects and their later rejection cannot cancel the newest visit', async () => {
		const { root, entrance } = mount();
		panel(root);
		entrance.update('home', true, true);
		entrance.update('issues', true, true);
		entrance.update('roadmap', true, true);
		await settle();
		expect(effects.slice(0, 2).every(effect => vi.mocked(effect.animation.cancel).mock.calls.length === 1)).toBe(true);
		expect(effects[2].animation.cancel).not.toHaveBeenCalled();
		entrance.update(null, true, true);
		expect(effects[2].animation.cancel).toHaveBeenCalledOnce();
	});

	test.each(['app', 'OS'] as const)('%s motion preference suppresses new entrances and cancels ongoing ones', gate => {
		const { root, entrance } = mount();
		panel(root);
		const disable = (value: boolean) => {
			if (gate === 'app') prefer.r.animation.value = !value;
			else { media.matches = value; media.dispatchEvent(new Event('change')); }
		};
		disable(true);
		entrance.update('home', true, true);
		expect(effects).toHaveLength(0);
		disable(false);
		entrance.update('home', true, true);
		expect(effects).toHaveLength(0);
		entrance.update('issues', true, true);
		expect(effects).toHaveLength(1);
		disable(true);
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
	});

	test('an initially hidden pane retains its first entrance and hiding the document settles it', () => {
		const { root, entrance } = mount();
		panel(root);
		entrance.update('home', true, false);
		expect(effects).toHaveLength(0);
		hidden = true;
		entrance.update('home', true, true);
		expect(effects).toHaveLength(0);
		hidden = false;
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(effects).toHaveLength(1);
		hidden = true;
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
	});

	test.each(['pointerdown', 'focusin', 'scroll'])('%s immediately settles moving controls without affecting their contents', event => {
		const { root, entrance } = mount();
		const card = panel(root);
		entrance.update('home', true, true);
		card.querySelector('button')?.dispatchEvent(new Event(event, { bubbles: true }));
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
		expect(card.textContent).toBe('開く');
		entrance.update('home', true, true);
		expect(effects).toHaveLength(1);
	});

	test('skips nested markers, fixed surfaces, dialogs and offscreen content', () => {
		const { root, entrance } = mount();
		const surface = panel(root);
		panel(surface);
		panel(root).style.position = 'fixed';
		panel(root).innerHTML = '<div role="dialog">絞り込み</div>';
		panel(root, 0, window.innerHeight + 10);
		const inert = panel(root);
		inert.setAttribute('inert', '');
		entrance.update('issues', true, true);
		expect(effects.map(effect => effect.node)).toEqual([surface]);
	});

	test('preserves existing styles and releases a completed animation', async () => {
		const { root, entrance } = mount();
		const surface = panel(root, 200, 40, 200);
		surface.style.transform = 'translateX(2px)';
		surface.style.opacity = '.6';
		const before = surface.getAttribute('style');
		entrance.update('home', true, true);
		expect(effects[0].frames[0]).toMatchObject({ opacity: 0, transform: 'translate(0px,-14px) translateX(2px)' });
		expect(effects[0].frames.at(-1)).toMatchObject({ opacity: .6, transform: 'translateX(2px)' });
		effects[0].complete();
		await settle();
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
		expect(surface.getAttribute('style')).toBe(before);
	});

	test('missing or failing Web Animations leave every surface usable', () => {
		const { root, entrance } = mount();
		Object.defineProperty(panel(root), 'animate', { value: undefined });
		Object.defineProperty(panel(root), 'animate', { value: () => { throw new Error('unavailable'); } });
		const available = panel(root);
		entrance.update('home', true, true);
		expect(effects.map(effect => effect.node)).toEqual([available]);
		expect(root.querySelectorAll('button')).toHaveLength(3);
	});

	test('native Web Animations handle rapid replacement, pane hiding and disposal without unhandled rejections', async () => {
		Reflect.deleteProperty(HTMLElement.prototype, 'animate');
		const nativeAnimate = vi.spyOn(Element.prototype, 'animate');
		const { root, entrance } = mount();
		panel(root);
		entrance.update('home', true, true);
		entrance.update('issues', true, true);
		entrance.update('roadmap', true, true);
		const running = nativeAnimate.mock.results.map(result => result.value as Animation);
		expect(running).toHaveLength(3);
		expect(running.slice(0, 2).every(animation => animation.playState === 'idle')).toBe(true);
		expect(running[2].playState).toBe('running');
		entrance.update('roadmap', true, false);
		expect(running.every(animation => animation.playState === 'idle')).toBe(true);
		entrance.update('home', true, true);
		const last = nativeAnimate.mock.results.at(-1)?.value as Animation;
		expect(last.playState).toBe('running');
		entrance.cancel();
		await settle();
		expect(last.playState).toBe('idle');
	});

	test('disposing cancels effects and removes preference and interaction subscriptions', async () => {
		const { root, entrance } = mount();
		panel(root);
		entrance.update('home', true, true);
		entrance.cancel();
		entrance.cancel();
		await settle();
		media.dispatchEvent(new Event('change'));
		window.document.dispatchEvent(new Event('visibilitychange'));
		root.dispatchEvent(new Event('scroll'));
		entrance.update('issues', true, true);
		expect(effects).toHaveLength(1);
		expect(effects[0].animation.cancel).toHaveBeenCalledOnce();
	});
});
