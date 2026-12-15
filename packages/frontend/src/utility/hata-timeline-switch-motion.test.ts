/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHataTimelineSwitchMotion, readTranslateX, TIMELINE_SWITCH_EASING } from './hata-timeline-switch-motion.js';

afterEach(() => {
	window.document.body.replaceChildren();
	vi.restoreAllMocks();
});

type Recorded = { frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void; cancel: ReturnType<typeof vi.fn> };

function fixture(options: { motion?: boolean; direction?: 1 | -1; scrollTop?: number } = {}) {
	const scroller = window.document.createElement('div');
	const stage = window.document.createElement('div');
	scroller.append(stage);
	window.document.body.append(scroller);
	scroller.scrollTop = options.scrollTop ?? 600;
	const view = { direction: options.direction ?? 1 as 1 | -1, stageTop: 100 };
	// 枠は、スクロールの分だけ上へずれて見える
	stage.getBoundingClientRect = () => ({ top: view.stageTop - scroller.scrollTop }) as DOMRect;
	const frames = new Map<number, FrameRequestCallback>();
	let handle = 0;
	const motion = createHataTimelineSwitchMotion({
		motion: () => options.motion ?? true,
		direction: () => view.direction,
		scroller: () => scroller,
		requestFrame: callback => { frames.set(++handle, callback); return handle; },
		cancelFrame: id => { frames.delete(id); },
	});
	const frame = () => {
		const pending = [...frames.values()];
		frames.clear();
		for (const callback of pending) callback(0);
	};
	const timeline = (width = 400) => {
		const element = window.document.createElement('div');
		const animations: Recorded[] = [];
		Object.defineProperty(element, 'offsetWidth', { get: () => width });
		element.animate = vi.fn((keyframes: Keyframe[], animationOptions: KeyframeAnimationOptions) => {
			let finish!: () => void;
			const finished = new Promise<void>(resolve => { finish = resolve; });
			const cancel = vi.fn();
			animations.push({ frames: keyframes, options: animationOptions, finish, cancel });
			return { finished, cancel } as unknown as Animation;
		}) as unknown as typeof element.animate;
		stage.append(element);
		return { element, animations };
	};
	return { scroller, motion, frame, timeline, view };
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));
const path = (from: number, to: number) => [{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }];

