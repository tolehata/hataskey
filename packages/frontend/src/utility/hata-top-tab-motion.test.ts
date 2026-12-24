/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHataTopTabIndicator, createHataTopTabRevealHooks, cubicBezier, hataTopTabEase, lerpTopTabRect, measureTopTab } from './hata-top-tab-motion.js';

afterEach(() => {
	window.document.body.replaceChildren();
	vi.restoreAllMocks();
});

function tab(geometry: { x: number; width: number; y?: number; height?: number }) {
	const element = window.document.createElement('button');
	window.document.body.append(element);
	const box = { y: 0, height: 40, ...geometry };
	Object.defineProperty(element, 'offsetLeft', { get: () => box.x });
	Object.defineProperty(element, 'offsetTop', { get: () => box.y });
	Object.defineProperty(element, 'offsetWidth', { get: () => box.width });
	Object.defineProperty(element, 'offsetHeight', { get: () => box.height });
	return { element, box };
}

function indicatorFixture(motion = true) {
	const indicator = window.document.createElement('span');
	let time = 0;
	let handle = 0;
	const frames = new Map<number, FrameRequestCallback>();
	const controller = createHataTopTabIndicator({
		indicator: () => indicator,
		motion: () => motion,
		duration: 100,
		now: () => time,
		requestFrame: callback => { frames.set(++handle, callback); return handle; },
		cancelFrame: id => { frames.delete(id); },
	});
	const advance = (to: number) => {
		time = to;
		const pending = [...frames.values()];
		frames.clear();
		for (const callback of pending) callback(time);
	};
	const rect = () => ({ transform: indicator.style.transform, width: indicator.style.width, visible: indicator.dataset.visible });
	return { indicator, controller, advance, rect, setMotion: (value: boolean) => { motion = value; } };
}

describe('上のナビバーのタブの動き', () => {
	it('CSS と同じ曲線で、端は 0 と 1、途中は増え続ける', () => {
		const linear = cubicBezier(0, 0, 1, 1);
		expect(linear(0.3)).toBeCloseTo(0.3, 4);
		expect(hataTopTabEase(0)).toBe(0);
		expect(hataTopTabEase(1)).toBe(1);
		let last = 0;
		for (let x = 0.05; x < 1; x += 0.05) {
			const y = hataTopTabEase(x);
			expect(y).toBeGreaterThan(last);
			last = y;
		}
		// 出だしが速く、終わりがゆっくり
		expect(hataTopTabEase(0.25)).toBeGreaterThan(0.6);
	});

	it('位置と大きさを割合で混ぜる', () => {
		expect(lerpTopTabRect({ x: 0, y: 0, width: 40, height: 40 }, { x: 100, y: 0, width: 90, height: 40 }, 0.5))
			.toEqual({ x: 50, y: 0, width: 65, height: 40 });
	});

	it('隠れていて大きさが 0 のタブは測らない', () => {
		expect(measureTopTab(null)).toBeNull();
		expect(measureTopTab(tab({ x: 10, width: 0 }).element)).toBeNull();
		expect(measureTopTab(tab({ x: 10, width: 40 }).element)).toEqual({ x: 10, y: 0, width: 40, height: 40 });
	});

	it('初めは行き先にそのまま置き、次のタブへは前の位置から滑る', () => {
		const view = indicatorFixture();
		const home = tab({ x: 0, width: 90 });
		const local = tab({ x: 92, width: 40 });
		view.controller.moveTo(home.element);
		expect(view.rect()).toEqual({ transform: 'translate(0px, 0px)', width: '90px', visible: 'true' });

		view.controller.moveTo(local.element);
		// 名前が伸びる途中でも、行き先の今の幅を毎回測り直して追う
		local.box.width = 60;
		view.advance(50);
		const middle = Number.parseFloat(view.indicator.style.transform.slice('translate('.length));
		expect(middle).toBeGreaterThan(0);
		expect(middle).toBeLessThan(92);
		local.box.width = 90; local.box.x = 42;
		view.advance(100);
		expect(view.rect()).toEqual({ transform: 'translate(42px, 0px)', width: '90px', visible: 'true' });
		view.advance(200);
		expect(view.rect().transform).toBe('translate(42px, 0px)');
	});

	it('スワイプの間は、指の進み具合のぶんだけ隣のタブへ寄る', () => {
		const view = indicatorFixture();
		const home = tab({ x: 0, width: 90 });
		const local = tab({ x: 92, width: 40 });
		view.controller.moveTo(home.element);
		view.controller.drag(local.element, 0.5);
		expect(view.rect()).toEqual({ transform: 'translate(46px, 0px)', width: '65px', visible: 'true' });
		view.controller.drag(local.element, 3);
		expect(view.rect()).toEqual({ transform: 'translate(92px, 0px)', width: '40px', visible: 'true' });
		// 寄せている間は、大きさの変化の合図で元へ飛ばない
		view.controller.sync();
		expect(view.rect().transform).toBe('translate(92px, 0px)');
	});

	it('指を離してタブが替わらなければ、寄せた所から元のタブへ滑って戻る', () => {
		const view = indicatorFixture();
		const home = tab({ x: 0, width: 90 });
		const local = tab({ x: 92, width: 40 });
		view.controller.moveTo(home.element);
		view.controller.drag(local.element, 0.5);
		view.controller.release();
		view.advance(50);
		const middle = Number.parseFloat(view.indicator.style.transform.slice('translate('.length));
		expect(middle).toBeGreaterThan(0);
		expect(middle).toBeLessThan(46);
		view.advance(100);
		expect(view.rect()).toEqual({ transform: 'translate(0px, 0px)', width: '90px', visible: 'true' });
	});

	it('指を離してタブが替われば、寄せた所からそのまま隣へ滑る', () => {
		const view = indicatorFixture();
		const home = tab({ x: 0, width: 90 });
		const local = tab({ x: 92, width: 40 });
		view.controller.moveTo(home.element);
		view.controller.drag(local.element, 0.5);
		view.controller.moveTo(local.element);
		view.controller.release();
		view.advance(1);
		expect(Number.parseFloat(view.indicator.style.transform.slice('translate('.length))).toBeGreaterThanOrEqual(46);
		view.advance(100);
		expect(view.rect()).toEqual({ transform: 'translate(92px, 0px)', width: '40px', visible: 'true' });
	});

	it('隣が無い・動きを切っているときは、スワイプしても動かさない', () => {
		const view = indicatorFixture();
		const home = tab({ x: 0, width: 90 });
		const local = tab({ x: 92, width: 40 });
		view.controller.moveTo(home.element);
		view.controller.drag(null, 0.5);
		view.controller.drag(home.element, 0.5);
		expect(view.rect().transform).toBe('translate(0px, 0px)');
		view.setMotion(false);
		view.controller.drag(local.element, 0.5);
		view.controller.release();
		expect(view.rect()).toEqual({ transform: 'translate(0px, 0px)', width: '90px', visible: 'true' });
	});

	it('途中で別のタブを選んだら、その時の位置から向きを変える', () => {
		const view = indicatorFixture();
		const a = tab({ x: 0, width: 40 });
		const b = tab({ x: 100, width: 40 });
		const c = tab({ x: 200, width: 40 });
		view.controller.moveTo(a.element);
		view.controller.moveTo(b.element);
		view.advance(50);
		const turned = Number.parseFloat(view.indicator.style.transform.slice('translate('.length));
		view.controller.moveTo(c.element);
		expect(Number.parseFloat(view.indicator.style.transform.slice('translate('.length))).toBeCloseTo(turned, 5);
		view.advance(150);
		expect(view.rect().transform).toBe('translate(200px, 0px)');
	});

	it('動きを切っているときは、すぐ行き先に置く', () => {
		const view = indicatorFixture(false);
		const a = tab({ x: 0, width: 40 });
		const b = tab({ x: 100, width: 80 });
		view.controller.moveTo(a.element);
		view.controller.moveTo(b.element);
		expect(view.rect()).toEqual({ transform: 'translate(100px, 0px)', width: '80px', visible: 'true' });
	});

	it('タブでない画面では消え、戻ったときは滑らずにその場へ出る', () => {
		const view = indicatorFixture();
		const a = tab({ x: 0, width: 40 });
		const b = tab({ x: 100, width: 80 });
		view.controller.moveTo(a.element);
		view.controller.moveTo(null);
		expect(view.rect().visible).toBe('false');
		view.controller.moveTo(b.element);
		expect(view.rect()).toEqual({ transform: 'translate(100px, 0px)', width: '80px', visible: 'true' });
	});

	it('ナビバーが隠れている間に選んだタブは、出てきたときに合わせ直す', () => {
		const view = indicatorFixture();
		const a = tab({ x: 0, width: 0 });
		view.controller.moveTo(a.element);
		expect(view.rect().visible).toBe('false');
		a.box.width = 70;
		view.controller.sync();
		expect(view.rect()).toEqual({ transform: 'translate(0px, 0px)', width: '70px', visible: 'true' });
	});
});

