/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computeSink, createWelcomePalette, createWelcomeTokens, getWelcomePhase, mountWelcomeWaves } from './welcome-peek-motion.js';
import type { WelcomePhase } from './welcome-peek-motion.js';

describe('welcome time and colors', () => {
	test.each([
		[0, 'midnight'], [4, 'midnight'], [5, 'morning'], [9, 'morning'],
		[10, 'day'], [15, 'day'], [16, 'evening'], [18, 'evening'], [19, 'night'], [23, 'night'],
	])('uses the supplied time boundary at %s:00', (hour, phase) => {
		expect(getWelcomePhase(hour as number)).toBe(phase);
	});

	test('uses each sky and the instance accent without sharing mutable palette arrays', () => {
		const day = createWelcomePalette('day', '#000');
		expect(day.sky).toEqual([[255, 255, 255], [219, 219, 219]]);
		expect(createWelcomePalette('morning', '#000').sky[0]).toEqual([255, 246, 238]);
		expect(createWelcomePalette('evening', '#000').sky).toEqual([[255, 241, 230], [255, 217, 199]]);
		expect(createWelcomePalette('night', '#000').sky).toEqual([[13, 18, 36], [22, 29, 56]]);
		expect(createWelcomePalette('midnight', '#000').sky).toEqual([[0, 0, 0], [5, 6, 12]]);
		day.sky[0][0] = 1;
		expect(createWelcomePalette('day', '#000').sky[0][0]).toBe(255);
		expect(createWelcomePalette('day', '#f00').waves).not.toEqual(createWelcomePalette('day', '#00f').waves);
	});

	test('light and dark glass retain the supplied contrast, including shorthand accents', () => {
		const day = createWelcomeTokens('day', '#abc');
		const night = createWelcomeTokens('night', '#abc');
		expect(day['--hk-accent']).toBe('rgb(170,187,204)');
		expect(day['--hk-glass']).toBe('rgba(255,255,255,.62)');
		expect(day['--hk-onAccent']).toBe('#ffffff');
		expect(night['--hk-glass']).toBe('rgba(16,18,28,.58)');
		expect(night['--hk-onAccent']).toBe('#10131f');
		expect(night['--hk-noteTint']).toBe('18%');
		expect(createWelcomeTokens('day', 'red; background: url(invalid)')).toEqual(createWelcomeTokens('day', '#6ba5e3'));
	});
});

describe('welcome note sink', () => {
	test('leaves a card above the sink intact and removes a card fully below it', () => {
		expect(computeSink(600, 800, 120)).toEqual({ opacity: 1, translate: 0, scale: 1 });
		expect(computeSink(900, 800, 120)).toEqual({ opacity: 0, translate: 36, scale: 0.84 });
	});

	test('moves and fades the same card farther when the expanded sheet raises the edge', () => {
		const collapsed = computeSink(760, 800, 120);
		const expanded = computeSink(760, 720, 120);
		expect(expanded.opacity).toBeLessThan(collapsed.opacity);
		expect(expanded.translate).toBeGreaterThan(collapsed.translate);
		expect(expanded.scale).toBeLessThan(collapsed.scale);
		expect(computeSink(818, 800, 120)).toEqual({ opacity: 0.75, translate: 9, scale: 0.92 });
	});
});

const observers: TestResizeObserver[] = [];
class TestResizeObserver implements ResizeObserver {
	observe = vi.fn();
	unobserve = vi.fn();
	disconnect = vi.fn();
	constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
	measure() { this.callback([], this); }
}

const controllers = new Set<{ destroy: () => void }>();
const interactionRoots = new Set<HTMLElement>();
let pending: Map<number, FrameRequestCallback>;
let nextFrame: number;
let timestamp: number;
let hidden: boolean;

function advance(milliseconds = 16) {
	timestamp += milliseconds;
	const callbacks = [...pending.values()];
	pending.clear();
	callbacks.forEach(callback => callback(timestamp));
}

type CanvasFailure = 'context-null' | 'context-throws' | 'initial-draw' | 'initial-resize';

