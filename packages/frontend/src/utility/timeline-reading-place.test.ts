/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { createTimelineReadingPlace } from './timeline-reading-place.js';

afterEach(() => { window.document.body.replaceChildren(); });

/** 高さを持ったノートを縦に並べた入れ物。scrollTop と getBoundingClientRect を、並びから計算する */
function fixture(heights: Record<string, number>) {
	const container = window.document.createElement('div');
	const TOP = 40;
	let scrollTop = 0;
	Object.defineProperty(container, 'scrollTop', { get: () => scrollTop, set: (value: number) => { scrollTop = Math.max(0, value); } });
	container.getBoundingClientRect = () => new DOMRect(0, TOP, 400, 600);
	const add = (id: string, height: number, first = false) => {
		heights[id] = height;
		const note = window.document.createElement('article');
		note.setAttribute('data-scroll-anchor', id);
		note.getBoundingClientRect = () => {
			let y = TOP - scrollTop;
			for (let before = note.previousElementSibling; before; before = before.previousElementSibling) y += heights[before.getAttribute('data-scroll-anchor')!];
			return new DOMRect(0, y, 400, heights[id]);
		};
		if (first) container.prepend(note); else container.append(note);
	};
	for (const [id, height] of Object.entries(heights)) add(id, height);
	window.document.body.append(container);
	const frames: (FrameRequestCallback | null)[] = [];
	const onScroll = vi.fn();
	const place = createTimelineReadingPlace({
		container: () => container, onScroll,
		requestFrame: callback => frames.push(callback),
		cancelFrame: handle => { frames[handle - 1] = null; },
	});
	return {
		container, heights, add, place, onScroll,
		paint: () => { const pending = frames.map((callback, index) => ({ callback, index })); for (const { callback, index } of pending) { frames[index] = null; callback?.(0); } },
		waiting: () => frames.filter(callback => callback != null).length,
	};
}

test('離れたときの位置に戻し、変えた位置を知らせる', () => {
	const view = fixture({ a: 100, b: 100, c: 100, d: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.container.scrollTop = 0;
	view.place.restore();
	expect(view.container.scrollTop).toBe(150);
	expect(view.onScroll).toHaveBeenLastCalledWith(150);
});

test('離れている間に上へノートが増えていたら、読んでいたノートに合わせる', () => {
	const view = fixture({ a: 100, b: 100, c: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.container.scrollTop = 0;
	view.add('new', 80, true);
	view.place.restore();
	expect(view.container.scrollTop).toBe(230);
});

test('描かれて高さが変わった分は、2 つ先の描画で 1 回だけ直す', () => {
	const view = fixture({ a: 100, b: 100, c: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.container.scrollTop = 0;
	view.place.restore();
	view.heights.a = 160;
	view.paint();
	expect(view.container.scrollTop).toBe(150);
	view.paint();
	expect(view.container.scrollTop).toBe(210);
	expect(view.onScroll).toHaveBeenLastCalledWith(210);
	view.heights.a = 300;
	view.paint();
	view.paint();
	expect(view.container.scrollTop).toBe(210);
	expect(view.waiting()).toBe(0);
});

test('直す前に位置が動いていたら（利用者のスクロールなど）、触らない', () => {
	const view = fixture({ a: 100, b: 100, c: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.place.restore();
	view.heights.a = 160;
	view.paint();
	view.container.scrollTop = 175;
	view.paint();
	expect(view.container.scrollTop).toBe(175);
});

test('先頭にいたときは先頭のまま。上に増えたノートの分は動かさない', () => {
	const view = fixture({ a: 100, b: 100 });
	view.place.save();
	view.add('new', 80, true);
	view.place.restore();
	expect(view.container.scrollTop).toBe(0);
	expect(view.waiting()).toBe(0);
});

test('控えは 1 回で使い切り、捨てたら戻さない', () => {
	const view = fixture({ a: 100, b: 100, c: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.place.discard();
	view.container.scrollTop = 0;
	view.place.restore();
	expect(view.container.scrollTop).toBe(0);
	view.container.scrollTop = 150;
	view.place.save();
	view.place.restore();
	view.place.discard();
	expect(view.waiting()).toBe(0);
	view.container.scrollTop = 0;
	view.place.restore();
	expect(view.container.scrollTop).toBe(0);
});

test('読んでいたノートが消えていても、位置の数字では戻す', () => {
	const view = fixture({ a: 100, b: 100, c: 100, d: 100 });
	view.container.scrollTop = 150;
	view.place.save();
	view.container.scrollTop = 0;
	view.container.querySelector('[data-scroll-anchor="b"]')!.remove();
	view.place.restore();
	expect(view.container.scrollTop).toBe(150);
});