describe('タブの名前の出入り', () => {
	function label(width: number) {
		const element = window.document.createElement('span');
		element.style.marginInlineStart = '6px';
		window.document.body.append(element);
		Object.defineProperty(element, 'offsetWidth', { get: () => width });
		const animations: Array<{ frames: Keyframe[]; finish: () => void; cancel: ReturnType<typeof vi.fn> }> = [];
		element.animate = vi.fn((frames: Keyframe[]) => {
			let finish!: () => void;
			const finished = new Promise<void>(resolve => { finish = resolve; });
			const cancel = vi.fn();
			animations.push({ frames, finish, cancel });
			return { finished, cancel } as unknown as Animation;
		}) as unknown as typeof element.animate;
		return { element, animations };
	}

	it('動きを切っているときは、すぐに出し入れする', () => {
		const hooks = createHataTopTabRevealHooks({ motion: () => false });
		const { element } = label(80);
		const done = vi.fn();
		hooks.onEnter(element, done);
		hooks.onLeave(element, done);
		expect(done).toHaveBeenCalledTimes(2);
		expect(element.animate).not.toHaveBeenCalled();
	});

	it('幅と前の空きを 0 から伸ばし、終わってから知らせる', async () => {
		const hooks = createHataTopTabRevealHooks({ motion: () => true });
		const { element, animations } = label(80);
		const done = vi.fn();
		hooks.onEnter(element, done);
		expect(animations[0].frames).toEqual([
			{ width: '0px', marginInlineStart: '0px', opacity: 0 },
			{ width: '80px', marginInlineStart: '6px', opacity: 1 },
		]);
		expect(done).not.toHaveBeenCalled();
		animations[0].finish();
		await Promise.resolve();
		expect(done).toHaveBeenCalledTimes(1);
	});

	it('出ている途中で消すときは、前の動きを止めて今の幅から縮める', () => {
		const hooks = createHataTopTabRevealHooks({ motion: () => true });
		const { element, animations } = label(30);
		hooks.onEnter(element, vi.fn());
		hooks.onLeave(element, vi.fn());
		expect(animations[0].cancel).toHaveBeenCalled();
		expect(animations[1].frames[0]).toMatchObject({ width: '30px' });
		expect(animations[1].frames[1]).toEqual({ width: '0px', marginInlineStart: '0px', opacity: 0 });
	});
});
