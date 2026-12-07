/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの帯（VAnnouncementBanner。モック ui/announcements.js 70〜117 行の strip・stampedTitle・markOverflow と、update の入れ替え、
// index.html 837〜852 行の .la-*）。入力バーの上の段（VInputBar の #ann の口）に入る。景色のコマ（V_WORLD の frame）で入れ替える。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_WORLD } from '../inject.js';
import VAnnouncementBanner from './VAnnouncementBanner.vue';
import { markOverflow } from './announce-title.js';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VEmitter, VFrame, VWorldEvents } from '../world-types.js';

type Announcement = Misskey.entities.Announcement;

class FakeResizeObserver {
	public static made: FakeResizeObserver[] = [];
	public targets: Element[] = [];
	constructor(public cb: () => void) { FakeResizeObserver.made.push(this); }
	public observe(el: Element) { this.targets.push(el); }
	public unobserve() {}
	public disconnect() { this.targets = []; }
}

// 日付と時刻は、端末の時刻で出す（announce-stamp.js）。試しは端末の時刻で作る
const ann = (id: string, title: string, d: Date): Announcement =>
	({ id, title, text: `本文 ${id}`, display: 'banner', createdAt: d.toISOString(), imageUrl: null, icon: 'info', needConfirmationToRead: false }) as Announcement;
const A1 = ann('a1', '12月6日 2:00〜3:00 にメンテナンスを行います', new Date(2026, 11, 3, 18, 0));
const A2 = ann('a2', '新しい UI「Hataskey UI V」ができました', new Date(2026, 11, 2, 12, 30));
const A3 = ann('a3', '冬の利用規約の更新', new Date(2026, 11, 1, 9, 0));

const state = reactive({ items: [] as Announcement[] });
const opened: Announcement[] = [];
let world: { events: VEmitter<VWorldEvents> };
let app: App | undefined;
let host: HTMLElement;

function mount(items: Announcement[]) {
	state.items = items;
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	app = createApp({ render: () => h(VAnnouncementBanner, { items: state.items, onOpen: (a: Announcement) => { opened.push(a); } }) });
	app.provide(V_WORLD, world as never);
	app.mount(host);
}

const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 100) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(Math.min(dt, ms - t))); };

const strip = () => host.querySelector<HTMLButtonElement>(':scope > button.la-strip')!;
const lines = () => [...strip().querySelectorAll<HTMLElement>(':scope > .la-lines > .la-line')];
const onLine = () => lines().find(l => l.classList.contains('on')) ?? null;
const ttlOf = (line: HTMLElement | null) => line?.querySelector('.la-titlerow > .la-ttl')?.textContent ?? null;

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	FakeResizeObserver.made = [];
	opened.length = 0;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.unstubAllGlobals();
});

