/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 並べ替えのドラッグ（モック ui/reorder-kit.js の startDrag の写し）。お気に入りの「表示を選ぶ」と、ページを並べる画面（Task 29）が使う。
// 帯をつかむと枠ごと指に付いて動き、指がほかの枠の真ん中を越えたらそこへ入る。離したら onDrop(from, to)。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startDrag } from './reorder-drag.js';

let scroller: HTMLElement;
let rows: HTMLElement;
let slots: HTMLElement[];
/** 次のコマで呼ぶもの（requestAnimationFrame を差し替えて、コマを試しの側で進める） */
let frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;

/** 1 コマ進める（その時点で頼まれていたものだけを呼ぶ） */
function frame() {
	const due = [...frames.values()];
	frames = new Map();
	for (const cb of due) cb(performance.now());
}

/** 枠の上の端を y、高さを 100 に見せる（間は 10） */
function place(el: HTMLElement, top: number) {
	el.getBoundingClientRect = () => {
		const shift = Number(/translateY\((-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? 0);
		const t = top + shift;
		return { top: t, bottom: t + 100, height: 100, left: 0, right: 100, width: 100, x: 0, y: t, toJSON: () => ({}) } as DOMRect;
	};
}

beforeEach(() => {
	scroller = window.document.createElement('div');
	rows = window.document.createElement('div');
	slots = [0, 1, 2].map(i => {
		const s = window.document.createElement('div');
		const bar = window.document.createElement('div');
		bar.className = 'bar';
		const btn = window.document.createElement('button');
		bar.append(btn);
		s.append(bar);
		place(s, i * 110);
		return s;
	});
	rows.append(...slots);
	scroller.append(rows);
	window.document.body.append(scroller);
	scroller.getBoundingClientRect = () => ({ top: -1000, bottom: 1000, height: 2000, left: 0, right: 100, width: 100, x: 0, y: -1000, toJSON: () => ({}) }) as DOMRect;
	frames = new Map();
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
		frames.set(++frameSeq, cb);
		return frameSeq;
	});
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
});
afterEach(() => {
	// 止めたトランジションを次の試しへ持ち越さない
	frame();
	vi.restoreAllMocks();
	scroller.remove();
});

/** 帯（currentTarget）で受けた pointerdown を startDrag に渡す */
function grab(index: number, clientY: number, opts: { button?: number; onButton?: boolean } = {}) {
	const onDrop = vi.fn();
	const bar = slots[index].querySelector<HTMLElement>('.bar')!;
	bar.addEventListener('pointerdown', ev => startDrag({ scroller, rows, slot: slots[index], from: index, event: ev as PointerEvent, onDrop }), { once: true });
	const target = opts.onButton ? bar.querySelector('button')! : bar;
	target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: opts.button ?? 0, clientY }));
	return { bar, onDrop };
}