function fixture(toneElement?: HTMLElement, interactionTarget?: HTMLElement, failure?: CanvasFailure) {
	const canvas = window.document.createElement('canvas');
	let width = 1280, height = 800;
	Object.defineProperties(canvas, {
		clientWidth: { get: () => width },
		clientHeight: { get: () => height },
	});
	vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => new DOMRect(100, 50, width, height));
	const gradient = { addColorStop: vi.fn() };
	const context = {
		fillStyle: '',
		createLinearGradient: vi.fn(() => gradient), createRadialGradient: vi.fn<(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => typeof gradient>(() => gradient),
		fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn<(x: number, y: number) => void>(), closePath: vi.fn(), fill: vi.fn(), setTransform: vi.fn(),
		getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([255, 255, 255, 255]) })),
	};
	const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
	if (failure === 'context-null') getContext.mockReturnValue(null);
	if (failure === 'context-throws') getContext.mockImplementation(() => { throw new Error('Canvas access unavailable'); });
	if (failure === 'initial-draw') context.fill.mockImplementation(() => { throw new Error('Canvas drawing unavailable'); });
	if (failure === 'initial-resize') context.setTransform.mockImplementation(() => { throw new Error('Canvas transform unavailable'); });
	let moving = true, reduced = false;
	let phase: WelcomePhase = 'day';
	const onFrame = vi.fn(), onTone = vi.fn();
	const waves = mountWelcomeWaves(canvas, { phase: () => phase, accent: () => '#6ba5e3', motion: () => moving, reducedMotion: () => reduced, onFrame, onTone, toneElement: () => toneElement ?? null, interactionTarget });
	controllers.add(waves);
	return {
		canvas, context, getContext, waves, onFrame, onTone,
		pause() { moving = false; waves.refresh(); },
		resume() { moving = true; waves.refresh(); },
		reduce() { reduced = true; waves.refresh(); },
		resize(w: number, h: number) { width = w; height = h; observers.at(-1)!.measure(); },
		phase(value: WelcomePhase) { phase = value; waves.refresh(); },
	};
}

beforeEach(() => {
	pending = new Map(); nextFrame = 0; timestamp = 0; hidden = false;
	observers.length = 0;
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { pending.set(++nextFrame, callback); return nextFrame; });
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { pending.delete(id); });
	vi.spyOn(window.document, 'hidden', 'get').mockImplementation(() => hidden);
	vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
});

afterEach(() => {
	for (const controller of controllers) controller.destroy();
	controllers.clear();
	for (const root of interactionRoots) root.remove();
	interactionRoots.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function interactiveFixture() {
	const root = window.document.createElement('main');
	const button = window.document.createElement('button');
	const scroller = window.document.createElement('div');
	root.append(button, scroller); window.document.body.append(root);
	interactionRoots.add(root);
	const listeners = vi.spyOn(root, 'addEventListener');
	return { ...fixture(undefined, root), root, button, scroller, listeners };
}

function pointer(target: EventTarget, type: string, overrides: PointerEventInit = {}, time = 100) {
	const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: 740, clientY: 470, ...overrides });
	Object.defineProperty(event, 'timeStamp', { value: time });
	target.dispatchEvent(event);
	return event;
}

function settleInteraction(result: ReturnType<typeof fixture>, frames = 15) {
	for (let index = 0; index < frames; index++) advance();
	result.context.createRadialGradient.mockClear();
	result.context.lineTo.mockClear();
	advance();
}

