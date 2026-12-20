/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, inject, nextTick, reactive, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_CHROME, V_WORLD, createVActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import locales from '../../../../../../locales/index.js';
import { customize, qualityFor } from '../logic/quality.js';
import VChrome from './VChrome.vue';
import VMenu from './VMenu.vue';
import type { App } from 'vue';
import type { VChromeApi } from '../inject.js';
import type { VEmitter, VFloor, VPrefs, VQualityState, VWorldEvents } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}

/** logic/quality.js の qualityFor（JS なので型が緩い）を、画質の今の形として扱う */
const qf = (saved: Parameters<typeof qualityFor>[0], recommended: string) => qualityFor(saved, recommended) as VQualityState;

type Picked = Pick<VPrefs, 'time' | 'weather' | 'floating' | 'hatakyu' | 'olive' | 'capsuleTimeline' | 'volume'>;
const state = reactive({
	floor: 1 as VFloor,
	time: { mode: 'clock', hour: 21 } as Picked['time'],
	timeMoving: false,
	weather: null as Picked['weather'],
	hidden: false,
	floating: true,
	hatakyu: true,
	roofTour: 'auto' as VPrefs['roofTour'],
	olive: 'auto' as Picked['olive'],
	capsuleTimeline: 'local' as Picked['capsuleTimeline'],
	sound: true,
	volume: 0.7,
	quality: qf(null, 'medium') as VQualityState | null,
});
const events: unknown[][] = [];
const menuRef = ref<InstanceType<typeof VMenu> | null>(null);
let app: App | undefined;
let host: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };
let chromeApi: VChromeApi;
let unlistenEsc: () => void;

/** VChrome の口を、口の中の部品から受け取る */
const Probe = defineComponent({
	setup() {
		chromeApi = inject(V_CHROME)!;
		return () => null;
	},
});

