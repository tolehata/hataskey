/* SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMascotMinimizeMotion } from './mascot-minimize-motion.js';

type RunningAnimation = {
	element: HTMLElement;
	frames: Keyframe[];
	options: KeyframeAnimationOptions;
	finish: () => void;
	reject: () => void;
	cancel: ReturnType<typeof vi.fn>;
};
const animations: RunningAnimation[] = [];
const motions: ReturnType<typeof createMascotMinimizeMotion>[] = [];
const fixtures: HTMLElement[] = [];
let originalAnimate: PropertyDescriptor | undefined;

function motion() {
	const result = createMascotMinimizeMotion();
	motions.push(result);
	return result;
}

function portrait(rect: DOMRect, parentVisibility = '') {
	const parent = window.document.createElement('div');
	const image = window.document.createElement('img');
	parent.style.visibility = parentVisibility;
	image.src = '/mascot.png';
	parent.append(image);
	window.document.body.append(parent);
	fixtures.push(parent);
	vi.spyOn(image, 'getBoundingClientRect').mockReturnValue(rect);
	return { image, parent };
}

const overlays = () => [...window.document.querySelectorAll<HTMLElement>('[data-mascot-transition]')];

async function settle() { await Promise.resolve(); await Promise.resolve(); }

beforeEach(() => {
	animations.length = 0;
	originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value: vi.fn(function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
			let finish!: () => void;
			let reject!: () => void;
			const finished = new Promise<void>((resolve, rejectPromise) => {
				finish = resolve;
				reject = () => rejectPromise(new Error('canceled'));
			});
			const cancel = vi.fn(reject);
			animations.push({ element: this, frames, options, finish, reject, cancel });
			return { finished, cancel } as unknown as Animation;
		}),
	});
});

afterEach(async () => {
	for (const item of motions.splice(0)) item.cancel();
	await settle();
	for (const fixture of fixtures.splice(0)) fixture.remove();
	vi.restoreAllMocks();
	if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
	else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
});

test('shrinks a portrait into a square using contain, preserving flip and opacity until completion', async () => {
	const source = portrait(new DOMRect(40, 80, 200, 150));
	const target = portrait(new DOMRect(310, 12, 32, 32));
	const transfer = motion();
	const from = transfer.capture(source.image, 0.35);
	transfer.play(from, target.image, target.image, true, 1);
	expect(animations).toHaveLength(1);
	expect(animations[0].options).toMatchObject({ duration: 320, fill: 'both' });
	expect(animations[0].frames).toEqual([
		expect.objectContaining({ transform: 'translate(-270px, 68px)', width: '200px', height: '150px', opacity: 0.35 }),
		expect.objectContaining({ transform: 'translate(0, 0)', width: '32px', height: '32px', opacity: 1 }),
	]);
	const overlay = overlays()[0];
	expect(overlay.getAttribute('aria-hidden')).toBe('true');
	expect(overlay.style.pointerEvents).toBe('none');
	expect(overlay.style.position).toBe('fixed');
	expect(overlay.querySelector('img')?.style.objectFit).toBe('contain');
	expect(overlay.querySelector('img')?.style.transform).toBe('scaleX(-1)');
	expect(target.image.style.visibility).toBe('hidden');
	animations[0].finish();
	await settle();
	expect(overlays()).toHaveLength(0);
	expect(target.image.style.visibility).toBe('');
});

test('expands the square back to the full image and restores the previous visibility value', async () => {
	const source = portrait(new DOMRect(310, 12, 32, 32));
	const target = portrait(new DOMRect(40, 80, 200, 150), 'collapse');
	const transfer = motion();
	transfer.play(transfer.capture(source.image, 1), target.image, target.parent, false, 0.35);
	expect(animations[0].frames).toEqual([
		expect.objectContaining({ width: '32px', height: '32px', opacity: 1 }),
		expect.objectContaining({ width: '200px', height: '150px', opacity: 0.35 }),
	]);
	expect(overlays()[0].querySelector('img')?.style.transform).toBe('');
	expect(target.parent.style.visibility).toBe('hidden');
	animations[0].finish();
	await settle();
	expect(target.parent.style.visibility).toBe('collapse');
});

test('reversing midway captures the moving rectangle and its opacity, then removes the old overlay', async () => {
	const full = portrait(new DOMRect(40, 80, 200, 150));
	const small = portrait(new DOMRect(310, 12, 32, 32));
	const transfer = motion();
	transfer.play(transfer.capture(full.image, 0.35), small.image, small.image, false, 1);
	const moving = overlays()[0];
	const midpoint = new DOMRect(160, 45, 116, 91);
	vi.spyOn(moving, 'getBoundingClientRect').mockReturnValue(midpoint);
	moving.style.opacity = '0.6';
	const captured = transfer.capture(small.image, 1);
	expect(captured).toBe(midpoint);
	expect(overlays()).toHaveLength(0);
	expect(small.image.style.visibility).toBe('');
	expect(animations[0].cancel).toHaveBeenCalledTimes(1);
	transfer.play(captured, full.image, full.parent, false, 0.35);
	expect(animations[1].frames[0]).toMatchObject({ transform: 'translate(120px, -35px)', width: '116px', height: '91px', opacity: 0.6 });
	// A stale completion must not tear down the newly started expansion.
	animations[0].finish();
	await settle();
	expect(overlays()).toHaveLength(1);
	expect(full.parent.style.visibility).toBe('hidden');
	transfer.cancel();
	expect(overlays()).toHaveLength(0);
	expect(full.parent.style.visibility).toBe('');
});

test('cancel is idempotent and a rejected animation also restores the hidden destination', async () => {
	const source = portrait(new DOMRect(40, 80, 200, 150));
	const target = portrait(new DOMRect(310, 12, 32, 32));
	const transfer = motion();
	transfer.play(transfer.capture(source.image), target.image, target.parent, false);
	transfer.cancel();
	transfer.cancel();
	expect(animations[0].cancel).toHaveBeenCalledTimes(1);
	expect(target.parent.style.visibility).toBe('');
	transfer.play(transfer.capture(source.image), target.image, target.parent, false);
	animations[1].reject();
	await settle();
	expect(overlays()).toHaveLength(0);
	expect(target.parent.style.visibility).toBe('');
});

test('an animation API exception does not strand a hidden mascot or an overlay', () => {
	const source = portrait(new DOMRect(40, 80, 200, 150));
	const target = portrait(new DOMRect(310, 12, 32, 32));
	vi.mocked(HTMLElement.prototype.animate).mockImplementation(() => { throw new Error('WAAPI unavailable'); });
	const transfer = motion();
	transfer.play(transfer.capture(source.image), target.image, target.parent, false);
	expect(overlays()).toHaveLength(0);
	expect(target.parent.style.visibility).toBe('');
});

test('missing geometry or animation support leaves the real image visible', () => {
	const target = portrait(new DOMRect(310, 12, 32, 32));
	const transfer = motion();
	for (const rect of [undefined, new DOMRect(40, 80, 0, 150), new DOMRect(40, 80, 200, 0)]) {
		transfer.play(rect, target.image, target.parent, false);
	}
	Object.defineProperty(target.image, 'animate', { value: undefined });
	transfer.play(new DOMRect(40, 80, 200, 150), target.image, target.parent, false);
	expect(animations).toHaveLength(0);
	expect(overlays()).toHaveLength(0);
	expect(target.parent.style.visibility).toBe('');
	expect(transfer.capture(null)).toBeUndefined();
});