describe('welcome pointer interaction', () => {
	test('adds a small local bend and softly follows a mouse without moving interface elements', () => {
		const result = interactiveFixture(), plain = fixture();
		pointer(result.button, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		for (let index = 0; index < 16; index++) advance();
		result.context.lineTo.mockClear(); plain.context.lineTo.mockClear();
		result.context.createRadialGradient.mockClear();
		advance();
		const moved = result.context.lineTo.mock.calls, original = plain.context.lineTo.mock.calls;
		expect(moved).toHaveLength(original.length);
		const differences = moved.map(([x, y], index) => { expect(x).toBe(original[index][0]); return Math.abs(y - original[index][1]); });
		expect(Math.max(...differences)).toBeGreaterThan(0.1);
		expect(Math.max(...differences)).toBeLessThanOrEqual(7);
		expect(differences[0]).toBeLessThan(Math.max(...differences) / 5);
		expect(result.root.style.transform).toBe('');
		expect(result.button.style.transform).toBe('');
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
		const initialX = result.context.createRadialGradient.mock.calls.at(-1)![0];
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0, clientX: 1140 });
		advance();
		const nextX = result.context.createRadialGradient.mock.calls.at(-1)![0];
		expect(nextX).toBeGreaterThan(initialX);
		expect(nextX).toBeLessThan(1040);
		pointer(result.root, 'pointerleave', { pointerType: 'mouse', buttons: 0 });
		settleInteraction(result, 100);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
	});

	test('a released tap creates one brief pulse and repeated taps cannot accumulate', () => {
		const result = interactiveFixture();
		pointer(result.button, 'pointerdown');
		settleInteraction(result, 2);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
		pointer(result.button, 'pointerup', {}, 180);
		settleInteraction(result, 12);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
		for (let index = 0; index < 20; index++) {
			pointer(result.button, 'pointerdown', {}, 200 + index * 10);
			pointer(result.button, 'pointerup', {}, 205 + index * 10);
		}
		settleInteraction(result, 12);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
		settleInteraction(result, 80);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
	});

	test.each(['drag', 'scroll', 'cancel', 'multitouch', 'long press', 'outside release'])('does not mistake %s for a tap', kind => {
		const result = interactiveFixture();
		pointer(result.button, 'pointerdown');
		if (kind === 'drag') pointer(result.button, 'pointermove', { clientX: 780 });
		if (kind === 'scroll') result.scroller.dispatchEvent(new Event('scroll'));
		if (kind === 'cancel') pointer(result.button, 'pointercancel');
		if (kind === 'multitouch') {
			pointer(result.button, 'pointerdown', { pointerId: 2, isPrimary: false });
			pointer(result.button, 'pointerup', { pointerId: 2, isPrimary: false }, 160);
		}
		pointer(kind === 'outside release' ? window.document.body : result.button, 'pointerup', {}, kind === 'long press' ? 500 : 180);
		settleInteraction(result);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
		pointer(result.button, 'pointerdown', {}, 600);
		pointer(result.button, 'pointerup', {}, 680);
		settleInteraction(result);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
	});

	test('registers passive listeners and leaves pointer and click behavior intact', () => {
		const documentListeners = vi.spyOn(window.document, 'addEventListener');
		const result = interactiveFixture();
		const clicked = vi.fn(); result.button.addEventListener('click', clicked);
		const down = pointer(result.button, 'pointerdown');
		const up = pointer(result.button, 'pointerup', {}, 180);
		result.button.click();
		expect(down.defaultPrevented).toBe(false);
		expect(up.defaultPrevented).toBe(false);
		expect(clicked).toHaveBeenCalledOnce();
		for (const type of ['pointerdown', 'pointermove', 'pointerleave']) expect(result.listeners).toHaveBeenCalledWith(type, expect.any(Function), { passive: true });
		for (const type of ['pointerup', 'pointercancel']) expect(documentListeners).toHaveBeenCalledWith(type, expect.any(Function), { passive: true });
		expect(result.listeners).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true, capture: true });
		expect(result.root.style.touchAction).toBe('');
	});

	test.each(['pause', 'reduce'] as const)('%s clears the pointer effect and rejects further input', kind => {
		const result = interactiveFixture();
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		settleInteraction(result);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
		result[kind]();
		settleInteraction(result, 0);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
		for (let index = 0; index < 200 && pending.size; index++) advance();
		expect(pending.size).toBe(0);
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		pointer(result.button, 'pointerdown'); pointer(result.button, 'pointerup', {}, 180);
		expect(pending.size).toBe(0);
		if (kind === 'pause') {
			result.resume(); settleInteraction(result, 2);
			expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
		}
	});

	test('backgrounding and returning discards both hover and unfinished taps', () => {
		const result = interactiveFixture();
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		settleInteraction(result);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(2);
		pointer(result.button, 'pointerdown');
		hidden = true; window.document.dispatchEvent(new Event('visibilitychange'));
		expect(pending.size).toBe(0);
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		pointer(result.button, 'pointerup', {}, 180);
		hidden = false; window.document.dispatchEvent(new Event('visibilitychange'));
		settleInteraction(result, 2);
		expect(result.context.createRadialGradient).toHaveBeenCalledTimes(1);
	});

	test('destroy removes interaction handlers as well as the animation controller', () => {
		const result = interactiveFixture();
		const remove = vi.spyOn(result.root, 'removeEventListener');
		const documentRemove = vi.spyOn(window.document, 'removeEventListener');
		result.waves.destroy();
		for (const type of ['pointerdown', 'pointermove', 'pointerleave']) expect(remove).toHaveBeenCalledWith(type, expect.any(Function));
		expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function), true);
		for (const type of ['pointerup', 'pointercancel']) expect(documentRemove).toHaveBeenCalledWith(type, expect.any(Function));
		const draws = result.context.fill.mock.calls.length;
		pointer(result.root, 'pointermove', { pointerType: 'mouse', buttons: 0 });
		pointer(result.button, 'pointerdown'); pointer(result.button, 'pointerup', {}, 180);
		advance();
		expect(pending.size).toBe(0);
		expect(result.context.fill.mock.calls.length).toBe(draws);
	});
});