const record = (name: string) => (...args: unknown[]) => { events.push([name, ...args]); };

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	const actions = createVActions({ goToPage: () => true });
	app = createApp({
		render: () => h(VChrome, { onMenu: () => menuRef.value?.toggle() }, {
			default: () => [
				h(VMenu, {
					ref: menuRef,
					...state,
					onSetTime: record('setTime'),
					onSetWeather: record('setWeather'),
					onSetHidden: record('setHidden'),
					onSetFloating: record('setFloating'),
					onSetHatakyu: record('setHatakyu'),
					onSetRoofTour: record('setRoofTour'),
					onSetOlive: record('setOlive'),
					onSetCapsuleTimeline: record('setCapsuleTimeline'),
					onSetSound: record('setSound'),
					onSetVolume: record('setVolume'),
					onSetTier: record('setTier'),
					onSetItem: record('setItem'),
					onResetQuality: record('resetQuality'),
					onArrange: record('arrange'),
				}),
				h(Probe),
			],
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, actions);
	app.mount(host);
}

const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
const menuBtn = () => chrome().querySelector<HTMLButtonElement>('button.menu-btn')!;
const box = () => chrome().querySelector<HTMLElement>('.ni-sheet')!;
const body = () => box().querySelector<HTMLElement>('.ns-rows > .mn-body')!;
const sections = () => [...body().querySelectorAll<HTMLElement>(':scope > section.mn-sec')];
const section = (title: string) => sections().find(s => s.querySelector('h3')!.textContent === title)!;
const keyed = (key: string) => body().querySelector<HTMLElement>(`[data-key="${key}"]`)!;
const bandOf = (label: string) => body().querySelector<HTMLElement>(`.mn-band[aria-label="${label}"]`)!;
const pressedOf = (band: HTMLElement) => [...band.querySelectorAll('button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);
const bandNames = (band: HTMLElement) => [...band.querySelectorAll('button')].map(b => b.textContent);
const settle = async () => { await nextTick(); await nextTick(); };

async function openMenu() {
	menuBtn().click();
	await settle();
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	Object.assign(state, {
		floor: 1,
		time: { mode: 'clock', hour: 21 }, timeMoving: false, weather: null, hidden: false, floating: true, hatakyu: true,
		olive: 'auto', capsuleTimeline: 'local', sound: true, volume: 0.7, quality: qf(null, 'medium'),
	});
	events.length = 0;
	unlistenEsc = listenEsc(window);
});
afterEach(() => {
	updateI18n(locales['ja-JP']);
	app?.unmount();
	app = undefined;
	host.remove();
	unlistenEsc();
	escStack.close('island-sheet');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('⋯ から開く設定の板（menu.js）', () => {
	test('開くと ⋯ そのものが × になり、板の名前は「メニュー」、頭は Hataskey UI V の枠線の字', async () => {
		mount();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
		await openMenu();
		expect(menuBtn().getAttribute('aria-expanded')).toBe('true');
		expect(menuBtn().querySelector(':scope > i.morph-x.ti-x')).not.toBeNull();
		expect(menuBtn().getAttribute('aria-label')).toBe('メニューを閉じる');
		expect(box().getAttribute('role')).toBe('dialog');
		expect(box().getAttribute('aria-label')).toBe('メニュー');
		const title = box().querySelector('.ns-head h2 > span.fp-title.mn-brand')!;
		expect(title).not.toBeNull();
		expect(title.querySelector(':scope > i.ti.ti-campfire')?.getAttribute('aria-hidden')).toBe('true');
		expect(title.querySelector(':scope > span.mn-brand-word')?.textContent).toBe('Hataskey UI V');
		expect(chromeApi.sheetKey.value).toBe('menu');
	});

	test('toggle で開け閉めでき、閉じるとまた ⋯ に戻る', async () => {
		mount();
		menuRef.value!.toggle();
		await settle();
		expect(menuRef.value!.isOpen).toBe(true);
		expect(chromeApi.sheetOpen.value).toBe(true);
		menuRef.value!.toggle();
		await settle();
		expect(menuRef.value!.isOpen).toBe(false);
		expect(chromeApi.sheetOpen.value).toBe(false);
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
	});

	test('Esc でも閉じる', async () => {
		mount();
		await openMenu();
		window.document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await settle();
		expect(menuRef.value!.isOpen).toBe(false);
		expect(menuBtn().getAttribute('aria-expanded')).toBe('false');
	});

	test('節はページ・時間・天気・過ごし方・音・画質の順で、最初の節だけ線が付かない。確認用はない', async () => {
		mount();
		await openMenu();
		expect(sections().map(s => s.querySelector('h3')!.textContent)).toEqual(['ページ', '時間', '天気', '過ごし方', '音', '画質']);
		expect(sections().map(s => s.classList.contains('divided'))).toEqual([false, true, true, true, true, true]);
		expect(body().textContent).not.toContain('確認用');
		expect(body().textContent).not.toContain('デバッグ');
		expect(body().textContent).not.toContain('連合');
	});

	test.each([
		['en-US', 'Rooftop tour', 'Automatic', 'Manual'],
		['zh-CN', '屋顶漫游', '自动开始', '手动开始'],
		['zh-TW', '屋頂漫遊', '自動開始', '手動開始'],
	])('屋上の周回の見出しと切り替えを選択した言語で表示する（%s）', async (lang, label, auto, manual) => {
		updateI18n(locales[lang]);
		state.floor = 3;
		mount();
		await openMenu();
		const band = bandOf(label);
		expect(bandNames(band)).toEqual([auto, manual]);
		expect(pressedOf(band)).toEqual([auto]);
		band.querySelectorAll('button')[1].click();
		expect(events).toEqual([['setRoofTour', 'manual']]);
	});

	test('3F のメニューで水面の投稿を選べる。1F に戻ると焚き火の設定も戻る', async () => {
		state.floor = 3;
		mount();
		await openMenu();
		expect(body().querySelector('[data-lounge-theme]')).toBeNull();
		expect(bandOf('木の飾り')).toBeNull();
		expect(bandOf('焚き火から湧く投稿')).toBeNull();
		expect(pressedOf(bandOf('水面から浮かぶ投稿'))).toEqual(['ローカル']);
		bandOf('水面から浮かぶ投稿').querySelectorAll('button')[2].click();
		expect(pressedOf(bandOf('屋上の周回'))).toEqual(['自動']);
		bandOf('屋上の周回').querySelectorAll('button')[1].click();
		expect(events).toEqual([['setCapsuleTimeline', 'social'], ['setRoofTour', 'manual']]);
		keyed('details').click();
		await settle();
		expect(bandOf('海の映り込み')).toBeNull();
		expect(body().textContent).not.toContain('火の明かりの影');
		state.floor = 1;
		await settle();
		expect(bandOf('屋上の周回')).toBeNull();
		expect(bandOf('木の飾り')).not.toBeNull();
		expect(bandOf('焚き火から湧く投稿')).not.toBeNull();
		expect(bandOf('海の映り込み')).not.toBeNull();
	});

	test('ページ：「ページを並べる」はテーマの行の形。押すと、フォーカスを戻さずに閉じて arrange を知らせる', async () => {
		mount();
		await openMenu();
		const arrange = keyed('arrange');
		expect(arrange.tagName).toBe('BUTTON');
		expect(arrange.className).toContain('mn-theme');
		expect(arrange.getAttribute('aria-haspopup')).toBe('dialog');
		expect(arrange.querySelector('.mn-ic > i.ti.ti-layout-cards')).not.toBeNull();
		expect(arrange.querySelector('.mn-theme-name > b')?.textContent).toBe('ページを並べる');
		expect(arrange.querySelector('.mn-go > i.ti.ti-chevron-right')).not.toBeNull();
		const close = vi.spyOn(chromeApi, 'closeSheet');
		arrange.click();
		expect(close).toHaveBeenCalledWith(false);
		expect(events).toEqual([['arrange']]);
		await settle();
		expect(menuRef.value!.isOpen).toBe(false);
	});

	test('時間：選べる値は今の時刻・ゆっくり巡る・止める。選ぶと setTime に今の時刻の値を添える', async () => {
		mount();
		await openMenu();
		const band = bandOf('時間');
		expect(bandNames(band)).toEqual(['今の時刻', 'ゆっくり巡る', '止める']);
		expect(band.getAttribute('role')).toBe('group');
		expect(band.dataset.n).toBe('3');
		expect([...band.querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-clock', 'ti ti-refresh', 'ti ti-player-pause']);
		expect(pressedOf(band)).toEqual(['今の時刻']);
		band.querySelectorAll('button')[2].click();
		expect(events).toEqual([['setTime', 'fixed', 21]]);
	});

	test('時間：止めるときだけ時刻のつまみが出て、動かすと setTime(fixed, 時刻)。字は 24 時間の hh:mm', async () => {
		mount();
		state.time = { mode: 'fixed', hour: 6.5 };
		await openMenu();
		const slider = keyed('止める時刻') as HTMLInputElement;
		expect(slider.type).toBe('range');
		expect(slider.getAttribute('aria-label')).toBe('止める時刻');
		expect([slider.min, slider.max, slider.step]).toEqual(['0', '23.75', '0.25']);
		expect(slider.value).toBe('6.5');
		const row = slider.closest('label')!;
		expect(row.className).toContain('mn-range');
		expect(row.querySelector('output')!.textContent).toBe('06:30');
		slider.value = '18.25';
		slider.dispatchEvent(new Event('input', { bubbles: true }));
		await nextTick();
		expect(row.querySelector('output')!.textContent).toBe('18:15');
		expect(events).toEqual([['setTime', 'fixed', 18.25]]);
		state.time = { mode: 'clock', hour: 6.5 };
		await settle();
		expect(body().querySelector('[data-key="止める時刻"]')).toBeNull();
	});

	test('時間の下の一行は、モードごとの文。空が移っている間は「時刻の移動中」と点の動き', async () => {
		mount();
		await openMenu();
		const note = () => section('時間').querySelector<HTMLElement>('p.mn-note')!;
		expect(note().getAttribute('role')).toBe('status');
		expect(note().textContent).toBe('この端末の時計に合わせます');
		state.time = { mode: 'cycle', hour: 21 };
		await settle();
		expect(note().textContent).toBe('1日がおよそ60分で巡ります');
		state.time = { mode: 'fixed', hour: 21 };
		await settle();
		expect(note().textContent).toBe('空は30秒かけて、選んだ時刻に移ります');
		expect(note().classList.contains('moving')).toBe(false);
		state.timeMoving = true;
		await settle();
		expect(note().classList.contains('moving')).toBe(true);
		expect(note().textContent).toBe('時刻の移動中');
		const dots = note().querySelector('span.mn-dots')!;
		expect(dots.getAttribute('aria-hidden')).toBe('true');
		expect(dots.querySelectorAll('i').length).toBe(3);
		state.timeMoving = false;
		await settle();
		expect(note().classList.contains('moving')).toBe(false);
		expect(note().querySelector('.mn-dots')).toBeNull();
	});

	test('天気：おまかせ・晴れ・雨・雪・桜・落ち葉の 6 つ。選ぶと setWeather に値を渡す', async () => {
		mount();
		state.weather = 'snow';
		await openMenu();
		const band = bandOf('天気');
		expect(band.dataset.n).toBe('6');
		expect(bandNames(band)).toEqual(['おまかせ', '晴れ', '雨', '雪', '桜', '落ち葉']);
		expect([...band.querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-wand', 'ti ti-sun', 'ti ti-cloud-rain', 'ti ti-snowflake', 'ti ti-flower', 'ti ti-leaf']);
		expect(pressedOf(band)).toEqual(['雪']);
		const buttons = band.querySelectorAll('button');
		buttons[0].click();
		buttons[2].click();
		buttons[5].click();
		expect(events).toEqual([['setWeather', null], ['setWeather', 'rainLight'], ['setWeather', 'leaves']]);
	});

	test('過ごし方：姿・浮かぶ通知・ハタキュの入り切りの行と、木の飾り・焚き火から湧く投稿の帯', async () => {
		mount();
		await openMenu();
		const stay = section('過ごし方');
		const rows = [...stay.querySelectorAll<HTMLElement>(':scope > label.mn-row')];
		expect(rows.map(r => r.querySelector('.mn-name')!.textContent)).toEqual(['姿を見せずに過ごす', '通知を空間に浮かべる', 'ハタキュを火のそばに置く']);
		expect(rows.map(r => r.querySelector('.mn-ic > i')!.className)).toEqual(['ti ti-eye-off', 'ti ti-bell', 'ti ti-paw']);
		const inputs = rows.map(r => r.querySelector<HTMLInputElement>('input.mn-switch')!);
		expect(inputs.map(i => i.getAttribute('role'))).toEqual(['switch', 'switch', 'switch']);
		expect(inputs.map(i => i.checked)).toEqual([false, true, true]);
		const fields = [...stay.querySelectorAll<HTMLElement>(':scope > .mn-field')];
		expect(fields.map(f => f.querySelector('.mn-label')!.textContent)).toEqual(['木の飾り', '焚き火から湧く投稿']);
		expect(bandNames(bandOf('木の飾り'))).toEqual(['季節に合わせる', '飾らない']);
		expect(pressedOf(bandOf('木の飾り'))).toEqual(['季節に合わせる']);
		// 絵は CAPSULE_TIMELINES（移した logic）のまま。名前は日本語の設定では移した logic の label と同じ
		expect(bandNames(bandOf('焚き火から湧く投稿'))).toEqual(['ホーム', 'ローカル', 'ソーシャル', 'グローバル']);
		expect([...bandOf('焚き火から湧く投稿').querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-home', 'ti ti-planet', 'ti ti-universe', 'ti ti-whirl']);
		expect(pressedOf(bandOf('焚き火から湧く投稿'))).toEqual(['ローカル']);

		inputs[0].checked = true;
		inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
		inputs[1].checked = false;
		inputs[1].dispatchEvent(new Event('change', { bubbles: true }));
		inputs[2].checked = false;
		inputs[2].dispatchEvent(new Event('change', { bubbles: true }));
		bandOf('木の飾り').querySelectorAll('button')[1].click();
		bandOf('焚き火から湧く投稿').querySelectorAll('button')[3].click();
		expect(events).toEqual([['setHidden', true], ['setFloating', false], ['setHatakyu', false], ['setOlive', 'off'], ['setCapsuleTimeline', 'global']]);
	});

	test('音：音を出す・音量。音量は動かしている間も setVolume を送り、％で表す', async () => {
		mount();
		await openMenu();
		const sound = section('音');
		const row = sound.querySelector<HTMLElement>(':scope > label.mn-row')!;
		expect(row.querySelector('.mn-name')!.textContent).toBe('音を出す');
		expect(row.querySelector('.mn-ic > i')!.className).toBe('ti ti-volume');
		const sw = row.querySelector<HTMLInputElement>('input.mn-switch')!;
		expect(sw.checked).toBe(true);
		sw.checked = false;
		sw.dispatchEvent(new Event('change', { bubbles: true }));
		const vol = keyed('音量') as HTMLInputElement;
		expect([vol.min, vol.max, vol.step, vol.value]).toEqual(['0', '1', '0.05', '0.7']);
		expect(vol.closest('label')!.querySelector('output')!.textContent).toBe('70%');
		vol.value = '0.25';
		vol.dispatchEvent(new Event('input', { bubbles: true }));
		await nextTick();
		expect(vol.closest('label')!.querySelector('output')!.textContent).toBe('25%');
		expect(events).toEqual([['setSound', false], ['setVolume', 0.25]]);
	});

	test('画質：段階の帯は推奨・低・中・高。推奨なら「推奨」が灯り、選ぶと setTier', async () => {
		mount();
		await openMenu();
		const gfx = section('画質');
		const band = bandOf('画質の段階');
		expect(bandNames(band)).toEqual(['推奨', '低', '中', '高']);
		expect([...band.querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-thumb-up', 'ti ti-antenna-bars-2', 'ti ti-antenna-bars-3', 'ti ti-antenna-bars-5']);
		expect(pressedOf(band)).toEqual(['推奨']);
		expect(gfx.querySelector('p.mn-note')!.textContent).toBe('いまの画質：推奨');
		band.querySelectorAll('button')[1].click();
		band.querySelectorAll('button')[0].click();
		expect(events).toEqual([['setTier', 'low'], ['setTier', 'auto']]);
		state.quality = qf({ tier: 'high', custom: null }, 'medium');
		await settle();
		expect(pressedOf(band)).toEqual(['高']);
		expect(gfx.querySelector('p.mn-note')!.textContent).toBe('いまの画質：高');
		// 細かく決めているときは、どの段階も灯らず、字が替わる
		state.quality = qf(customize(qf(null, 'medium'), 'bloom', false), 'medium');
		await settle();
		expect(pressedOf(band)).toEqual([]);
		expect(gfx.querySelector('p.mn-note')!.textContent).toBe('いまの画質：カスタム（細かく決めています）');
	});

	test('英語の設定では、焚き火から湧く投稿の名前と、いまの画質の名前が英語になる（日本語の字が出ない）', async () => {
		updateI18n(locales['en-US']);
		mount();
		await openMenu();
		expect(bandNames(bandOf('Posts rising from the fire'))).toEqual(['Home', 'Local', 'Social', 'Global']);
		const gfx = section('Graphics');
		expect(gfx.querySelector('p.mn-note')?.textContent).toBe('Current graphics: Auto');
		state.quality = qf({ tier: 'high', custom: null }, 'medium');
		await settle();
		expect(gfx.querySelector('p.mn-note')?.textContent).toBe('Current graphics: High');
		state.quality = qf(customize(qf(null, 'medium'), 'bloom', false), 'medium');
		await settle();
		expect(gfx.querySelector('p.mn-note')?.textContent).toBe('Current graphics: Custom (set in detail)');
		expect(body().textContent).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
	});

	test('屋上では光の筋のほこりを省き、1Fの詳細設定に戻す', async () => {
		state.floor = 3;
		mount();
		await openMenu();
		keyed('details').click();
		await settle();
		const details = () => body().querySelector('#mn-details')?.textContent;
		expect(details()).toContain('植物と木の飾りの量');
		expect(details()).not.toContain('光の筋に舞うほこりの量');
		state.floor = 1;
		await settle();
		expect(details()).toContain('光の筋に舞うほこりの量');
	});

	test('画質：細かい項目は「細かく決める」で下に開く。項目の並びと値、推奨に戻す', async () => {
		mount();
		await openMenu();
		const more = keyed('details');
		expect(more.className).toContain('mn-row');
		expect(more.className).toContain('mn-more');
		expect(more.getAttribute('aria-expanded')).toBe('false');
		expect(more.getAttribute('aria-controls')).toBe('mn-details');
		expect(more.querySelector('.mn-ic > i.ti-adjustments')).not.toBeNull();
		expect(more.querySelector('i.mn-chev.ti-chevron-down')).not.toBeNull();
		expect(body().querySelector('#mn-details')).toBeNull();
		more.click();
		await settle();
		expect(more.getAttribute('aria-expanded')).toBe('true');
		const d = body().querySelector<HTMLElement>('div.mn-details#mn-details')!;
		const order = [...d.children].map(e => e.querySelector('.mn-name, .mn-label')?.textContent ?? e.textContent);
		expect(order).toEqual([
			'解像度', '海の映り込み', '日の光の影',
			'光のにじみ', 'レンズフレアと光の筋', 'ピントのぼけと陽炎', '火の明かりの影', '植物の揺れ', 'ガラスのぼかし',
			'天気（雨・雪・花びら）の量', '火の粉と煙の量', '植物と木の飾りの量', '光の筋に舞うほこりの量', 'なめらかさの上限', '推奨に戻す',
		]);
		const q = state.quality!.q;
		const res = keyed('解像度') as HTMLInputElement;
		expect([res.min, res.max, res.step]).toEqual(['0.5', '1', '0.05']);
		expect(res.closest('label')!.querySelector('output')!.textContent).toBe(`${Math.round(q.pixelRatio * 100)}%`);
		// 解像度は離したときだけ反映する（動かしている間は何も送らない）
		res.value = '0.8';
		res.dispatchEvent(new Event('input', { bubbles: true }));
		await nextTick();
		expect(events).toEqual([]);
		expect(res.closest('label')!.querySelector('output')!.textContent).toBe('80%');
		res.dispatchEvent(new Event('change', { bubbles: true }));
		expect(events).toEqual([['setItem', 'pixelRatio', 0.8]]);
		events.length = 0;
		expect(bandNames(bandOf('海の映り込み'))).toEqual(['なし', '簡易', 'きれい']);
		expect([...bandOf('海の映り込み').querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-circle-off', 'ti ti-ripple', 'ti ti-sparkles']);
		bandOf('海の映り込み').querySelectorAll('button')[0].click();
		// 日の光の影の細かさ：低＝512・中＝1024・高＝2048。形は海の映り込みの帯と同じ（選ぶと sunShadow の鍵で送る）
		expect(bandNames(bandOf('日の光の影'))).toEqual(['低', '中', '高']);
		expect([...bandOf('日の光の影').querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-layout-grid', 'ti ti-grid-3x3', 'ti ti-grid-4x4']);
		expect([...bandOf('日の光の影').querySelectorAll('button')].map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
		bandOf('日の光の影').querySelectorAll('button')[2].click();
		const switches = ['光のにじみ', 'レンズフレアと光の筋', 'ピントのぼけと陽炎', '火の明かりの影', '植物の揺れ', 'ガラスのぼかし'];
		const keys = ['bloom', 'lensFlare', 'dof', 'shadows', 'plantSway', 'glassBlur'] as const;
		const icons = ['sun-high', 'aperture', 'focus-2', 'shadow', 'plant', 'blur'];
		switches.forEach((name, i) => {
			const input = keyed(name) as HTMLInputElement;
			expect(input.checked).toBe(!!q[keys[i]]);
			expect(input.closest('label')!.querySelector('.mn-ic > i')!.className).toBe(`ti ti-${icons[i]}`);
			input.checked = !input.checked;
			input.dispatchEvent(new Event('change', { bubbles: true }));
		});
		// 量は 4 本のつまみ（形・刻みは今までの「雨・雪・花びらの量」と同じ）。動かすと、それぞれの鍵で送る
		const particleNames = ['天気（雨・雪・花びら）の量', '火の粉と煙の量', '植物と木の飾りの量', '光の筋に舞うほこりの量'];
		particleNames.forEach((name, i) => {
			const slider = keyed(name) as HTMLInputElement;
			expect([slider.min, slider.max, slider.step]).toEqual(['0.2', '1', '0.05']);
			expect(slider.closest('label')?.querySelector('output')?.textContent).toBe(`${Math.round(q.particles * 100)}%`);
			slider.value = String([0.3, 0.4, 0.5, 0.6][i]);
			slider.dispatchEvent(new Event('input', { bubbles: true }));
		});
		expect(bandNames(bandOf('なめらかさの上限'))).toEqual(['30', '60', '上限なし']);
		expect([...bandOf('なめらかさの上限').querySelectorAll('button i')].map(i => i.className)).toEqual(['ti ti-feather', 'ti ti-wind', 'ti ti-infinity']);
		bandOf('なめらかさの上限').querySelectorAll('button')[2].click();
		expect(events).toEqual([
			['setItem', 'sea', 0],
			['setItem', 'sunShadow', 2048],
			...keys.map((k, i) => ['setItem', k, !q[keys[i]]]),
			['setItem', 'particlesWeather', 0.3],
			['setItem', 'particlesFire', 0.4],
			['setItem', 'particlesPlants', 0.5],
			['setItem', 'particlesMotes', 0.6],
			['setItem', 'fpsCap', 0],
		]);
		// 推奨のあいだは「推奨に戻す」は押せない。細かく決めたら押せて、押すと resetQuality
		const reset = keyed('reset') as HTMLButtonElement;
		expect(reset.className).toContain('glass-btn');
		expect(reset.className).toContain('mn-reset');
		expect(reset.disabled).toBe(true);
		state.quality = qf(customize(qf(null, 'medium'), 'bloom', false), 'medium');
		await settle();
		expect(reset.disabled).toBe(false);
		events.length = 0;
		reset.click();
		expect(events).toEqual([['resetQuality']]);
		// 閉じて開き直しても、開いたまま（モックの detailsOpen と同じ）
		more.click();
		await settle();
		expect(body().querySelector('#mn-details')).toBeNull();
	});

	test('量のつまみは、新しい鍵があればその値、なければ今までの particles の値を出す。変えると細かく決めた扱いになる', async () => {
		const fresh = qf(null, 'medium');
		state.quality = qf(customize(fresh, 'particlesFire', 0.3), 'medium');
		mount();
		await openMenu();
		keyed('details').click();
		await settle();
		const out = (name: string) => keyed(name).closest('label')?.querySelector('output')?.textContent;
		const rest = `${Math.round(fresh.q.particles * 100)}%`;
		expect(out('火の粉と煙の量')).toBe('30%');
		expect([out('天気（雨・雪・花びら）の量'), out('植物と木の飾りの量'), out('光の筋に舞うほこりの量')]).toEqual([rest, rest, rest]);
		expect(body().textContent).toContain('細かく決めています');
		// 前の版で保存した custom（新しい鍵なし）は、4 つとも保存してある particles と同じ
		state.quality = qf({ tier: 'medium', custom: { ...fresh.q, particles: 0.4 } }, 'medium');
		await settle();
		expect(['天気（雨・雪・花びら）の量', '火の粉と煙の量', '植物と木の飾りの量', '光の筋に舞うほこりの量'].map(out)).toEqual(['40%', '40%', '40%', '40%']);
	});

	test('離したときだけ反映するつまみ（解像度）は、動かしている間つまみの値が戻らない', async () => {
		mount();
		await openMenu();
		keyed('details').click();
		await settle();
		const res = keyed('解像度') as HTMLInputElement;
		// 今の値（推奨の中の段階は 0.8）と違う値へ動かす
		expect(res.value).toBe('0.8');
		res.value = '0.65';
		res.dispatchEvent(new Event('input', { bubbles: true }));
		await nextTick();
		expect(res.value).toBe('0.65');
		expect(res.closest('label')!.querySelector('output')!.textContent).toBe('65%');
		expect(events).toEqual([]);
		res.dispatchEvent(new Event('change', { bubbles: true }));
		expect(events).toEqual([['setItem', 'pixelRatio', 0.65]]);
	});

	test('値が変わっても作り直さない：フォーカスと送りの位置が動かない（モックの render と同じ）', async () => {
		mount();
		await openMenu();
		const scroller = body().parentElement!;
		scroller.scrollTop = 120;
		const high = bandOf('画質の段階').querySelectorAll('button')[3];
		high.focus();
		expect(window.document.activeElement).toBe(high);
		high.click();
		state.quality = qf({ tier: 'high', custom: null }, 'medium');
		state.weather = 'sakura';
		await settle();
		expect(window.document.activeElement).toBe(high);
		expect(bandOf('画質の段階').querySelectorAll('button')[3]).toBe(high);
		expect(scroller.scrollTop).toBe(120);
		const sw = keyed('光のにじみ');
		expect(sw).toBeNull();
		const hidden = keyed('姿を見せずに過ごす') as HTMLInputElement;
		hidden.focus();
		hidden.checked = true;
		hidden.dispatchEvent(new Event('change', { bubbles: true }));
		state.hidden = true;
		await settle();
		expect(window.document.activeElement).toBe(hidden);
		expect(hidden.checked).toBe(true);
	});

	test('開いたときのフォーカスは板の最初のボタン（ページを並べる）。閉じるとまた ⋯ へ', async () => {
		mount();
		await openMenu();
		expect(window.document.activeElement).toBe(keyed('arrange'));
		menuBtn().click();
		await settle();
		expect(window.document.activeElement).toBe(menuBtn());
	});
});
