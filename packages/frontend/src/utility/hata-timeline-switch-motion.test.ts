/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHataTimelineSwitchMotion, timelineSwitchClip } from './hata-timeline-switch-motion.js';

afterEach(() => {
	window.document.body.replaceChildren();
	vi.restoreAllMocks();
});

type Recorded = { frames: Keyframe[]; finish: () => void; cancel: ReturnType<typeof vi.fn> };

function timeline(geometry: { top: number; left?: number; width?: number }) {
	const element = window.document.createElement('div');
	const animations: Recorded[] = [];
	Object.defineProperty(element, 'offsetTop', { get: () => geometry.top });
	Object.defineProperty(element, 'offsetLeft', { get: () => geometry.left ?? 0 });
	Object.defineProperty(element, 'offsetWidth', { get: () => geometry.width ?? 400 });
	element.animate = vi.fn((frames: Keyframe[]) => {
		let finish!: () => void;
		const finished = new Promise<void>(resolve => { finish = resolve; });
		const cancel = vi.fn();
		animations.push({ frames, finish, cancel });
		return { finished, cancel } as unknown as Animation;
	}) as unknown as typeof element.animate;
	return { element, animations };
}

function fixture(options: { motion?: boolean; direction?: 1 | -1; maxWait?: number } = {}) {
	const scroller = window.document.createElement('div');
	window.document.body.append(scroller);
	scroller.scrollTop = 600;
	let time = 0;
	let handle = 0;
	const frames = new Map<number, FrameRequestCallback>();
	const ready = new Set<HTMLElement>();
	const motion = createHataTimelineSwitchMotion({
		motion: () => options.motion ?? true,
		direction: () => options.direction ?? 1,
		scroller: () => scroller,
		isReady: element => ready.has(element),
		duration: 100,
		maxWait: options.maxWait ?? 400,
		now: () => time,
		requestFrame: callback => { frames.set(++handle, callback); return handle; },
		cancelFrame: id => { frames.delete(id); },
	});
	const frame = (to = time + 16) => {
		time = to;
		const pending = [...frames.values()];
		frames.clear();
		for (const callback of pending) callback(time);
	};
	return { scroller, motion, frame, ready };
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));