describe('welcome canvas lifecycle', () => {
	test('draws all four waves and resizes the backing store with a DPR cap of two', () => {
		const result = fixture();
		expect(result.context.fill).toHaveBeenCalledTimes(4);
		expect(result.canvas.width).toBe(2560);
		expect(result.canvas.height).toBe(1600);
		expect(result.context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
		result.resize(390, 844);
		expect(result.canvas.width).toBe(780);
		expect(result.canvas.height).toBe(1688);
		expect(result.onTone).toHaveBeenCalledWith('#141414');
	});

	test('samples beneath the actual credit inside a centered wide layout', () => {
		const credit = window.document.createElement('div');
		vi.spyOn(credit, 'getBoundingClientRect').mockReturnValue(new DOMRect(1460, 788, 110, 40));
		const result = fixture(credit);
		vi.spyOn(result.canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 1920, 800));
		result.resize(1920, 800);
		expect(result.context.getImageData).toHaveBeenLastCalledWith(2720, 1476, 220, 80);
		// Sampling 28px from the viewport edge would inspect a different wave.
		expect(result.context.getImageData).not.toHaveBeenLastCalledWith((1920 - 138) * 2, 1476, 220, 80);
	});

	test('pauses smoothly, stops scheduling frames and resumes from the same clock', () => {
		const result = fixture();
		advance(); advance();
		const beforePause = result.onFrame.mock.calls.at(-1)![0];
		result.pause();
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(beforePause);
		for (let index = 0; index < 200 && pending.size; index++) advance();
		expect(pending.size).toBe(0);
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		advance(60_000);
		result.resume(); advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(stopped);
		expect(result.onFrame.mock.calls.at(-1)![0] - stopped).toBeLessThan(16);
	});

	test('reduced motion stops immediately but continues to repaint a new time palette', () => {
		const result = fixture();
		advance(); advance();
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		result.reduce(); advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		expect(pending.size).toBe(0);
		const before = result.context.fill.mock.calls.length;
		result.phase('midnight'); advance();
		expect(result.context.fill.mock.calls.length).toBeGreaterThan(before);
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(stopped);
		expect(pending.size).toBe(0);
	});

	test('suspends a hidden page without advancing by the time spent in the background', () => {
		const result = fixture();
		advance(); advance();
		const before = result.onFrame.mock.calls.at(-1)![0];
		hidden = true;
		window.document.dispatchEvent(new Event('visibilitychange'));
		expect(pending.size).toBe(0);
		advance(60_000);
		hidden = false;
		window.document.dispatchEvent(new Event('visibilitychange'));
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(before);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBe(before + 16);
	});

	test('destroy disconnects observers, cancels frames and makes refresh inert', () => {
		const result = fixture();
		expect(pending.size).toBe(1);
		result.waves.destroy();
		expect(observers.at(-1)!.disconnect).toHaveBeenCalledOnce();
		expect(pending.size).toBe(0);
		const painted = result.context.fill.mock.calls.length;
		result.waves.refresh();
		window.dispatchEvent(new Event('resize'));
		window.document.dispatchEvent(new Event('visibilitychange'));
		advance();
		expect(result.context.fill.mock.calls.length).toBe(painted);
	});
});