describe('タイムラインの切り替えの動き', () => {
	it('動きを切っているときは、すぐに入れ替え、指にもついてこない', () => {
		const view = fixture({ motion: false });
		const old = view.timeline(), next = view.timeline();
		const leaveDone = vi.fn(), enterDone = vi.fn();
		view.motion.drag(old.element, -50);
		expect(old.element.style.transform).toBe('');
		view.motion.onLeave(old.element, leaveDone);
		view.motion.onEnter(next.element, enterDone);
		expect(leaveDone).toHaveBeenCalled();
		expect(enterDone).toHaveBeenCalled();
		expect(old.element.animate).not.toHaveBeenCalled();
		expect(view.scroller.scrollTop).toBe(600);
	});

	it('前の TL を見えていた高さに残し、次の描画で、並んだまま一緒に滑らせる', async () => {
		const view = fixture();
		const old = view.timeline(), next = view.timeline();
		const leaveDone = vi.fn(), enterDone = vi.fn();
		view.motion.onLeave(old.element, leaveDone);
		expect(old.element.style.position).toBe('absolute');
		expect(old.element.style.top).toBe('-600px');
		expect(view.scroller.scrollTop).toBe(0);
		expect(view.scroller.dataset.timelineSwitching).toBe('true');
		view.motion.onEnter(next.element, enterDone);
		expect(next.element.style.transform).toBe('translateX(424px)');

		// 読み込みは待たない
		view.frame();
		// transform 以外を一緒に動かすと、合成だけで滑らせられずにコマが落ちる
		expect(old.animations[0].frames).toEqual(path(0, -424));
		expect(next.animations[0].frames).toEqual(path(424, 0));
		for (const item of [old, next]) expect(item.animations[0].options).toMatchObject({ duration: 300, easing: TIMELINE_SWITCH_EASING });

		old.animations[0].finish();
		next.animations[0].finish();
		await settle();
		expect(leaveDone).toHaveBeenCalledTimes(1);
		expect(enterDone).toHaveBeenCalledTimes(1);
		for (const item of [old, next]) expect(item.element.getAttribute('style') ?? '').toBe('');
		expect(view.scroller.dataset.timelineSwitching).toBeUndefined();
	});

	it('前のタブへ戻るときは、次の TL が左から入り、前の TL は右へ出る', () => {
		const view = fixture({ direction: -1 });
		const old = view.timeline(300), next = view.timeline(300);
		view.motion.onLeave(old.element, vi.fn());
		view.motion.onEnter(next.element, vi.fn());
		view.frame();
		expect(old.animations[0].frames).toEqual(path(0, 324));
		expect(next.animations[0].frames).toEqual(path(-324, 0));
	});

	it('固定の投稿欄が引っ込んで枠の位置が変わっても、前の TL の高さはずれない', () => {
		const view = fixture();
		const old = view.timeline(), next = view.timeline();
		view.motion.onLeave(old.element, vi.fn());
		view.motion.onEnter(next.element, vi.fn());
		view.view.stageTop = 20;
		view.frame();
		expect(old.element.style.top).toBe('-520px');
	});

	it('替わった瞬間に控えたスクロールの位置を使う', () => {
		const view = fixture();
		const old = view.timeline();
		view.motion.prepare();
		view.scroller.scrollTop = 0;
		view.motion.onLeave(old.element, vi.fn());
		expect(old.element.style.top).toBe('-600px');
	});

	it('指についてきた TL は、離した位置から続けて滑り、次の TL もその隣から入る', () => {
		const view = fixture();
		const old = view.timeline(), next = view.timeline();
		view.motion.drag(old.element, -90);
		expect(old.element.style.transform).toBe('translateX(-90px)');
		expect(view.scroller.dataset.timelineSwitching).toBe('true');
		// 指を離したときは、move（タブの切り替え）→ release → 画面の書き換え の順に進む
		view.motion.release();
		view.motion.onLeave(old.element, vi.fn());
		view.motion.onEnter(next.element, vi.fn());
		view.frame();
		expect(old.animations).toHaveLength(1);
		expect(old.animations[0].frames).toEqual(path(-90, -424));
		expect(next.animations[0].frames).toEqual(path(334, 0));
	});

	it('タブが替わらなければ、離した位置から元へ戻す', async () => {
		const view = fixture();
		const old = view.timeline();
		view.motion.drag(old.element, -30);
		view.motion.release();
		view.frame();
		expect(old.animations[0].frames).toEqual(path(-30, 0));
		old.animations[0].finish();
		await settle();
		expect(old.element.getAttribute('style') ?? '').toBe('');
		expect(view.scroller.dataset.timelineSwitching).toBeUndefined();
		expect(view.scroller.scrollTop).toBe(600);
	});

	it('引いた分を、ハイライトの出入りへ引き渡す', () => {
		const view = fixture();
		const old = view.timeline();
		view.motion.drag(old.element, 40);
		view.motion.release();
		expect(view.motion.handOver()).toBe(40);
		expect(old.element.style.transform).toBe('');
		view.frame();
		expect(old.animations).toHaveLength(0);
		expect(view.motion.handOver()).toBe(0);
	});

	it('隠れている TL は、動かさずスクロールにも触らない', () => {
		const view = fixture();
		const hidden = view.timeline();
		hidden.element.style.display = 'none';
		const leaveDone = vi.fn(), enterDone = vi.fn();
		view.motion.onLeave(hidden.element, leaveDone);
		view.motion.onEnter(hidden.element, enterDone);
		expect(leaveDone).toHaveBeenCalled();
		expect(enterDone).toHaveBeenCalled();
		expect(view.scroller.scrollTop).toBe(600);
	});

	it('まだ見せていない TL からさらに替えたときは、その TL を滑らせずに外す', () => {
		const view = fixture();
		const first = view.timeline(), second = view.timeline(), third = view.timeline();
		view.motion.onLeave(first.element, vi.fn());
		view.motion.onEnter(second.element, vi.fn());
		const secondLeft = vi.fn();
		view.motion.onLeave(second.element, secondLeft);
		expect(secondLeft).toHaveBeenCalled();
		view.motion.onEnter(third.element, vi.fn());
		view.frame();
		expect(second.animations).toHaveLength(0);
		expect(first.animations).toHaveLength(1);
		expect(third.animations).toHaveLength(1);
	});

	it('入ってくる途中で替えたときは、今の位置から外へ滑らせる', () => {
		const view = fixture();
		const first = view.timeline(), second = view.timeline(), third = view.timeline();
		view.motion.onLeave(first.element, vi.fn());
		view.motion.onEnter(second.element, vi.fn());
		view.frame();
		vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 150, 0)' } as CSSStyleDeclaration);
		view.motion.onLeave(second.element, vi.fn());
		expect(second.animations[0].cancel).toHaveBeenCalled();
		view.motion.onEnter(third.element, vi.fn());
		view.frame();
		expect(second.animations[1].frames).toEqual(path(150, -424));
		expect(third.animations[0].frames).toEqual(path(574, 0));
	});

	it('出ていく途中の入れ物（CTL）へ戻ったら、今の位置から引き返す', async () => {
		const view = fixture();
		const ctl = view.timeline();
		const leaveDone = vi.fn();
		view.motion.onLeave(ctl.element, leaveDone);
		view.frame();
		const computed = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, -200, 0)' } as CSSStyleDeclaration);
		view.motion.onEnter(ctl.element, vi.fn());
		computed.mockRestore();
		expect(ctl.element.style.position).toBe('');
		view.frame();
		expect(ctl.animations[1].frames).toEqual(path(-200, 0));
	});

	it('画面を離れるときは、途中の動きを片付ける', () => {
		const view = fixture();
		const old = view.timeline(), next = view.timeline();
		const leaveDone = vi.fn(), enterDone = vi.fn();
		view.motion.onLeave(old.element, leaveDone);
		view.motion.onEnter(next.element, enterDone);
		view.frame();
		view.motion.dispose();
		expect(leaveDone).toHaveBeenCalledTimes(1);
		expect(enterDone).toHaveBeenCalledTimes(1);
		expect(view.scroller.dataset.timelineSwitching).toBeUndefined();
	});

	it('指数の書き方の小さなずれも読む', () => {
		vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 6.45e-05, 0)' } as CSSStyleDeclaration);
		expect(readTranslateX(window.document.createElement('div'))).toBeCloseTo(0, 3);
	});
});