describe('タイムラインの切り替えの動き', () => {
	it('列からはみ出た分だけを隠す', () => {
		expect(timelineSwitchClip(0)).toBe('inset(0px 0px 0px 0px)');
		expect(timelineSwitchClip(120)).toBe('inset(0px 120px 0px 0px)');
		expect(timelineSwitchClip(-120)).toBe('inset(0px 0px 0px 120px)');
	});

	it('動きを切っているときは、すぐに入れ替える', () => {
		const view = fixture({ motion: false });
		const old = timeline({ top: 0 });
		const next = timeline({ top: 0 });
		const leaveDone = vi.fn(), enterDone = vi.fn();
		view.motion.onLeave(old.element, leaveDone);
		view.motion.onEnter(next.element, enterDone);
		expect(leaveDone).toHaveBeenCalled();
		expect(enterDone).toHaveBeenCalled();
		expect(old.element.animate).not.toHaveBeenCalled();
		expect(view.scroller.scrollTop).toBe(600);
	});

	it('前の TL を見えていた位置に残し、次の TL が読み込みを終えてから一緒に滑らせる', async () => {
		const view = fixture();
		const old = timeline({ top: 120, left: 40, width: 400 });
		const next = timeline({ top: 120, left: 40, width: 400 });
		const leaveDone = vi.fn(), enterDone = vi.fn();

		view.motion.onLeave(old.element, leaveDone);
		// 前の TL はスクロールしていた分だけ上にずらして浮かせ、スクロールは先頭へ戻す
		expect(old.element.style.position).toBe('absolute');
		expect(old.element.style.top).toBe('-480px');
		expect(old.element.style.left).toBe('40px');
		expect(old.element.style.width).toBe('400px');
		expect(view.scroller.scrollTop).toBe(0);
		expect(view.scroller.dataset.timelineSwitching).toBe('true');

		view.motion.onEnter(next.element, enterDone);
		expect(next.element.style.transform).toBe('translateX(400px)');
		// 読み込み中の間は、どちらも動かさない
		view.frame(16);
		view.frame(100);
		expect(old.animations).toHaveLength(0);
		expect(next.animations).toHaveLength(0);

		view.ready.add(next.element);
		view.frame(116);
		expect(old.animations[0].frames).toEqual([
			{ transform: 'translateX(0px)', clipPath: 'inset(0px 0px 0px 0px)' },
			{ transform: 'translateX(-400px)', clipPath: 'inset(0px 0px 0px 400px)' },
		]);
		expect(next.animations[0].frames).toEqual([
			{ transform: 'translateX(400px)', clipPath: 'inset(0px 400px 0px 0px)' },
			{ transform: 'translateX(0px)', clipPath: 'inset(0px 0px 0px 0px)' },
		]);

		old.animations[0].finish();
		next.animations[0].finish();
		await settle();
		expect(leaveDone).toHaveBeenCalledTimes(1);
		expect(enterDone).toHaveBeenCalledTimes(1);
		expect(next.element.style.transform).toBe('');
		expect(view.scroller.dataset.timelineSwitching).toBeUndefined();
	});

	it('読み込みが長いときも、待つのは maxWait まで', () => {
		const view = fixture({ maxWait: 200 });
		const old = timeline({ top: 0 });
		const next = timeline({ top: 0 });
		view.motion.onLeave(old.element, vi.fn());
		view.motion.onEnter(next.element, vi.fn());
		view.frame(100);
		expect(next.animations).toHaveLength(0);
		view.frame(201);
		expect(next.animations).toHaveLength(1);
		expect(old.animations).toHaveLength(1);
	});

	it('前のタブへ戻るときは、次の TL が左から入り、前の TL は右へ出る', () => {
		const view = fixture({ direction: -1 });
		const old = timeline({ top: 0, width: 300 });
		const next = timeline({ top: 0, width: 300 });
		view.motion.onLeave(old.element, vi.fn());
		view.motion.onEnter(next.element, vi.fn());
		view.ready.add(next.element);
		view.frame();
		expect(next.animations[0].frames[0]).toEqual({ transform: 'translateX(-300px)', clipPath: 'inset(0px 0px 0px 300px)' });
		expect(old.animations[0].frames[1]).toEqual({ transform: 'translateX(300px)', clipPath: 'inset(0px 300px 0px 0px)' });
	});

	it('まだ見せていない TL からさらに替えたときは、その TL を滑らせずに外す', () => {
		const view = fixture();
		const first = timeline({ top: 0 });
		const second = timeline({ top: 0 });
		const third = timeline({ top: 0 });
		view.motion.onLeave(first.element, vi.fn());
		const secondDone = vi.fn();
		view.motion.onEnter(second.element, secondDone);
		view.motion.onLeave(second.element, vi.fn());
		expect(secondDone).not.toHaveBeenCalled();
		view.motion.onEnter(third.element, vi.fn());
		view.ready.add(third.element);
		view.frame();
		expect(second.animations).toHaveLength(0);
		expect(first.animations).toHaveLength(1);
		expect(third.animations).toHaveLength(1);
	});

	it('入ってくる途中で替えたときは、今の位置から外へ滑らせる', () => {
		const view = fixture();
		const first = timeline({ top: 0, width: 400 });
		const second = timeline({ top: 0, width: 400 });
		const third = timeline({ top: 0, width: 400 });
		view.motion.onLeave(first.element, vi.fn());
		view.motion.onEnter(second.element, vi.fn());
		view.ready.add(second.element);
		view.frame();
		vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 150, 0)' } as CSSStyleDeclaration);
		view.motion.onLeave(second.element, vi.fn());
		expect(second.animations[0].cancel).toHaveBeenCalled();
		expect(second.element.style.transform).toBe('translateX(150px)');
		view.motion.onEnter(third.element, vi.fn());
		view.ready.add(third.element);
		view.frame();
		expect(second.animations[1].frames).toEqual([
			{ transform: 'translateX(150px)', clipPath: 'inset(0px 150px 0px 0px)' },
			{ transform: 'translateX(-400px)', clipPath: 'inset(0px 0px 0px 400px)' },
		]);
	});
});
