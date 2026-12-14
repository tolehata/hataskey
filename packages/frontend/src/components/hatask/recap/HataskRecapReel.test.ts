/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HataskRecapReel from './HataskRecapReel.vue';
import type { HataskRecapResult } from '@/utility/hatask-recap.js';
import { HATASK_RECAP_SCENE_IDS } from '@/utility/hatask-recap.js';
import { miLocalStorage } from '@/local-storage.js';

// os.ts と同じ層ごとの数え方（層ごとに別の数を、取るたびに 100 足す）
const zIndexes = vi.hoisted(() => ({ veryLow: 500000, low: 1000000, middle: 2000000, high: 3000000 }));
const claimZIndex = vi.hoisted(() => vi.fn());
vi.mock('@/os.js', () => ({ claimZIndex }));
vi.mock('@/utility/focus-trap.js', () => ({ focusTrap: () => ({ release: () => {} }) }));

// 場面の部品は、id を data-scene に出し、時計が合わせた時刻（seek の t）を覚えるだけの物に差しかえる。
// まとめの場面だけは、最初から・作り直すのボタンを持つ。
const seen = vi.hoisted(() => ({ t: [] as number[] }));
vi.mock('./scenes/index.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./scenes/index.js')>();
	const { defineComponent, h: hh, onMounted } = await import('vue');
	const { HATASK_RECAP_SCENE_IDS: ids } = await import('@/utility/hatask-recap.js');
	const make = (id: string) => defineComponent({
		props: ['ctx', 'tl'],
		emits: ['replay', 'remake'],
		setup(props, { emit }) {
			onMounted(() => { props.tl.tick((t: number) => { seen.t.push(t); }); });
			return () => hh('div', { class: 'rc-scene', 'data-scene': id }, [
				hh('h2', { 'data-recap-heading': '' }, id),
				id === 'summary' ? hh('button', { 'data-act': 'replay', onClick: () => emit('replay') }) : null,
				id === 'summary' ? hh('button', { 'data-act': 'remake', onClick: () => emit('remake') }) : null,
			]);
		},
	});
	return { ...actual, HATASK_RECAP_SCENE_COMPONENTS: Object.fromEntries(ids.map(id => [id, make(id)])) };
});

const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

// Task 1 の試しと同じ形。数字はどれも 0 でないので、20 の場面がすべて出る
const full: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months, hours, weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 3, failed: 1, blocked: 2 },
		features: [
			{ key: 'todo', days: 30 }, { key: 'cal', days: 20 }, { key: 'mood', days: 15 },
			{ key: 'meal', days: 10 }, { key: 'hatady', days: 5 }, { key: 'garden', days: 2 },
		],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 99999, months, hours },
		activePeak: { count: 80, at: '2026-08-24T13:00:00.000Z', hours },
		reactions: [{ reaction: ':a:', count: 5 }, { reaction: ':b:', count: 4 }, { reaction: ':c:', count: 3 }],
		utage: { succeeded: 10, failed: 2 },
		flowers: { harvested: 100, drops: 200, festivalsBloomed: 3 },
		newcomers: 12,
	},
};

// happy-dom には Web Animations が無いので、止めた偽物を返す
const realAnimate = Element.prototype.animate;

function fakeAnimate(): Animation {
	return { currentTime: 0, pause() {}, play() {}, cancel() {}, onfinish: null, finished: Promise.resolve() } as unknown as Animation;
}

const cleanups: (() => void)[] = [];
beforeEach(() => {
	zIndexes.veryLow = 500000; zIndexes.low = 1000000; zIndexes.middle = 2000000; zIndexes.high = 3000000;
	claimZIndex.mockImplementation((priority: keyof typeof zIndexes = 'low') => { zIndexes[priority] += 100; return zIndexes[priority]; });
	vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'performance'] });
	Element.prototype.animate = fakeAnimate;
	seen.t = [];
});
afterEach(() => {
	cleanups.splice(0).forEach(fn => fn());
	Element.prototype.animate = realAnimate;
	vi.useRealTimers();
	miLocalStorage.removeItem('hatask-recap-guide-v1');
});

function mountReel(props: { recap: HataskRecapResult; startAt?: number; motion?: boolean }) {
	const events: Record<string, unknown[][]> = {};
	const on = (name: string) => (...args: unknown[]) => { (events[name] ??= []).push(args); };
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const app = createApp({
		render: () => h(HataskRecapReel, {
			theme: 'day',
			motion: true,
			serverName: 'Hataskey',
			host: 'hatasaba.example',
			user: { name: 'test', username: 'test', avatarUrl: null },
			...props,
			onClosed: on('closed'),
			onRemake: on('remake'),
		}),
	});
	app.mount(host);
	let alive = true;
	const unmount = () => {
		if (!alive) return;
		alive = false;
		app.unmount();
		host.remove();
	};
	cleanups.push(unmount);
	return { el: host, emitted: (name: string) => events[name], unmount };
}

