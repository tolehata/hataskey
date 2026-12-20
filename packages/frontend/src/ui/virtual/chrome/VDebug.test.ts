/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 調べる板（モック ui/debug.js と index.html 49・73〜79 行の #debug、main.js の debug.button(...) の写し）。
// 出すかどうか（開発のとき＝_DEV_ だけ、?debug=1）は virtual.vue。ここは DOM・景色の値の写し・ボタンが呼ぶ景色の口・CSS。
// ボタンは、本物の景色・部品に口があるものだけ（モックの順のまま）。2F のロールと低スペックの警告は親へ知らせる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import locales from '../../../../../../locales/index.js';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_WORLD } from '../inject.js';
import { PICK_RAMP_MS } from '../logic/weather.js';
import { loadLowSpec } from '../logic/low-spec.js';
import { vStorage } from '../data/prefs.js';
import VDebug from './VDebug.vue';
import type { App } from 'vue';
import type { VFrame, VWorldEvents } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[぀-ヿ㐀-鿿]/;

/** 景色の中身（world.js の internals）のうち、調べる板が使う所の偽物 */
function fakeInternals() {
	const state = { backend: '', tier: '', fps: 0, perf: '', governor: '', extra: '', clock: '' };
	const debug = { state, buttons: new Map<string, ReturnType<typeof vi.fn>>(), visible: false, setPerf: (v: string) => { state.perf = v; } };
	// 景色が調べる板の控えに入れるボタン（名前と動きの組）のうち、調べる板が名前で引くもの。
	// 明るさの地図は world/readability.js:145、計測（5秒）は world.js:1181（押すと計測の行に「計測中…」を書き、5 秒後に結果を書く）
	debug.buttons.set('明るさの地図', vi.fn());
	debug.buttons.set('計測（5秒）', vi.fn(() => debug.setPerf('計測中…')));
	return {
		debug,
		time: { hour: 19.5, setMode: vi.fn() },
		clock: { setSpeed: vi.fn() },
		setTime: vi.fn(),
		weather: { setFixed: vi.fn() },
		startShip: vi.fn(),
		startGulls: vi.fn(),
		skyEvents: { shootingStar: vi.fn(), dawnGlow: vi.fn() },
		fire: { pop: vi.fn() },
		sound: { director: { horn: vi.fn() } },
		delayNextLoad: vi.fn(),
		failNextLoad: vi.fn(),
		trial: null as null | { failed: ReturnType<typeof vi.fn> },
		startTrial: vi.fn(),
		stoke: { stoke: vi.fn() },
		balcony: { olive: { setDress: vi.fn() } },
	};
}

const frame = (): VFrame => ({ dt: 16, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });

let app: App | undefined;
let host: HTMLElement;
let events: ReturnType<typeof createEmitter<VWorldEvents>>;
let world: { events: typeof events; internals: ReturnType<typeof fakeInternals> | null; goFloor: ReturnType<typeof vi.fn> };
let toast: ReturnType<typeof vi.fn<(text: string) => void>>;
const props = reactive({ upperAllowed: true });
const emitted: Array<[string, ...unknown[]]> = [];

