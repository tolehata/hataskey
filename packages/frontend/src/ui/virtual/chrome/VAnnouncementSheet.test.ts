/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの一覧の板（VAnnouncementSheet。モック main.js 586〜606 行の openAnnouncementSheet と、index.html 319〜334 行の .ann-sheet・.as-*）。
// VChrome の既定の口に置き、右上の「お知らせ」（annButton）から開く。一覧は偽の load（本物は useAnnouncements の all）。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, inject, nextTick, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_CHROME, V_WORLD, createVActions, registerActions } from '../inject.js';
import { SHEET_INSET, sheetHeight } from '../logic/notify-island.js';
import VChrome from './VChrome.vue';
import VAnnouncementSheet from './VAnnouncementSheet.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VChromeApi } from '../inject.js';
import type { VEmitter, VWorldEvents } from '../world-types.js';

type Announcement = Misskey.entities.Announcement;

class FakeResizeObserver {
	public observe() {}
	public unobserve() {}
	public disconnect() {}
}

// 日付と時刻は端末の時刻で出す（announce-stamp.js）。試しも端末の時刻で作る
const ann = (id: string, title: string, d: Date): Announcement =>
	({ id, title, text: `本文 ${id}`, display: 'normal', createdAt: d.toISOString(), imageUrl: null, icon: 'info', needConfirmationToRead: false, isRead: true }) as Announcement;
const A1 = ann('a1', '12月6日 2:00〜3:00 にメンテナンスを行います', new Date(2026, 11, 3, 18, 0));
const A2 = ann('a2', '新しい UI「Hataskey UI V」ができました', new Date(2026, 11, 2, 12, 30));
const A3 = ann('a3', '冬の利用規約の更新', new Date(2026, 11, 1, 9, 5));

const sheetRef = ref<InstanceType<typeof VAnnouncementSheet> | null>(null);
const picked: Announcement[] = [];
const toasts: string[] = [];
let load: ReturnType<typeof vi.fn<() => Promise<Announcement[]>>>;
let chromeApi: VChromeApi;
let app: App | undefined;
let host: HTMLElement;
let offToast: () => void;

/** VChrome の口を、口の中の部品から受け取る */
const Probe = defineComponent({
	setup() {
		chromeApi = inject(V_CHROME)!;
		return () => null;
	},
});

function mount(list: Announcement[] | Error = [A1, A2, A3]) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	load = vi.fn(async () => {
		if (list instanceof Error) throw list;
		return list;
	});
	const actions = createVActions({ goToPage: () => true });
	app = createApp({
		render: () => h(VChrome, { announcementsRead: true, calm: true, onAnnouncements: () => sheetRef.value?.toggle() }, {
			default: () => [
				h(VAnnouncementSheet, { ref: sheetRef, load, onPick: (a: Announcement) => { picked.push(a); } }),
				h(Probe),
			],
		}),
	});
	app.provide(V_WORLD, { events: createEmitter<VWorldEvents>() } as { events: VEmitter<VWorldEvents> } as never);
	app.provide(V_ACTIONS, actions);
	app.mount(host);
	// 知らせは VChrome が受け持つ（島に出す）。ここでは、そのあとから受け取って控える
	offToast = registerActions(actions, { toast: text => { toasts.push(text); } });
}