describe('startDrag', () => {
	test('つかんで下の枠の真ん中を越えて離すと、そこへ入る。動かしている間はつかんだ枠が指に付き、ほかの枠が譲る', () => {
		const { bar, onDrop } = grab(0, 50);
		expect(slots[0].hasAttribute('data-dragging')).toBe(true);
		bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
		expect(slots[0].style.transform).toBe('translateY(250px)');
		// 間の枠はつかんだ枠の高さ＋間（110）だけ上へ譲る
		expect(slots[1].style.transform).toBe('translateY(-110px)');
		expect(slots[2].style.transform).toBe('translateY(-110px)');
		bar.dispatchEvent(new PointerEvent('pointerup', {}));
		expect(onDrop).toHaveBeenCalledWith(0, 2);
		// 離したら、ずらしと印を消す
		expect(slots.map(s => s.style.transform)).toEqual(['', '', '']);
		expect(slots[0].hasAttribute('data-dragging')).toBe(false);
	});

	test('真ん中を越えなければ、どこへも入らない', () => {
		const { bar, onDrop } = grab(1, 160);
		bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 200 }));
		bar.dispatchEvent(new PointerEvent('pointerup', {}));
		expect(onDrop).not.toHaveBeenCalled();
	});

	test('min より前へは入らない（ページを並べる画面の先頭の焚き火など）', () => {
		const onDrop = vi.fn();
		const bar = slots[2].querySelector<HTMLElement>('.bar')!;
		bar.addEventListener('pointerdown', ev => startDrag({ scroller, rows, slot: slots[2], from: 2, event: ev as PointerEvent, onDrop, min: 1 }), { once: true });
		bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientY: 270 }));
		bar.dispatchEvent(new PointerEvent('pointermove', { clientY: -100 }));
		bar.dispatchEvent(new PointerEvent('pointerup', {}));
		expect(onDrop).toHaveBeenCalledWith(2, 1);
	});

	describe('離したあとの収まり（モックは枠を作り直すので、譲った枠が前のずらしから動き直さない）', () => {
		/** 本物の部品と同じく、onDrop のあとのマイクロタスクで並びを組み直す（Vue の鍵付きの v-for はつかんだ枠だけを動かす） */
		function dropMovesLater(onDrop: ReturnType<typeof vi.fn>) {
			onDrop.mockImplementation((from: number, to: number) => {
				queueMicrotask(() => {
					const moved = slots[from];
					const after = slots.filter(slot => slot !== moved);
					after.splice(to, 0, moved);
					rows.append(...after);
				});
			});
		}

		test('入る場所が変わったら、離したときに譲った枠もつかんだ枠もトランジションを止め、組み直しのあと 1 コマで戻す（前の値に戻す）', async () => {
			slots[2].style.transition = 'opacity .1s';
			const { bar, onDrop } = grab(0, 50);
			dropMovesLater(onDrop);
			bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
			bar.dispatchEvent(new PointerEvent('pointerup', {}));
			expect(onDrop).toHaveBeenCalledWith(0, 2);
			expect(slots.map(slot => slot.style.transition)).toEqual(['none', 'none', 'none']);
			expect(slots.map(slot => slot.style.transform)).toEqual(['', '', '']);
			await Promise.resolve();
			expect([...rows.children]).toEqual([slots[1], slots[2], slots[0]]);
			// 組み直した並びがまだ描かれていないので、止めたまま
			expect(slots.map(slot => slot.style.transition)).toEqual(['none', 'none', 'none']);
			frame();
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', 'opacity .1s']);
		});

		test('入る場所が変わらなければ止めない（つかんだ枠は CSS のトランジションでなめらかに戻る）', () => {
			const { bar, onDrop } = grab(1, 160);
			bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 200 }));
			bar.dispatchEvent(new PointerEvent('pointerup', {}));
			expect(onDrop).not.toHaveBeenCalled();
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', '']);
		});

		test('つかみを取り消したとき（pointercancel）も、1 コマで戻す', async () => {
			const { bar, onDrop } = grab(0, 50);
			dropMovesLater(onDrop);
			bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
			bar.dispatchEvent(new PointerEvent('pointercancel', {}));
			expect(slots.map(slot => slot.style.transition)).toEqual(['none', 'none', 'none']);
			await Promise.resolve();
			frame();
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', '']);
		});

		test('戻す前に次のつかみが始まったら、すぐ戻す（止めた値を前の値として覚え込まない）', async () => {
			const first = grab(0, 50);
			first.bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
			first.bar.dispatchEvent(new PointerEvent('pointerup', {}));
			expect(slots.map(slot => slot.style.transition)).toEqual(['none', 'none', 'none']);
			const second = grab(1, 160);
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', '']);
			second.bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 400 }));
			second.bar.dispatchEvent(new PointerEvent('pointerup', {}));
			expect(second.onDrop).toHaveBeenCalledWith(1, 2);
			expect(slots.map(slot => slot.style.transition)).toEqual(['none', 'none', 'none']);
			frame();
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', '']);
		});

		test('戻す前に枠が外されても（部品を外した）、1 コマで戻す', () => {
			const { bar } = grab(0, 50);
			bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
			bar.dispatchEvent(new PointerEvent('pointerup', {}));
			scroller.remove();
			frame();
			expect(slots.map(slot => slot.style.transition)).toEqual(['', '', '']);
		});
	});

	test('帯の中のボタンを押したとき・左ボタンでないときは、つかまない', () => {
		const a = grab(0, 50, { onButton: true });
		expect(slots[0].hasAttribute('data-dragging')).toBe(false);
		a.bar.dispatchEvent(new PointerEvent('pointermove', { clientY: 300 }));
		a.bar.dispatchEvent(new PointerEvent('pointerup', {}));
		expect(a.onDrop).not.toHaveBeenCalled();
		const b = grab(0, 50, { button: 2 });
		expect(slots[0].hasAttribute('data-dragging')).toBe(false);
		b.bar.dispatchEvent(new PointerEvent('pointerup', {}));
		expect(b.onDrop).not.toHaveBeenCalled();
	});
});
