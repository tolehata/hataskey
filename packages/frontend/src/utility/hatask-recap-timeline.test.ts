/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	createHataskRecapReelState,
	createHataskRecapTimeline,
	hataskRecapDrawPath,
	hataskRecapPop,
	hataskRecapRise,
	hataskRecapSway,
	hataskRecapTapAction,
} from './hatask-recap-timeline.js';

describe('場面の時計', () => {
	test('時計は止めた動きの currentTime を合わせ、数え上げは 1-(1-p)^4 で進む', () => {
		const anims: { currentTime: number; pause: () => void; cancel: () => void }[] = [];
		const el = { animate: () => { const a = { currentTime: -1, pause() {}, cancel() {} }; anims.push(a); return a; } } as unknown as Element;
		const tl = createHataskRecapTimeline();
		tl.anim(el, [{ opacity: 0 }, { opacity: 1 }], { dur: 600, delay: 200 });
		tl.anim(el, [{ opacity: 0 }, { opacity: 1 }], { dur: 3200, iterations: Infinity });
		const num = { textContent: '' } as HTMLElement;
		tl.count(num, 1000, { dur: 1000, delay: 500, format: n => String(Math.round(n)) });
		expect(anims.map(a => a.currentTime)).toEqual([0, 0]);
		expect(tl.settle).toBe(1500);
		tl.seek(1000);
		expect(anims.map(a => a.currentTime)).toEqual([1000, 1000]);
		expect(num.textContent).toBe('938');
		tl.seek(5000);
		expect(num.textContent).toBe('1000');
	});

	test('anim は止めて fill: both で作り、cancel で全部取り消す', () => {
		const calls: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
		let paused = 0;
		let cancelled = 0;
		const el = {
			animate: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
				calls.push({ keyframes, options });
				return { currentTime: -1, pause() { paused++; }, cancel() { cancelled++; } };
			},
		} as unknown as Element;
		const tl = createHataskRecapTimeline();
		tl.anim(el, [{ opacity: 0 }, { opacity: 1 }]);
		tl.anim(null, [{ opacity: 0 }]);
		expect(calls).toHaveLength(1);
		expect(calls[0].options).toEqual({ duration: 600, delay: 0, easing: 'cubic-bezier(.2,.75,.2,1)', fill: 'both', iterations: 1 });
		expect(paused).toBe(1);
		tl.cancel();
		expect(cancelled).toBe(1);
	});

	test('count の既定の書式は桁区切り、tick は時刻をそのまま受ける', () => {
		const tl = createHataskRecapTimeline();
		const num = { textContent: '' } as HTMLElement;
		tl.count(num, 12345, { dur: 1000 });
		const seen: number[] = [];
		tl.tick(t => seen.push(t), 2500);
		expect(tl.settle).toBe(2500);
		tl.seek(2000);
		expect(num.textContent).toBe('12,345');
		expect(seen).toEqual([2000]);
	});

	test('小道具はモックと同じ値で動きを作る', () => {
		const calls: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
		const el = {
			animate: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
				calls.push({ keyframes, options });
				return { currentTime: 0, pause() {}, cancel() {} };
			},
		} as unknown as Element;
		const tl = createHataskRecapTimeline();
		hataskRecapRise(tl, el, 100);
		hataskRecapPop(tl, el);
		hataskRecapSway(tl, el, 50);
		expect(calls[0].keyframes[0]).toEqual({ opacity: 0, transform: 'translateY(4cqh)' });
		expect(calls[0].options).toMatchObject({ duration: 620, delay: 100 });
		expect(calls[1].options).toMatchObject({ duration: 680, easing: 'cubic-bezier(.34,1.56,.64,1)' });
		expect(calls[2].options).toMatchObject({ duration: 3200, delay: 50, easing: 'ease-in-out', iterations: Infinity });
		// 回数が 1 の動きだけが settle に数えられる
		expect(tl.settle).toBe(720);

		const path = { getTotalLength: () => 100, style: {} as Record<string, string>, animate: el.animate } as unknown as SVGGeometryElement;
		expect(hataskRecapDrawPath(tl, path, 200, 900, 4)).toBe(400);
		expect(path.style.strokeDasharray).toBe('400');
		expect(calls[3].keyframes).toEqual([{ strokeDashoffset: 400 }, { strokeDashoffset: 0 }]);
		expect(tl.settle).toBe(1100);
	});
});

describe('リールの状態', () => {
	test('リールは長さを越えると次へ、まとめでは止まる', () => {
		const s = createHataskRecapReelState(['cover', 'title', 'summary']);
		// 64 ミリ秒ずつ進める。6000 を越えるまでは none、越えた 1 回だけ advance
		const results: string[] = [];
		for (let i = 0; i < 94; i++) results.push(s.tick(64));
		expect(results.slice(0, 93).every(r => r === 'none')).toBe(true);
		expect(results[93]).toBe('advance');
		expect([s.index, s.elapsed]).toEqual([1, 0]);
		s.goto(2);
		for (let i = 0; i < 200; i++) s.tick(64);
		expect(s.index).toBe(2);
		expect(s.progress(2)).toBe(1);
	});

	test('tick は 1 回に 64 ミリ秒までしか進めない', () => {
		const s = createHataskRecapReelState(['cover', 'summary']);
		expect(s.tick(5000)).toBe('none');
		expect(s.elapsed).toBe(64);
	});

	test('最後の場面に長さがあれば、越えたところで止めて end を返す', () => {
		const s = createHataskRecapReelState(['cover', 'me']);
		s.goto(1);
		for (let i = 0; i < 70; i++) expect(s.tick(64)).toBe('none');
		expect(s.tick(64)).toBe('end');
		expect(s.elapsed).toBe(4500);
		expect(s.progress(1)).toBe(1);
	});

	test('止めている間と案内の間は進まない', () => {
		const s = createHataskRecapReelState(['cover', 'summary']);
		s.setPaused(true);
		s.tick(64);
		expect(s.elapsed).toBe(0);
		s.setPaused(false);
		s.setGuiding(true);
		for (let i = 0; i < 200; i++) s.tick(64);
		expect([s.index, s.elapsed, s.progress(0)]).toEqual([0, 2600, 0]);
	});

	test('はしでは前にも次にも行かない', () => {
		const s = createHataskRecapReelState(['cover', 'summary']);
		expect(s.prev()).toBe(false);
		expect(s.next()).toBe(true);
		expect(s.next()).toBe(false);
		expect(s.prev()).toBe(true);
		expect(s.index).toBe(0);
	});

	test('progress は前を 1、後を 0、今を経過の割合にする', () => {
		const s = createHataskRecapReelState(['cover', 'title', 'summary']);
		s.goto(1);
		for (let i = 0; i < 25; i++) s.tick(64);
		expect([s.progress(0), s.progress(1), s.progress(2)]).toEqual([1, 1600 / 7000, 0]);
	});

	test('左の 3 割は前、ほかは次', () => {
		expect(hataskRecapTapAction(29, 100)).toBe('prev');
		expect(hataskRecapTapAction(30, 100)).toBe('next');
	});
});