const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
const annBtn = () => chrome().querySelector<HTMLButtonElement>('button.cap-ann')!;
const box = () => chrome().querySelector<HTMLElement>('.ni-sheet')!;
const list = () => box().querySelector<HTMLElement>('.ns-rows > .ann-sheet');
const rows = () => [...(list()?.querySelectorAll<HTMLButtonElement>(':scope > button.as-row') ?? [])];
/** 読み込み（偽の load は Promise）と描き直しを待つ */
const settle = async () => {
	for (let i = 0; i < 3; i++) await new Promise<void>(r => window.setTimeout(r, 0));
	await nextTick();
};

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	picked.length = 0;
	toasts.length = 0;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	offToast();
	host.remove();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('VAnnouncementSheet', () => {
	test('右上のお知らせを押すと、一覧を読んでから島の胴を板にして開く（題は「お知らせ」、お知らせのボタンが × になる）', async () => {
		mount();
		annBtn().click();
		expect(load).toHaveBeenCalledTimes(1);
		await settle();
		expect(chromeApi.sheetKey.value).not.toBeNull();
		expect(chromeApi.sheetOpener.value).toBe(annBtn());
		expect(box().getAttribute('aria-label')).toBe('お知らせ');
		expect(annBtn().getAttribute('aria-expanded')).toBe('true');
		expect(sheetRef.value!.isOpen).toBe(true);
		// 高さは行の数（5 行まで。それより多いと中で送る）
		expect(box().style.height).toBe(`${sheetHeight(3) - SHEET_INSET}px`);
	});

	test('行はモックと同じ DOM（拡声器の絵・上段に日付と時刻・下段に題と ›）', async () => {
		mount();
		annBtn().click();
		await settle();
		expect(rows().map(r => r.dataset.ann)).toEqual(['a1', 'a2', 'a3']);
		const r = rows()[2];
		expect(r.type).toBe('button');
		expect(r.querySelector(':scope > i.ti.ti-speakerphone')!.getAttribute('aria-hidden')).toBe('true');
		const when = r.querySelector<HTMLTimeElement>(':scope > .as-text > time.as-when')!;
		expect(when.dateTime).toBe(A3.createdAt);
		expect([...when.children].map(e => [e.classList.contains('as-date') ? 'date' : e.classList.contains('as-time') ? 'time' : '?', e.textContent])).toEqual([['date', '2026/12/01'], ['time', '09:05']]);
		const row = r.querySelector(':scope > .as-text > .as-titlerow')!;
		expect(row.querySelector(':scope > .as-ttl')!.textContent).toBe(A3.title);
		const more = row.querySelector<HTMLElement>(':scope > i.ti.ti-chevron-right')!;
		expect(more.classList.contains('as-more')).toBe(true);
		expect(more.getAttribute('aria-hidden')).toBe('true');
	});

	test('題が 1 行に入りきらない行に over を付ける（板に描けてから測る）', async () => {
		vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
			return this.textContent === A1.title ? 300 : 80;
		});
		vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 100);
		mount();
		annBtn().click();
		await settle();
		const over = rows().map(r => r.querySelector(':scope > .as-text > .as-titlerow')!.classList.contains('over'));
		expect(over).toEqual([true, false, false]);
	});

	test('行を押すと、板を閉じてそのお知らせを pick で渡す', async () => {
		mount();
		annBtn().click();
		await settle();
		rows()[1].click();
		await nextTick();
		expect(picked).toEqual([A2]);
		expect(chromeApi.sheetOpener.value).toBeNull();
		expect(sheetRef.value!.isOpen).toBe(false);
	});

	test('開いているときにお知らせ（×）をもう一度押すと閉じる。読み直さない', async () => {
		mount();
		annBtn().click();
		await settle();
		annBtn().click();
		await nextTick();
		expect(chromeApi.sheetOpener.value).toBeNull();
		expect(load).toHaveBeenCalledTimes(1);
	});

	test('open は開いていれば何もしない（左メニューの「お知らせ」から）', async () => {
		mount();
		sheetRef.value!.open();
		await settle();
		expect(chromeApi.sheetOpener.value).toBe(annBtn());
		sheetRef.value!.open();
		await settle();
		expect(chromeApi.sheetOpener.value).toBe(annBtn());
		expect(load).toHaveBeenCalledTimes(1);
	});

	test('読んでいる間にもう一度押したら、読み終えても開かない', async () => {
		mount();
		annBtn().click();
		annBtn().click();
		await settle();
		expect(chromeApi.sheetOpener.value).toBeNull();
	});

	test('お知らせがなければ、1 行の板に「お知らせはありません」', async () => {
		mount([]);
		annBtn().click();
		await settle();
		expect(rows()).toEqual([]);
		expect(list()!.querySelector(':scope > p.as-empty')!.textContent).toBe('お知らせはありません');
		expect(box().style.height).toBe(`${sheetHeight(1) - SHEET_INSET}px`);
	});

	test('読めなかったら板を開かず「お知らせを読み込めませんでした」と知らせる', async () => {
		mount(new Error('x'));
		annBtn().click();
		await settle();
		expect(chromeApi.sheetOpener.value).toBeNull();
		expect(toasts).toEqual(['お知らせを読み込めませんでした']);
	});
});
