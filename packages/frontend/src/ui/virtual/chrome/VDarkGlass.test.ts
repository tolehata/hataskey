/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 板の中身の暗いガラスの外枠（アプリの板 VGlassPage・タイムラインのページ VTimelinePage と、臨時のページ Task 28 が使う）。
// モック ui/snap-page.js の写しの箱（.snap-scale）と同じ組みで、板の大きさ（logic/panel-size.js）を倍率で割った大きさに組んで倍率で広げる。
// ガラスの層（glass/glass-skin.scss の .v-glass-skin）と、暗い既定のテーマの変数（darkBaseVars）を付ける。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { darkBaseVars, glassSkinClass, realContentClass } from '../glass/index.js';
import VDarkGlass from './VDarkGlass.vue';
import type { App } from 'vue';

// テーマ（theme.ts）が読む os.js の先は、ここでは使わない（glass/dark-base.test.ts と同じ）
vi.mock('@/os.js', () => ({ alert: vi.fn() }));

let app: App | undefined;
let host: HTMLElement;
const state = reactive({ page: 'home', portrait: false, flow: false, fill: false });

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VDarkGlass, { page: state.page, portrait: state.portrait, flow: state.flow, fill: state.fill }, () => h('p', { class: 'inside' }, 'x')) });
	app.mount(host);
}

const frame = () => host.firstElementChild as HTMLElement;

afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	state.page = 'home';
	state.portrait = false;
	state.flow = false;
	state.fill = false;
});

describe('VDarkGlass', () => {
	test('写しの箱と同じ class・組み（.snap-scale に中身を入れる）と、ガラスの層の class', () => {
		mount();
		expect(frame().classList.contains('snap-scale')).toBe(true);
		expect(frame().classList.contains(glassSkinClass)).toBe(true);
		expect(frame().querySelector('.inside')).not.toBeNull();
	});

	test('中は本物の画面なので、本物の部品の入れ物の印（.v-real）を付け、UI V の部品の土台（border-box・16px・行の高さ normal）を外す（絵もアプリの .ti のまま）', () => {
		mount();
		expect(frame().classList.contains(realContentClass)).toBe(true);
		state.flow = true;
		return nextTick().then(() => expect(frame().classList.contains(realContentClass)).toBe(true));
	});

	test('暗い既定のテーマの変数を全部付ける', () => {
		mount();
		const vars = darkBaseVars();
		expect(Object.keys(vars).length).toBeGreaterThan(10);
		for (const [k, v] of Object.entries(vars)) expect(frame().style.getPropertyValue(k)).toBe(v);
	});

	test('横長は 1000×820 を 1 倍、縦長は 380×690 を 2 倍（板の大きさを倍率で割って組む。モックの snap-page.js と同じ値）', async () => {
		mount();
		const s = frame().style;
		expect([s.position, s.left, s.top, s.width, s.height, s.transformOrigin, s.transform]).toEqual(['absolute', '0px', '0px', '1000px', '820px', '0 0', 'scale(1)']);
		state.portrait = true;
		await nextTick();
		expect([s.width, s.height, s.transform]).toEqual(['380px', '690px', 'scale(2)']);
	});

	test('fill（臨時のページ）：大きさを決めず、入れ物（板）いっぱいを倍率で割って組む（横長 100%・縦長 50% を 2 倍）', async () => {
		state.fill = true;
		mount();
		const s = frame().style;
		expect([s.position, s.width, s.height, s.transformOrigin, s.transform]).toEqual(['absolute', '100%', '100%', '0 0', 'scale(1)']);
		state.portrait = true;
		await nextTick();
		expect([s.width, s.height, s.transform]).toEqual(['50%', '50%', 'scale(2)']);
	});

	test('お気に入り（横長は 440×900 を 1.1 倍）など、種類ごとの板の大きさに合わせる', async () => {
		state.page = 'favorites';
		mount();
		const s = frame().style;
		expect([s.width, s.height, s.transform]).toEqual(['400px', '818px', 'scale(1.1)']);
	});

	test('flow（タイムライン）：板に重ねず流れの中に置き、倍率は zoom で（モック timeline-fake.js の .tl-snap-scale。横長 0.8 倍・縦長 1.6 倍）', async () => {
		state.page = 'timeline';
		state.flow = true;
		mount();
		const s = frame().style;
		expect([s.position, s.left, s.top, s.width, s.height, s.transform]).toEqual(['', '', '', '', '', '']);
		expect(s.zoom).toBe('0.8');
		expect(frame().classList.contains(glassSkinClass)).toBe(true);
		for (const [k, v] of Object.entries(darkBaseVars())) expect(s.getPropertyValue(k)).toBe(v);
		state.portrait = true;
		await nextTick();
		expect(s.zoom).toBe('1.6');
	});
});
