/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createTimelineEnterMotion } from './timeline-enter-motion.js';
import type { TimelineEnterDirection } from './timeline-enter-motion.js';

const ROW_HEIGHT = 100;
const VIEWPORT_HEIGHT = 300;

type Animated = { row: string; keyframes: Keyframe[]; options: KeyframeAnimationOptions; finish: () => Promise<void>; cancelled: () => boolean };

let list: HTMLElement;
let animated: Animated[];
let enabled: boolean;
let direction: TimelineEnterDirection;
let hidden: boolean;
let motion: ReturnType<typeof createTimelineEnterMotion>;

/** 位置は並び順だけで決まる */
function row(id: string): HTMLElement {
	const element = window.document.createElement('article');
	element.dataset.noteRemovalId = id;
	element.getBoundingClientRect = () => {
		const index = [...list.children].indexOf(element);
		return new DOMRect(0, index * ROW_HEIGHT, 400, ROW_HEIGHT);
	};
	element.animate = ((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
		let resolve!: () => void;
		let reject!: (reason: Error) => void;
		const finished = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
		let cancelled = false;
		animated.push({
			row: id, keyframes, options,
			finish: async () => { resolve(); await settle(); },
			cancelled: () => cancelled,
		});
		return { finished, cancel: () => { cancelled = true; reject(new Error('cancelled')); } } as unknown as Animation;
	}) as unknown as typeof element.animate;
	return element;
}

async function settle() {
	for (let i = 0; i < 4; i++) await Promise.resolve();
}

function prepend(...ids: string[]) {
	motion.arm();
	motion.capture();
	list.prepend(...ids.map(row));
	motion.play();
}

const entering = () => [...list.querySelectorAll<HTMLElement>('[data-tl-entering]')].map(element => element.dataset.noteRemovalId);

beforeEach(() => {
	animated = [];
	enabled = true;
	direction = 'left';
	hidden = false;
	vi.stubGlobal('innerHeight', VIEWPORT_HEIGHT);
	list = window.document.createElement('div');
	list.getClientRects = () => (hidden ? [] : [new DOMRect(0, 0, 400, 1000)]) as unknown as DOMRectList;
	window.document.body.append(list);
	list.append(...['a', 'b', 'c', 'd', 'e'].map(row));
	motion = createTimelineEnterMotion({ list: () => list, viewport: () => null, enabled: () => enabled, direction: () => direction });
});

afterEach(() => {
	motion.cancel();
	list.remove();
	vi.unstubAllGlobals();
});