describe('VAnnouncementBanner', () => {
	test('モックと同じ DOM（拡声器の絵・2 本の行・上段に日付と時刻・下段に題と ›）', async () => {
		mount([A1]);
		await nextTick();
		const s = strip();
		expect(s.type).toBe('button');
		expect(s.classList.contains('la-strip')).toBe(true);
		expect(s.querySelector(':scope > i.ti.ti-speakerphone')!.getAttribute('aria-hidden')).toBe('true');
		expect(lines()).toHaveLength(2);
		const line = onLine()!;
		expect(line).toBe(lines()[0]);
		const when = line.querySelector<HTMLTimeElement>(':scope > time.la-when')!;
		expect(when.dateTime).toBe(A1.createdAt);
		expect([...when.children].map(e => [e.className.includes('la-date') ? 'date' : 'time', e.textContent])).toEqual([['date', '2026/12/03'], ['time', '18:00']]);
		const row = line.querySelector(':scope > .la-titlerow')!;
		expect(row.querySelector(':scope > .la-ttl')!.textContent).toBe(A1.title);
		const more = row.querySelector<HTMLElement>(':scope > i.ti.ti-chevron-right')!;
		expect(more.classList.contains('la-more')).toBe(true);
		expect(more.getAttribute('aria-hidden')).toBe('true');
		// 名前は「お知らせ（日付 時刻）：題」
		expect(s.getAttribute('aria-label')).toBe(`お知らせ（2026/12/03 18:00）：${A1.title}`);
	});

	test('押すと、出ているお知らせを open で渡す', async () => {
		mount([A1]);
		await nextTick();
		strip().click();
		expect(opened).toEqual([A1]);
	});

	test('2 件以上なら 6.5 秒ごとに、もう 1 本の行へふわっと入れ替える（1 件なら入れ替えない）', async () => {
		mount([A1, A2]);
		await nextTick();
		expect(ttlOf(onLine())).toBe(A1.title);
		frames(6500);
		await nextTick();
		expect(ttlOf(onLine())).toBe(A1.title);
		frames(100);
		await nextTick();
		expect(onLine()).toBe(lines()[1]);
		expect(ttlOf(onLine())).toBe(A2.title);
		// 前の行は字を残したまま薄れる
		expect(ttlOf(lines()[0])).toBe(A1.title);
		expect(strip().getAttribute('aria-label')).toBe(`お知らせ（2026/12/02 12:30）：${A2.title}`);
		strip().click();
		expect(opened).toEqual([A2]);
		frames(6600);
		await nextTick();
		expect(onLine()).toBe(lines()[0]);
		expect(ttlOf(onLine())).toBe(A1.title);
	});

	test('入れ替わった中身：今の題が残るならそのまま、消えたら残りの先頭へ行を替えて出す', async () => {
		mount([A1, A2, A3]);
		await nextTick();
		frames(6600);
		await nextTick();
		expect(ttlOf(onLine())).toBe(A2.title);
		// 今の題（A2）が残る：そのまま。数え直す
		state.items = [A2, A3];
		await nextTick();
		expect(ttlOf(onLine())).toBe(A2.title);
		expect(onLine()).toBe(lines()[1]);
		frames(6500);
		await nextTick();
		expect(ttlOf(onLine())).toBe(A2.title);
		// 今の題が消えた：残りの先頭へ、もう 1 本の行で
		state.items = [A3];
		await nextTick();
		expect(onLine()).toBe(lines()[0]);
		expect(ttlOf(onLine())).toBe(A3.title);
		strip().click();
		expect(opened).toEqual([A3]);
	});

	test('全部なくなっても、段がしまわれるまで最後の字は残す（段を出すかは入力バーの annWanted）', async () => {
		mount([A1]);
		await nextTick();
		state.items = [];
		await nextTick();
		expect(ttlOf(onLine())).toBe(A1.title);
	});

	test('最初から空なら、行は空のまま。届いたら出す', async () => {
		mount([]);
		await nextTick();
		expect(strip()).not.toBeNull();
		expect(onLine()).toBeNull();
		expect(strip().hasAttribute('aria-label')).toBe(false);
		strip().click();
		expect(opened).toEqual([]);
		state.items = [A2];
		await nextTick();
		expect(ttlOf(onLine())).toBe(A2.title);
	});

	test('帯の幅が変わったら、題が入りきるかを測り直す（ResizeObserver で帯を見る）', async () => {
		mount([A1]);
		await nextTick();
		expect(FakeResizeObserver.made.some(o => o.targets.includes(strip()))).toBe(true);
	});
});

describe('markOverflow（題が 1 行に入りきらないかを測って over を付ける）', () => {
	const make = (scroll: number, client: number) => {
		const row = window.document.createElement('span');
		const ttl = window.document.createElement('span');
		Object.defineProperty(ttl, 'scrollWidth', { value: scroll, configurable: true });
		Object.defineProperty(ttl, 'clientWidth', { value: client, configurable: true });
		row.append(ttl);
		return row;
	};

	test('入りきらないときだけ over（1px は見逃す）。付けたものは測り直すと外れる', () => {
		const over = make(200, 150);
		markOverflow(over, ['_over_x', 'over']);
		expect([...over.classList]).toEqual(['_over_x', 'over']);
		const fits = make(151, 150);
		markOverflow(fits, ['_over_x', 'over']);
		expect(fits.classList.length).toBe(0);
		Object.defineProperty(over.firstElementChild!, 'scrollWidth', { value: 100 });
		markOverflow(over, ['_over_x', 'over']);
		expect(over.classList.length).toBe(0);
	});

	test('行や題がなければ何もしない', () => {
		expect(() => markOverflow(null, ['over'])).not.toThrow();
		expect(() => markOverflow(window.document.createElement('span'), ['over'])).not.toThrow();
	});
});
