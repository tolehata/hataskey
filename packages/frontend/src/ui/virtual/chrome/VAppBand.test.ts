/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatady・HataFeed の板の上の帯（設計 6.5.1［決定］。モックにない部品）。本物の HataGoes の外枠（pages/hatagoes.vue）が
// HatagoesPane に渡す置き場（hatadyLook の actions・row2・pop、feed の header・caseHost、両方の overlay）と同じ役目の要素を持つ。
// 置き場の並びは外枠と同じ：横長の Hatady は見出しの真ん中のカプセルに 2 段目と浮かぶ層、右に操作。
// 縦長は見出しの段（HataFeed は左の「!」、Hatady は右の操作）と、その下のスマホの入れ物の段。重ねる層は板いっぱい。
import { afterEach, describe, expect, test } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import VAppBand from './VAppBand.vue';
import type { App } from 'vue';

type Hosts = {
	hatadyLookActions: HTMLElement | null;
	hatadyLookRow2: HTMLElement | null;
	hatadyLookPop: HTMLElement | null;
	feedHeader: HTMLElement | null;
	feedCase: HTMLElement | null;
	feedOverlay: HTMLElement | null;
};

let app: App | undefined;
let host: HTMLElement;
const band = ref<InstanceType<typeof VAppBand> | null>(null);
const state = reactive({ app: 'hatady' as 'hatady' | 'hatafeed', wide: true });

async function mount(appName: 'hatady' | 'hatafeed', wide: boolean) {
	state.app = appName;
	state.wide = wide;
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VAppBand, { ref: band, app: state.app, wide: state.wide }) });
	app.mount(host);
	await nextTick();
}

const hosts = () => band.value!.hosts as Hosts;
const strip = () => host.querySelector<HTMLElement>('.app-band')!;

afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('VAppBand', () => {
	test('横長の Hatady：操作・2 段目・浮かぶ層は帯の中、重ねる層は帯の外。HataFeed の置き場はない', async () => {
		await mount('hatady', true);
		const hs = hosts();
		expect(strip().hidden).toBe(false);
		expect(strip().dataset.app).toBe('hatady');
		for (const el of [hs.hatadyLookActions, hs.hatadyLookRow2, hs.hatadyLookPop]) {
			expect(el).toBeInstanceOf(HTMLElement);
			expect(strip().contains(el)).toBe(true);
		}
		// 2 段目と浮かぶ層は、真ん中のカプセルの中（浮かぶ層はカプセルが基準）
		expect(hs.hatadyLookRow2!.parentElement).toBe(hs.hatadyLookPop!.parentElement);
		expect(hs.hatadyLookRow2!.classList.contains('dy-row2')).toBe(true);
		expect(hs.hatadyLookPop!.classList.contains('dy-pop')).toBe(true);
		expect(hs.hatadyLookActions!.classList.contains('dy-actions')).toBe(true);
		expect(hs.feedHeader).toBeNull();
		expect(hs.feedCase).toBeNull();
		// 重ねる層は板いっぱい（帯の外の、帯と並ぶ要素）
		expect(hs.feedOverlay).toBeInstanceOf(HTMLElement);
		expect(strip().contains(hs.feedOverlay)).toBe(false);
		expect(hs.feedOverlay!.parentElement).toBe(strip().parentElement);
		expect(hs.feedOverlay!.classList.contains('feed-overlay')).toBe(true);
	});

	test('縦長の Hatady：右の操作と、下の段の 2 段目。浮かぶ層はない', async () => {
		await mount('hatady', false);
		const hs = hosts();
		expect(strip().dataset.narrow).toBe('true');
		expect(strip().contains(hs.hatadyLookActions)).toBe(true);
		expect(strip().contains(hs.hatadyLookRow2)).toBe(true);
		expect(hs.hatadyLookRow2!.classList.contains('dy-row-mobile')).toBe(true);
		expect(hs.hatadyLookPop).toBeNull();
		expect(hs.feedHeader).toBeNull();
		expect(hs.feedCase).toBeNull();
		expect(hs.feedOverlay).toBeInstanceOf(HTMLElement);
	});

	test('縦長の HataFeed：見出しの段の「!」の置き場と、下の段の入れ物', async () => {
		await mount('hatafeed', false);
		const hs = hosts();
		expect(strip().hidden).toBe(false);
		expect(strip().dataset.app).toBe('hatafeed');
		expect(strip().contains(hs.feedHeader)).toBe(true);
		expect(hs.feedHeader!.classList.contains('feed-header')).toBe(true);
		expect(strip().contains(hs.feedCase)).toBe(true);
		// 見出しの段が上、入れ物の段が下
		expect(hs.feedHeader!.compareDocumentPosition(hs.feedCase!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(hs.hatadyLookActions).toBeNull();
		expect(hs.hatadyLookRow2).toBeNull();
		expect(hs.hatadyLookPop).toBeNull();
		expect(hs.feedOverlay).toBeInstanceOf(HTMLElement);
	});

	test('横長の HataFeed は外枠に置き場がないので、帯を出さない（重ねる層だけ）', async () => {
		await mount('hatafeed', true);
		const hs = hosts();
		expect(strip().hidden).toBe(true);
		expect(hs.feedHeader).toBeNull();
		expect(hs.feedCase).toBeNull();
		expect(hs.hatadyLookActions).toBeNull();
		expect(hs.feedOverlay).toBeInstanceOf(HTMLElement);
	});

	test('縦横が変わると、置き場の要素を付け替える（操作と重ねる層はそのまま）', async () => {
		await mount('hatady', true);
		const wide = { ...hosts() };
		state.wide = false;
		await nextTick();
		const narrow = { ...hosts() };
		expect(narrow.hatadyLookRow2).not.toBe(wide.hatadyLookRow2);
		expect(narrow.hatadyLookRow2!.isConnected).toBe(true);
		expect(wide.hatadyLookRow2!.isConnected).toBe(false);
		expect(narrow.hatadyLookPop).toBeNull();
		expect(narrow.hatadyLookActions).toBe(wide.hatadyLookActions);
		expect(narrow.feedOverlay).toBe(wide.feedOverlay);
		state.wide = true;
		await nextTick();
		expect(hosts().hatadyLookPop).toBeInstanceOf(HTMLElement);
		expect(hosts().hatadyLookRow2!.classList.contains('dy-row2')).toBe(true);
	});

	test('帯は字を持たない（置き場は中の本物の画面が埋める）', async () => {
		await mount('hatady', false);
		expect(strip().textContent).toBe('');
	});
});