describe('timeline enter motion', () => {
	test('新着は横から入り、見えていた投稿だけが元の位置から押し下げられる', () => {
		prepend('new');
		expect(animated.map(item => item.row)).toEqual(['new', 'a', 'b', 'c']);
		// offset が無い 1 つだけの形は「終わりの形」として扱われ、逆向きに動いてしまう
		expect(animated[0].keyframes).toEqual([{ offset: 0, opacity: 0, transform: 'translateX(max(-64px, -100%))' }]);
		expect(animated[1].keyframes).toEqual([{ offset: 0, transform: 'translateY(-100px)' }]);
		for (const item of animated) expect(item.options).toMatchObject({ duration: 700, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
		// 前の動きの途中に次の新着が来ても、重ねて足すので飛ばない
		expect(animated.map(item => item.options.composite)).toEqual(['replace', 'add', 'add', 'add']);
	});

	test.each([
		['top', 'translateY(max(-64px, -100%))'],
		['right', 'translateX(min(64px, 100%))'],
	] as const)('入ってくる向きは設定に従う（%s）', (value, transform) => {
		direction = value;
		prepend('new');
		expect(animated[0].keyframes[0].transform).toBe(transform);
	});

	test('続きの読み込み・合流・入れ替えのように、合図の無い描き直しでは動かさない', () => {
		motion.capture();
		list.append(row('older'));
		list.prepend(row('merged'));
		motion.play();
		expect(animated).toEqual([]);
		expect(entering()).toEqual([]);
	});

	test('合図は次の描き直し 1 回だけに効く', () => {
		prepend('first');
		animated.length = 0;
		motion.capture();
		list.prepend(row('merged'));
		motion.play();
		expect(animated).toEqual([]);
	});

	test('動きを切っているときと、一覧が隠れているときは測りも動かしもしない', () => {
		enabled = false;
		prepend('one');
		enabled = true;
		hidden = true;
		prepend('two');
		expect(animated).toEqual([]);
		expect(entering()).toEqual([]);
	});

	test('新着が無かった描き直しでは動かさない', () => {
		motion.arm();
		motion.capture();
		list.lastElementChild!.remove();
		motion.play();
		expect(animated).toEqual([]);
	});

	test('画面の中に入る新着だけを描かせて動かし、終わったら印を外す', async () => {
		prepend(...Array.from({ length: 12 }, (_, i) => `n${i}`));
		expect(animated.filter(item => item.row.startsWith('n')).map(item => item.row)).toEqual(['n0', 'n1', 'n2']);
		expect(entering()).toEqual(['n0', 'n1', 'n2']);
		await animated.find(item => item.row === 'n1')!.finish();
		expect(entering()).toEqual(['n0', 'n2']);
	});

	test('入る途中で次の新着に押された投稿は、両方の動きが終わるまで描いたままにする', async () => {
		prepend('first');
		const enter = animated[0];
		prepend('second');
		const pushed = animated.findLast(item => item.row === 'first')!;
		expect(pushed).not.toBe(enter);
		await enter.finish();
		expect(entering()).toContain('first');
		await pushed.finish();
		expect(entering()).not.toContain('first');
	});

	test('日付の区切りが付いて要素が替わった投稿は、新着として入れずに押し下げる', () => {
		motion.arm();
		motion.capture();
		list.firstElementChild!.replaceWith(row('a'));
		list.prepend(row('new'));
		motion.play();
		expect(animated.find(item => item.row === 'a')!.keyframes).toEqual([{ offset: 0, transform: 'translateY(-100px)' }]);
	});

	test('途中でやめると、動きも印も残さない', async () => {
		prepend('new');
		motion.cancel();
		expect(animated.every(item => item.cancelled())).toBe(true);
		expect(entering()).toEqual([]);
		await settle();
		// やめたあとの描き直しにも持ち越さない
		animated.length = 0;
		motion.play();
		expect(animated).toEqual([]);
	});

	test('合図のあとで取り消したら、入れ替えは動かさない', () => {
		motion.arm();
		motion.cancel();
		motion.capture();
		list.replaceChildren(row('x'), row('y'));
		motion.play();
		expect(animated).toEqual([]);
	});

	test('チャームの付いた投稿だけ、動きの始まりと終わりを 1 回ずつ知らせる', async () => {
		const heard: string[] = [];
		const listen = (event: Event) => heard.push(`${event.type}:${(event as TransitionEvent).propertyName}:${(event.target as HTMLElement).dataset.noteRemovalId}:${event.bubbles}`);
		for (const element of list.children) {
			element.addEventListener('transitionrun', listen);
			element.addEventListener('transitionend', listen);
		}
		list.children[0].setAttribute('data-note-charm-host', 'on');
		prepend('one');
		prepend('two');
		await settle();
		expect(heard).toEqual(['transitionrun:transform:a:false']);
		const moves = animated.filter(item => item.row === 'a');
		expect(moves).toHaveLength(2);
		await moves[0].finish();
		expect(heard).toHaveLength(1);
		await moves[1].finish();
		expect(heard).toEqual(['transitionrun:transform:a:false', 'transitionend:transform:a:false']);
	});

	test('CSS の zoom の中では、倍率を割り戻して動かす', () => {
		Object.defineProperty(list.children[0], 'offsetHeight', { value: ROW_HEIGHT / 2 });
		prepend('new');
		expect(animated.find(item => item.row === 'a')!.keyframes).toEqual([{ offset: 0, transform: `translateY(${-ROW_HEIGHT / 2}px)` }]);
	});
});