// いまの場面（溶けて外れる途中の場面は数えない）
function scene(el: HTMLElement): string | null {
	return el.querySelector('[data-scene]:not([data-leaving])')?.getAttribute('data-scene') ?? null;
}

function press(key: string): void {
	window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function pointer(el: HTMLElement, type: string, at: { x: number; y: number }, o: { button?: number; isPrimary?: boolean } = {}): void {
	const reel = el.querySelector<HTMLElement>('.rc-reel')!;
	reel.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 700, width: 400, height: 700, x: 0, y: 0, toJSON: () => ({}) });
	reel.dispatchEvent(new PointerEvent(type, { clientX: at.x, clientY: at.y, bubbles: true, cancelable: true, pointerId: 1, button: o.button ?? 0, isPrimary: o.isPrimary ?? true }));
}

describe('HataskRecapReel', () => {
	test('あとから開くふつうの窓（投稿欄など）は、リールの上に重なる', () => {
		const { el } = mountReel({ recap: full });
		const reelZ = Number(el.querySelector<HTMLElement>('.hataskRecap')!.style.zIndex);
		expect(reelZ).toBeGreaterThan(0);
		// 投稿欄の MkModal が取るのと同じ（既定の low）
		expect(claimZIndex('low')).toBeGreaterThan(reelZ);
	});

	test('キーで進み、戻り、止め、閉じる', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el, emitted } = mountReel({ recap: full });
		expect(scene(el)).toBe('cover');
		press('ArrowRight'); await nextTick();
		expect(scene(el)).toBe('server-notes');
		press('ArrowLeft'); await nextTick();
		expect(scene(el)).toBe('cover');
		press(' '); await nextTick();
		expect(el.querySelector('[data-paused="true"]')).not.toBeNull();
		press('Escape'); await nextTick();
		expect(emitted('closed')).toHaveLength(1);
	});

	test('場面の数だけ棒があり、時間が過ぎると次へ進む', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el } = mountReel({ recap: full });
		expect(el.querySelectorAll('.rc-bar')).toHaveLength(20);
		vi.advanceTimersByTime(6200); await nextTick();
		expect(scene(el)).toBe('server-notes');
	});

	test('左の 3 割を押すと前、長押しで止まり、下へ払うと閉じる', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el, emitted } = mountReel({ recap: full, startAt: 2 });
		pointer(el, 'pointerdown', { x: 10, y: 300 }); pointer(el, 'pointerup', { x: 10, y: 300 }); await nextTick();
		expect(scene(el)).toBe('server-notes');
		pointer(el, 'pointerdown', { x: 200, y: 300 }); vi.advanceTimersByTime(300); await nextTick();
		expect(el.querySelector('[data-paused="true"]')).not.toBeNull();
		pointer(el, 'pointerup', { x: 200, y: 300 }); await nextTick();
		expect(el.querySelector('[data-paused="true"]')).toBeNull();
		pointer(el, 'pointerdown', { x: 200, y: 100 }); pointer(el, 'pointerup', { x: 200, y: 260 }); await nextTick();
		expect(emitted('closed')).toHaveLength(1);
	});

	test('ゆっくり下へ払っても閉じる（長押しより払いを先に見る）', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el, emitted } = mountReel({ recap: full });
		pointer(el, 'pointerdown', { x: 200, y: 100 }); vi.advanceTimersByTime(300); await nextTick();
		pointer(el, 'pointerup', { x: 200, y: 260 }); await nextTick();
		expect(emitted('closed')).toHaveLength(1);
	});

	test('押したまま動かしたら、長押しで止めない', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el, emitted } = mountReel({ recap: full });
		pointer(el, 'pointerdown', { x: 200, y: 100 });
		pointer(el, 'pointermove', { x: 200, y: 130 });
		vi.advanceTimersByTime(300); await nextTick();
		expect(el.querySelector('[data-paused="true"]')).toBeNull();
		pointer(el, 'pointerup', { x: 200, y: 260 }); await nextTick();
		expect(emitted('closed')).toHaveLength(1);
	});

	test('主でない押下（右ボタン・2 本目の指）は無視する', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el } = mountReel({ recap: full, startAt: 2 });
		pointer(el, 'pointerdown', { x: 10, y: 300 }, { button: 2 }); pointer(el, 'pointerup', { x: 10, y: 300 }, { button: 2 }); await nextTick();
		expect(scene(el)).toBe('server-hours');
		pointer(el, 'pointerdown', { x: 10, y: 300 }, { isPrimary: false }); pointer(el, 'pointerup', { x: 10, y: 300 }, { isPrimary: false }); await nextTick();
		expect(scene(el)).toBe('server-hours');
		pointer(el, 'pointerdown', { x: 10, y: 300 }); pointer(el, 'pointerup', { x: 10, y: 300 }); await nextTick();
		expect(scene(el)).toBe('server-notes');
	});

	test('フォーカスしたボタンの上の Space と Enter は、ボタンに任せる', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el, emitted } = mountReel({ recap: full });
		const closeButton = el.querySelector<HTMLButtonElement>('.rc-close')!;
		closeButton.focus();
		const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
		closeButton.dispatchEvent(space); await nextTick();
		expect(el.querySelector('[data-paused="true"]')).toBeNull();
		expect(space.defaultPrevented).toBe(false);
		const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
		closeButton.dispatchEvent(enter); await nextTick();
		expect(enter.defaultPrevented).toBe(false);
		// ボタンの上でも、矢印と Esc はリールが受ける
		closeButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); await nextTick();
		expect(scene(el)).toBe('server-notes');
		closeButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await nextTick();
		expect(emitted('closed')).toHaveLength(1);
	});

	test('案内ははじめての 1 回だけ。案内の間はキーで進まない', async () => {
		miLocalStorage.removeItem('hatask-recap-guide-v1');
		const first = mountReel({ recap: full });
		expect(first.el.querySelector('.rc-guide')).not.toBeNull();
		press('ArrowRight'); await nextTick();
		expect(scene(first.el)).toBe('cover');
		press('Enter'); await nextTick();
		expect(miLocalStorage.getItem('hatask-recap-guide-v1')).toBe('1');
		first.unmount();
		const second = mountReel({ recap: full });
		expect(second.el.querySelector('.rc-guide')).toBeNull();
	});

	test('閉じた後はキーを受けない', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const add = vi.spyOn(window, 'addEventListener');
		const remove = vi.spyOn(window, 'removeEventListener');
		const { emitted, unmount } = mountReel({ recap: full });
		unmount();
		press('Escape');
		expect(emitted('closed') ?? []).toHaveLength(0);
		// 付けたキーの受け口は、外した後に残っていない
		const added = add.mock.calls.filter(c => c[0] === 'keydown').map(c => c[1]);
		expect(added).toHaveLength(1);
		expect(remove.mock.calls.filter(c => c[0] === 'keydown').map(c => c[1])).toContain(added[0]);
		add.mockRestore();
		remove.mockRestore();
	});

	// ここから下は、後のタスクの場面が頼る決まり（時計・見出しのフォーカス・まとめの操作）の守り
	test('場面の動きは時計で進み、動きを減らすときは最後の形に飛ぶ', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		mountReel({ recap: full });
		expect(seen.t.at(-1)).toBe(0);
		vi.advanceTimersByTime(1000);
		expect(seen.t.at(-1)).toBeGreaterThan(900);
		expect(seen.t.at(-1)).toBeLessThanOrEqual(1000);
		cleanups.splice(0).forEach(fn => fn());
		seen.t = [];
		mountReel({ recap: full, motion: false });
		expect(seen.t.at(-1)).toBeGreaterThanOrEqual(4000);
	});

	test('場面が変わると、その見出しにフォーカスが移る', async () => {
		miLocalStorage.setItem('hatask-recap-guide-v1', '1');
		const { el } = mountReel({ recap: full });
		press('ArrowRight'); await nextTick(); await nextTick();
		const heading = el.querySelector<HTMLElement>('[data-scene="server-notes"] [data-recap-heading]')!;
		expect(window.document.activeElement).toBe(heading);
		expect(heading.getAttribute('tabindex')).toBe('-1');
	});

	test('まとめの「最初から」で表紙へ戻り、「作り直す」で remake を出して閉じる', async () => {
		miLocalStorage.removeItem('hatask-recap-guide-v1');
		const last = HATASK_RECAP_SCENE_IDS.length - 1;
		const { el, emitted } = mountReel({ recap: full, startAt: last });
		expect(el.querySelector('.rc-guide')).toBeNull();
		expect(scene(el)).toBe('summary');
		el.querySelector<HTMLButtonElement>('[data-act="replay"]')!.click(); await nextTick();
		expect(scene(el)).toBe('cover');
		expect(el.querySelector('.rc-guide')).toBeNull();
		press('ArrowRight'); await nextTick();
		expect(scene(el)).toBe('server-notes');
		const { el: el2, emitted: emitted2 } = mountReel({ recap: full, startAt: last });
		el2.querySelector<HTMLButtonElement>('[data-scene="summary"] [data-act="remake"]')!.click(); await nextTick();
		expect(emitted2('remake')).toHaveLength(1);
		expect(emitted2('closed')).toHaveLength(1);
		expect(emitted('remake') ?? []).toHaveLength(0);
	});
});