describe('welcome canvas failure isolation', () => {
	test.each(['context-null', 'context-throws'] as const)('%s retains the DOM clock, pause, resume, visibility, refresh and destroy', failure => {
		const result = fixture(undefined, undefined, failure);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame).toHaveBeenLastCalledWith(40_000);
		expect(result.onTone).toHaveBeenLastCalledWith('#141414');
		expect(result.context.fill).not.toHaveBeenCalled();
		expect(result.canvas.style.visibility).toBe('hidden');
		advance(); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(40_016);

		result.pause();
		for (let index = 0; index < 200 && pending.size; index++) advance();
		expect(pending.size).toBe(0);
		const stopped = result.onFrame.mock.calls.at(-1)![0];
		advance(60_000); result.resume(); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(stopped);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(stopped);

		const beforeHidden = result.onFrame.mock.calls.at(-1)![0];
		hidden = true; window.document.dispatchEvent(new Event('visibilitychange'));
		expect(pending.size).toBe(0);
		const hiddenCalls = result.onFrame.mock.calls.length;
		advance(60_000); result.waves.refresh();
		expect(result.onFrame).toHaveBeenCalledTimes(hiddenCalls);
		hidden = false; window.document.dispatchEvent(new Event('visibilitychange')); advance();
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeHidden);
		advance();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(beforeHidden);

		const beforeReduce = result.onFrame.mock.calls.at(-1)![0];
		result.reduce(); advance();
		expect(pending.size).toBe(0);
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeReduce);
		result.phase('midnight'); result.resize(390, 844); advance();
		expect(result.onTone).toHaveBeenLastCalledWith('#ffffff');
		expect(result.onFrame).toHaveBeenLastCalledWith(beforeReduce);
		expect(pending.size).toBe(0);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.context.fill).not.toHaveBeenCalled();

		result.waves.destroy();
		expect(observers.at(-1)!.disconnect).toHaveBeenCalledOnce();
		expect(result.canvas.style.visibility).toBe('');
		const destroyedCalls = result.onFrame.mock.calls.length;
		result.waves.refresh(); window.dispatchEvent(new Event('resize')); window.document.dispatchEvent(new Event('visibilitychange')); advance();
		expect(result.onFrame).toHaveBeenCalledTimes(destroyedCalls);
		expect(pending.size).toBe(0);
	});

	test.each(['initial-draw', 'initial-resize'] as const)('%s cannot abort mount and is not retried on frames or refresh', failure => {
		const result = fixture(undefined, undefined, failure);
		expect(result.onFrame).toHaveBeenLastCalledWith(40_000);
		const failed = failure === 'initial-draw' ? result.context.fill : result.context.setTransform;
		expect(failed).toHaveBeenCalledOnce();
		expect(result.canvas.style.visibility).toBe('hidden');
		advance(); advance();
		result.waves.refresh(); result.resize(390, 844); advance();
		expect(failed).toHaveBeenCalledOnce();
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(40_000);
		expect(pending.size).toBe(1);
		result.waves.destroy();
		const calls = result.onFrame.mock.calls.length;
		advance();
		expect(pending.size).toBe(0);
		expect(result.onFrame).toHaveBeenCalledTimes(calls);
	});

	test('a renderer exception during a frame disables drawing without losing the DOM clock', () => {
		const result = fixture();
		advance(); advance();
		const before = result.onFrame.mock.calls.at(-1)![0];
		const draws = result.context.fill.mock.calls.length;
		result.context.fill.mockImplementation(() => { throw new Error('Drawing became unavailable'); });
		expect(() => advance()).not.toThrow();
		expect(result.context.fill).toHaveBeenCalledTimes(draws + 1);
		expect(result.canvas.style.visibility).toBe('hidden');
		expect(result.onFrame).toHaveBeenLastCalledWith(before + 16);
		advance(); result.waves.refresh(); result.resize(390, 844); advance();
		expect(result.context.fill).toHaveBeenCalledTimes(draws + 1);
		expect(result.getContext).toHaveBeenCalledOnce();
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(before + 16);
		expect(pending.size).toBe(1);
	});

	test('a denied pixel read is attempted once while drawing and phase contrast continue', () => {
		const result = fixture();
		const reads = result.context.getImageData.mock.calls.length;
		result.context.getImageData.mockImplementation(() => { throw new Error('Pixel reads unavailable'); });
		result.waves.refresh();
		expect(result.context.getImageData).toHaveBeenCalledTimes(reads + 1);
		const draws = result.context.fill.mock.calls.length;
		for (let index = 0; index < 30; index++) advance();
		result.phase('midnight'); result.resize(390, 844); advance();
		expect(result.context.getImageData).toHaveBeenCalledTimes(reads + 1);
		expect(result.context.fill.mock.calls.length).toBeGreaterThan(draws);
		expect(result.canvas.style.visibility).toBe('');
		expect(result.onFrame.mock.calls.at(-1)![0]).toBeGreaterThan(40_000);
		expect(result.onTone).toHaveBeenLastCalledWith('#ffffff');
	});
});
