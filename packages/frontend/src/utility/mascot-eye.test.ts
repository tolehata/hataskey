/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 目の追従の計算と、ポインター/タップの受け取り。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { createEyeFollower, createEyeTracker, eyeStep, eyeTarget } from './mascot-eye.js';
import type { EyeFollowConfig } from './mascot-eye.js';

const center = { x: 100, y: 100 };
const range = { x: 7, y: 6 };

describe('eye target', () => {
	test('looks straight ahead without a pointer', () => {
		expect(eyeTarget(null, center, range, false)).toEqual({ x: 0, y: 0 });
	});

	test('moves to the edge of the range for a far pointer', () => {
		expect(eyeTarget({ x: 2000, y: 100 }, center, range, false)).toEqual({ x: 7, y: 0 });
		expect(eyeTarget({ x: 100, y: -2000 }, center, range, false)).toEqual({ x: 0, y: -6 });
	});

	test('moves half way for a pointer half the reach away', () => {
		const t = eyeTarget({ x: 230, y: 100 }, center, range, false);
		expect(t.x).toBeCloseTo(3.5, 5);
		expect(t.y).toBeCloseTo(0, 5);
	});

	test('keeps a diagonal pointer inside the range', () => {
		const t = eyeTarget({ x: 2000, y: 2000 }, center, range, false);
		expect((t.x / range.x) ** 2 + (t.y / range.y) ** 2).toBeLessThanOrEqual(1 + 1e-9);
	});

	test('mirrors left and right when the portrait is flipped', () => {
		expect(eyeTarget({ x: 2000, y: 100 }, center, range, true)).toEqual({ x: -7, y: 0 });
	});
});

describe('eye step', () => {
	test('does not move when no time has passed', () => {
		expect(eyeStep({ x: 1, y: 2 }, { x: 7, y: 6 }, 0, 0.5)).toEqual({ x: 1, y: 2 });
	});

	test('reaches the target given enough time', () => {
		let p = { x: 0, y: 0 };
		for (let i = 0; i < 200; i++) p = eyeStep(p, { x: 7, y: -6 }, 16, 0.5);
		expect(p.x).toBeCloseTo(7, 3);
		expect(p.y).toBeCloseTo(-6, 3);
	});

	test('a smoother eye moves less in the same time', () => {
		const quick = eyeStep({ x: 0, y: 0 }, { x: 10, y: 0 }, 16, 0);
		const slow = eyeStep({ x: 0, y: 0 }, { x: 10, y: 0 }, 16, 1);
		expect(quick.x).toBeGreaterThan(slow.x);
	});
});

describe('eye tracker', () => {
	let mode: 'pointer' | 'tap' | 'off' = 'pointer';
	let tracker: ReturnType<typeof createEyeTracker>;
	beforeEach(() => {
		vi.useFakeTimers();
		mode = 'pointer';
		tracker = createEyeTracker({ mode: () => mode, returnMs: () => 3000 });
	});
	afterEach(() => { tracker.dispose(); vi.useRealTimers(); });

	test('follows the pointer while it moves on a desktop', () => {
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 20 }));
		expect(tracker.pointer.value).toEqual({ x: 10, y: 20 });
	});

	test('looks at a tap and returns to the front after the set time', () => {
		mode = 'tap';
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 20 }));
		expect(tracker.pointer.value).toBeNull();
		window.dispatchEvent(new PointerEvent('pointerdown', { clientX: 30, clientY: 40 }));
		expect(tracker.pointer.value).toEqual({ x: 30, y: 40 });
		vi.advanceTimersByTime(2999);
		expect(tracker.pointer.value).toEqual({ x: 30, y: 40 });
		vi.advanceTimersByTime(2);
		expect(tracker.pointer.value).toBeNull();
	});

	test('ignores the pointer when following is off', () => {
		mode = 'off';
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 20 }));
		window.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 20 }));
		expect(tracker.pointer.value).toBeNull();
	});

	test('stops listening once disposed', () => {
		tracker.dispose();
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 20 }));
		expect(tracker.pointer.value).toBeNull();
	});
});

// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに中心・可動域・なめらかさが違うので、ずれも瞳ごとに出す。
describe('eye follower', () => {
	const image = window.document.createElement('div');
	Object.defineProperty(image, 'clientWidth', { value: 100 });
	image.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) });
	const configs = ref<EyeFollowConfig[]>([]);
	let follower: ReturnType<typeof createEyeFollower>;
	const scope = effectScope();
	beforeEach(() => {
		vi.useFakeTimers();
		configs.value = [];
		scope.run(() => {
			follower = createEyeFollower({ active: () => true, configs: () => configs.value, image: () => image, flip: () => false, mode: () => 'pointer', returnMs: () => 3000 });
		});
	});
	afterEach(() => { follower.dispose(); vi.useRealTimers(); });

	test('gives each pupil its own offset from its own center and range', async () => {
		configs.value = [{ cx: 0.2, cy: 0.5, rangeX: 0.03, rangeY: 0.02, smooth: 0 }, { cx: 0.8, cy: 0.5, rangeX: 0.1, rangeY: 0.05, smooth: 0 }];
		await nextTick();
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5000, clientY: 50 }));
		await vi.advanceTimersByTimeAsync(600);
		expect(follower.offsets.value).toHaveLength(2);
		expect(follower.offsets.value[0].x).toBeCloseTo(3, 1);
		expect(follower.offsets.value[1].x).toBeCloseTo(10, 1);
		expect(Math.abs(follower.offsets.value[0].y)).toBeLessThan(0.05);
	});

	test('a smoother pupil moves less in the same time', async () => {
		configs.value = [{ cx: 0.5, cy: 0.5, rangeX: 0.1, rangeY: 0.1, smooth: 0 }, { cx: 0.5, cy: 0.5, rangeX: 0.1, rangeY: 0.1, smooth: 1 }];
		await nextTick();
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5000, clientY: 50 }));
		await vi.advanceTimersByTimeAsync(48);
		expect(follower.offsets.value[0].x).toBeGreaterThan(follower.offsets.value[1].x);
	});

	test('has no offsets without pupils', async () => {
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5000, clientY: 50 }));
		await vi.advanceTimersByTimeAsync(100);
		expect(follower.offsets.value).toEqual([]);
	});
});
