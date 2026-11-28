/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const motion = vi.hoisted(() => ({ on: true }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation: { get value() { return motion.on; } } } } }));

import { HATADY_PAGE_SLIDE, captureHatadyPageSlide } from '@/utility/hatady-page-slide.js';

type Call = { node: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; resolve: () => void; canceled: boolean };
let calls: Call[] = [];
let container: HTMLElement;

beforeEach(() => {
	calls = [];
	motion.on = true;
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
		let resolve = () => {};
		const finished = new Promise<void>(done => { resolve = done; });
		const call: Call = { node: this, frames, options, resolve: () => resolve(), canceled: false };
		calls.push(call);
		return { finished, startTime: null, cancel: () => { call.canceled = true; } } as unknown as Animation;
	} as never;
	container = window.document.createElement('main');
	Object.defineProperty(container, 'clientWidth', { value: 800 });
	Object.defineProperty(container, 'clientHeight', { value: 600 });
	container.innerHTML = '<section id="old"><h1>まえのページ</h1><button>押せる</button></section>';
	window.document.body.append(container);
});
afterEach(() => { container.remove(); vi.unstubAllGlobals(); });

// 旗鯖fork(2026-11-26 利用者の指示)：本の見開きをやめ、左右に滑るフェードで入れ替える
describe('Hatady のページの入れ替え', () => {
	test('前の中身の写しは逆向きへ滑って消え、新しい中身は反対側から滑って出る。写しは押せず読み上げない', async () => {
		const slide = captureHatadyPageSlide(container, 1);
		// 切り替え（新しい中身）
		container.innerHTML = '<section><h1>つぎのページ</h1></section>';
		slide.play();
		const copy = container.querySelector<HTMLElement>('[data-hy-page-leaf]')!;
		expect(copy.textContent).toBe('まえのページ押せる');
		expect(copy.getAttribute('aria-hidden')).toBe('true');
		expect(copy.inert).toBe(true);
		expect(copy.style.pointerEvents).toBe('none');
		expect(copy.querySelector('#old')).toBeNull();
		const [out, incoming] = calls;
		expect(out.node).toBe(copy);
		expect(out.frames).toEqual([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(-${HATADY_PAGE_SLIDE.distance}px)` }]);
		expect(incoming.node.textContent).toBe('つぎのページ');
		expect(incoming.frames).toEqual([{ opacity: 0, transform: `translateX(${HATADY_PAGE_SLIDE.distance}px)` }, { opacity: 1, transform: 'translateX(0)' }]);
		// 本の見開き（3D で回す紙）は出さない
		expect(calls.some(call => JSON.stringify(call.frames).includes('rotateY'))).toBe(false);
		// 写しが消え終わったら外す。入ってくる側の動きは止めない
		out.resolve();
		await Promise.resolve(); await Promise.resolve();
		expect(container.querySelector('[data-hy-page-leaf]')).toBeNull();
		expect(incoming.canceled).toBe(false);
	});

	test('戻る向きは左右が逆。途中で止めると写しも動きも残らない', () => {
		const slide = captureHatadyPageSlide(container, -1);
		container.innerHTML = '<section>まえ</section>';
		slide.play();
		expect(calls[0].frames[1]).toEqual({ opacity: 0, transform: `translateX(${HATADY_PAGE_SLIDE.distance}px)` });
		expect(calls[1].frames[0]).toEqual({ opacity: 0, transform: `translateX(-${HATADY_PAGE_SLIDE.distance}px)` });
		slide.cancel();
		expect(container.querySelector('[data-hy-page-leaf]')).toBeNull();
		expect(calls.every(call => call.canceled)).toBe(true);
	});

	// 2026-11-26：範囲・種別の切り替えでは、一覧の入れ物（待つ間は薄くしている）の中に写しを重ねる
	test('一覧の入れ物の目印と「待つ間は薄く」の印は写しに写さない（二重に薄くならない）', () => {
		container.setAttribute('data-hy-records-list', '');
		container.setAttribute('data-switching', 'true');
		container.setAttribute('aria-busy', 'true');
		const slide = captureHatadyPageSlide(container, 1);
		container.innerHTML = '<section>つぎ</section>';
		slide.play();
		const copy = container.querySelector<HTMLElement>('[data-hy-page-leaf]')!;
		expect(copy.hasAttribute('data-hy-records-list')).toBe(false);
		expect(copy.hasAttribute('data-switching')).toBe(false);
		expect(copy.hasAttribute('aria-busy')).toBe(false);
		// 陽性対照：入れ物そのものの印は残っている
		expect(container.hasAttribute('data-switching')).toBe(true);
	});

	test('動きを減らす設定では何もしない', () => {
		motion.on = false;
		const slide = captureHatadyPageSlide(container, 1);
		slide.play();
		expect(calls).toHaveLength(0);
		expect(container.querySelector('[data-hy-page-leaf]')).toBeNull();
	});
});