async function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({
		render: () => h(VDebug, {
			upperAllowed: props.upperAllowed,
			onLowSpec: () => emitted.push(['lowSpec']),
			onSetUpper: (on: boolean) => emitted.push(['setUpper', on]),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, { toast } as never);
	app.mount(host);
	await nextTick();
}

const panel = () => host.querySelector<HTMLElement>(':scope > #v-debug')!;
const field = (k: string) => panel().querySelector<HTMLElement>(`[data-k="${k}"]`)!;
const buttons = () => [...panel().querySelectorAll<HTMLButtonElement>('.controls > button')];
const btn = (label: string) => {
	const b = buttons().find(x => x.textContent === label);
	if (!b) throw new Error(`no button: ${label}`);
	return b;
};
/** 素の class 名だけ（CSS モジュールの名前を除く） */
const plain = (el: Element) => [...el.classList].filter(n => !n.startsWith('_')).join('.');

beforeEach(() => {
	updateI18n(locales['ja-JP']);
	events = createEmitter<VWorldEvents>();
	world = { events, internals: fakeInternals(), goFloor: vi.fn(() => ({ ok: true })) };
	toast = vi.fn();
	props.upperAllowed = true;
	emitted.length = 0;
	window.localStorage.clear();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('VDebug（DOM と景色の値）', () => {
	test('モックの入れ子：#v-debug の 2 行（fps・描き手・画質・ほか／計測・自動調整）と操作の列。景色が始まる前は「–」', async () => {
		world.internals = null;
		await mount();
		expect(plain(panel())).toBe('debug');
		expect([...panel().children].map(plain)).toEqual(['row', 'row.perf', 'controls']);
		expect([...panel().children[0].children].map(s => s.getAttribute('data-k'))).toEqual(['fps', 'backend', 'tier', 'extra']);
		expect([...panel().children[1].children].map(s => s.getAttribute('data-k'))).toEqual(['perf', 'gov']);
		expect(field('fps').textContent).toBe('fps –');
		expect(field('backend').textContent).toBe('–');
		expect(field('tier').textContent).toBe('–');
		expect(field('extra').textContent).toBe('');
		// 時刻のつまみ（モックの label.debug-range）が操作の列の先頭
		const range = panel().querySelector(':scope > .controls > label.debug-range')!;
		expect(range).toBe(panel().querySelector('.controls')!.firstElementChild);
		expect(range.querySelector('span')!.textContent).toBe('時刻');
		const input = range.querySelector('input')!;
		expect([input.type, input.min, input.max, input.step]).toEqual(['range', '0', '24', '0.05']);
		expect(range.querySelector('output')).not.toBeNull();
		// 景色が始まる前に押しても、何も起きない（投げない）
		for (const b of buttons()) expect(() => b.click()).not.toThrow();
	});

	test('景色のコマごとに、景色が書いた値（world.js の調べる板の控え）を写す。出ている間は debug.visible を立て、外すと戻す', async () => {
		await mount();
		const live = world.internals!;
		events.emit('frame', frame());
		await nextTick();
		expect(live.debug.visible).toBe(true);
		Object.assign(live.debug.state, { backend: 'WebGPU', tier: '推奨（中）', fps: 58.6, perf: 'p', governor: 'g', extra: 'clear 0.00', clock: '19:30' });
		events.emit('frame', frame());
		await nextTick();
		expect(field('fps').textContent).toBe('fps 59');
		expect(field('backend').textContent).toBe('WebGPU');
		expect(field('tier').textContent).toBe('画質 推奨（中）');
		expect(field('extra').textContent).toBe('clear 0.00');
		expect(field('perf').textContent).toBe('p');
		expect(field('gov').textContent).toBe('g');
		expect(panel().querySelector('output')!.textContent).toBe('19:30');
		app!.unmount();
		app = undefined;
		expect(live.debug.visible).toBe(false);
	});
});

describe('VDebug（ボタン。モック main.js の debug.button の順。口のないものは抜く）', () => {
	test('ボタンの並び', async () => {
		await mount();
		expect(buttons().map(b => b.textContent)).toEqual([
			'時計に戻す', '×1', '×60', '×600',
			'天気:自動', '晴れ', '風', '小雨', '大雨', '雪', '桜', '落ち葉',
			'船', 'カモメ', '流れ星',
			'明るさの地図', '計測（5秒）',
			'はぜる', '汽笛',
			'2F に入れるロール：あり',
			'3F へ', '2F へ', '1F へ',
			'読み込みを 5 秒遅らせる', '読み込みを失敗させる',
			'扉：閉める', '扉：開ける', '扉：試しに乗る（同じ階）',
			'薪をくべる', '空が白む',
			'装い:日付', 'クリスマス', 'お正月', 'バレンタイン', '七夕', 'ハロウィン', '飾らない',
			'低スペックの警告', '低スペック：次の起動で見直す', '低スペック：覚えを消す',
		]);
		expect(buttons().every(b => b.type === 'button')).toBe(true);
	});

	test('時刻：つまみは今の時刻から。動かすとその時刻で止める（setTime）。時計に戻す・×1・×60・×600', async () => {
		await mount();
		const live = world.internals!;
		events.emit('frame', frame());
		await nextTick();
		const input = panel().querySelector<HTMLInputElement>('input[type=range]')!;
		expect(Number(input.value)).toBe(19.5);
		input.value = '7';
		input.dispatchEvent(new Event('input'));
		expect(live.setTime).toHaveBeenCalledExactlyOnceWith(7);
		btn('時計に戻す').click();
		expect(live.time.setMode).toHaveBeenLastCalledWith('clock');
		btn('×600').click();
		expect(live.clock.setSpeed).toHaveBeenLastCalledWith(600);
		expect(live.time.setMode).toHaveBeenCalledTimes(2);
	});

	test('天気（モックの weatherNames の順。自動は null）と、出来事（船・カモメ・流れ星・はぜる・汽笛・薪・空が白む）', async () => {
		await mount();
		const live = world.internals!;
		const kinds: Array<[string, string | null]> = [['天気:自動', null], ['晴れ', 'clear'], ['風', 'wind'], ['小雨', 'rainLight'], ['大雨', 'rainHeavy'], ['雪', 'snow'], ['桜', 'sakura'], ['落ち葉', 'leaves']];
		for (const [label, kind] of kinds) {
			btn(label).click();
			expect(live.weather.setFixed).toHaveBeenLastCalledWith(kind, { rampMs: PICK_RAMP_MS });
		}
		btn('船').click();
		btn('カモメ').click();
		btn('流れ星').click();
		btn('はぜる').click();
		btn('汽笛').click();
		btn('薪をくべる').click();
		btn('空が白む').click();
		expect(live.startShip).toHaveBeenCalledTimes(1);
		expect(live.startGulls).toHaveBeenCalledTimes(1);
		expect(live.skyEvents.shootingStar).toHaveBeenCalledTimes(1);
		expect(live.fire.pop).toHaveBeenCalledExactlyOnceWith(1);
		expect(live.sound.director.horn).toHaveBeenCalledExactlyOnceWith(0);
		expect(live.stoke.stoke).toHaveBeenCalledTimes(1);
		expect(live.skyEvents.dawnGlow).toHaveBeenCalledTimes(1);
	});

	test('明るさの地図・計測（5秒）：景色の調べる板の控え（internals.debug.buttons）の当の動きを呼ぶ。計測が書いた字は計測の行に出る', async () => {
		await mount();
		const live = world.internals!;
		btn('明るさの地図').click();
		expect(live.debug.buttons.get('明るさの地図')).toHaveBeenCalledTimes(1);
		expect(live.debug.buttons.get('計測（5秒）')).not.toHaveBeenCalled();
		btn('計測（5秒）').click();
		expect(live.debug.buttons.get('計測（5秒）')).toHaveBeenCalledTimes(1);
		expect(live.debug.buttons.get('明るさの地図')).toHaveBeenCalledTimes(1);
		// 計測の行（data-k="perf"）は、計測のボタンの中の debug.setPerf だけが書く。次のコマで写す
		events.emit('frame', frame());
		await nextTick();
		expect(field('perf').textContent).toBe('計測中…');
		live.debug.setPerf('1コマ 中央値 16.7ms / 95% 18.2ms（60 fps）');
		events.emit('frame', frame());
		await nextTick();
		expect(field('perf').textContent).toBe('1コマ 中央値 16.7ms / 95% 18.2ms（60 fps）');
		// 景色が控えに入れていないときは何もしない（投げない）
		live.debug.buttons.clear();
		expect(() => btn('明るさの地図').click()).not.toThrow();
		expect(() => btn('計測（5秒）').click()).not.toThrow();
	});

	test('2F に入れるロール：今の値を字に出し、押すと親に setUpper（画面の見え方だけ。景色の口は親が呼ぶ）', async () => {
		await mount();
		btn('2F に入れるロール：あり').click();
		expect(emitted).toEqual([['setUpper', false]]);
		props.upperAllowed = false;
		await nextTick();
		btn('2F に入れるロール：なし').click();
		expect(emitted).toEqual([['setUpper', false], ['setUpper', true]]);
	});

	test('3F へ・2F へ・1F へ：景色の goFloor。断られたら理由を知らせる。試しの扉の間は何もしない', async () => {
		await mount();
		btn('3F へ').click();
		expect(world.goFloor).toHaveBeenLastCalledWith(3);
		btn('2F へ').click();
		expect(world.goFloor).toHaveBeenLastCalledWith(2);
		expect(toast).not.toHaveBeenCalled();
		world.goFloor.mockReturnValueOnce({ ok: false, reason: 'locked' });
		btn('2F へ').click();
		expect(toast).toHaveBeenLastCalledWith('2F に入れるロールがありません');
		world.goFloor.mockReturnValueOnce({ ok: false, reason: 'same' });
		btn('1F へ').click();
		expect(toast).toHaveBeenLastCalledWith('いまは 1F です');
		world.goFloor.mockReturnValueOnce({ ok: false, reason: 'busy' });
		btn('1F へ').click();
		expect(toast).toHaveBeenLastCalledWith('扉が動いています');
		world.internals!.trial = { failed: vi.fn() };
		world.goFloor.mockClear();
		btn('1F へ').click();
		expect(world.goFloor).not.toHaveBeenCalled();
	});

	test('読み込みを遅らせる・失敗させる：次の移動に効く（字に映す）。本物の移動が始まったら戻す（試しの扉・起動の扉では戻さない）', async () => {
		await mount();
		const live = world.internals!;
		btn('読み込みを 5 秒遅らせる').click();
		await nextTick();
		btn('読み込みを 5 秒遅らせる（次は +5 秒）').click();
		btn('読み込みを失敗させる').click();
		await nextTick();
		expect(live.delayNextLoad).toHaveBeenCalledTimes(2);
		expect(live.failNextLoad).toHaveBeenCalledTimes(1);
		expect(buttons().map(b => b.textContent)).toContain('読み込みを 5 秒遅らせる（次は +10 秒）');
		expect(buttons().map(b => b.textContent)).toContain('読み込みを失敗させる（次の 1 回）');
		events.emit('rideStarted', { to: 1, boot: true });
		live.trial = { failed: vi.fn() };
		events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		expect(buttons().map(b => b.textContent)).toContain('読み込みを 5 秒遅らせる（次は +10 秒）');
		live.trial = null;
		events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		expect(buttons().map(b => b.textContent)).toContain('読み込みを 5 秒遅らせる');
		expect(buttons().map(b => b.textContent)).toContain('読み込みを失敗させる');
	});

	test('扉の確かめ（閉める・開ける・試しに乗る）と木の装い', async () => {
		await mount();
		const live = world.internals!;
		const loaded = vi.fn();
		live.startTrial.mockReturnValueOnce(null).mockReturnValueOnce({ loaded });
		btn('扉：閉める').click();
		expect(live.startTrial).toHaveBeenCalledTimes(1);
		btn('扉：開ける').click();
		live.trial = { failed: vi.fn() };
		btn('扉：開ける').click();
		expect(live.trial.failed).toHaveBeenCalledTimes(1);
		btn('扉：試しに乗る（同じ階）').click();
		expect(loaded).toHaveBeenCalledTimes(1);
		const dresses: Array<[string, string | null | undefined]> = [['装い:日付', undefined], ['クリスマス', 'christmas'], ['お正月', 'newYear'], ['バレンタイン', 'valentine'], ['七夕', 'tanabata'], ['ハロウィン', 'halloween'], ['飾らない', null]];
		for (const [label, id] of dresses) {
			btn(label).click();
			expect(live.balcony.olive.setDress).toHaveBeenLastCalledWith(id);
		}
	});

	test('低スペック：警告は親に lowSpec（覚えない）。次の起動で見直す・覚えを消すは端末の覚えを書き換えて知らせる', async () => {
		await mount();
		btn('低スペックの警告').click();
		expect(emitted).toEqual([['lowSpec']]);
		expect(loadLowSpec(vStorage)).toBe(false);
		btn('低スペック：次の起動で見直す').click();
		expect(loadLowSpec(vStorage)).toBe(true);
		expect(toast).toHaveBeenLastCalledWith('次に開いたとき、読み込んでしばらくしてから見直します');
		btn('低スペック：覚えを消す').click();
		expect(loadLowSpec(vStorage)).toBe(false);
		expect(toast).toHaveBeenLastCalledWith('この端末の低スペックの覚えを消しました');
	});

	test('英語の設定では、調べる板が書く字は日本語にならない', async () => {
		updateI18n(locales['en-US']);
		await mount();
		for (const b of buttons()) expect(b.textContent).not.toMatch(JAPANESE);
		expect(panel().querySelector('label span')!.textContent).toBe('Time');
		expect(buttons().map(b => b.textContent)).toEqual(expect.arrayContaining(['Brightness map', 'Measure (5 s)']));
	});
});

describe('VDebug（CSS。モック index.html 49・73〜79 行）', () => {
	const source = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VDebug.vue'), 'utf8');

	test('左下・z-index 40（ページを並べる画面の 35〜36 より上、起動の画面の 50 より下）。字と色と枠はモックのまま', () => {
		for (const rule of [
			'.debug, .debug * { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
			'.debug { position: fixed; left: max(12px, env(safe-area-inset-left)); bottom: max(12px, env(safe-area-inset-bottom)); z-index: 40; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #d8f6ff; background: rgba(4, 10, 20, .62); border: 1px solid rgba(159, 232, 255, .25); border-radius: 10px; padding: 8px 10px; max-width: min(92vw, 360px); pointer-events: auto; }',
			'.debug .row { display: flex; gap: 10px; flex-wrap: wrap; }',
			'.debug .controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }',
			'.debug button, .debug select { font: inherit; color: inherit; background: rgba(159, 232, 255, .1); border: 1px solid rgba(159, 232, 255, .3); border-radius: 6px; padding: 3px 7px; cursor: pointer; }',
			'.debug input[type=range] { width: 100%; }',
			'.debug label { display: flex; align-items: center; gap: 6px; width: 100%; }',
		]) expect(source).toContain(rule);
	});
});
