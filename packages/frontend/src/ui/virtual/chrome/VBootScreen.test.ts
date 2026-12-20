/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の起動画面（フロアの設計 5.5。モック ui/boot-screen.js）。景色の順番（world.js）は world.start から数えるので、その前（起動の前の準備・
// 低スペックの警告を選ぶ間・チャンクの読み込み）は bootFrame が来ない。モックと同じく、この部品が出た時点から暗い間を数え、
// 1.5 秒で細い線の階数計・扉の下の字・進みの線を出す。bootFrame が来たら受け渡し、継ぎ目で階数計が消えたり進みの線が戻ったりしない。
// 景色の bootFrame を受けて描く分は、virtual.test.ts の「起動画面」の試しで確かめる。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { V_WORLD } from '../inject.js';
import { createBootProgress } from '../logic/boot-progress.js';
import { createEmitter } from '../world-events.js';
import VBootScreen from './VBootScreen.vue';
import type { App } from 'vue';
import type { VBootFrame, VEmitter, VFloor, VWorldEvents } from '../world-types.js';

let app: App | undefined;
let host: HTMLElement;
let events: VEmitter<VWorldEvents>;

function mount(failure: { overDoors: boolean } | null = null, onDone?: () => void, floor: VFloor = 1) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	events = createEmitter<VWorldEvents>();
	app = createApp({ render: () => h(VBootScreen, { floor, failure, onDone }) });
	app.provide(V_WORLD, { events } as never);
	app.mount(host);
}

/** CSS モジュールの class（テストでは _名前_ハッシュ になる）で探す */
const part = <T extends Element = HTMLElement>(name: string): T => {
	const el = host.querySelector<T>(`[class*="_${name}_"]`);
	if (!el) throw new Error(`見つからない: ${name}`);
	return el;
};
const opacity = (name: string) => Number.parseFloat((part<HTMLElement | SVGElement>(name).style.opacity || '0'));
const dashoffset = () => Number.parseFloat(part<SVGPathElement>('bd-arc').getAttribute('stroke-dashoffset') ?? '1');

/** 景色の順番のコマ（景色の順番は暗い間を world.start から数えるので、来たばかりの間は fallbackDial が false） */
const frame = (o: Partial<VBootFrame>): VBootFrame => ({
	phase: 'dark', light: 0, fade: 0, fallbackDial: false, numeralLit: false, shown: 0, dial: null, floor: 1, ...o,
});

/** 景色が毎コマ（16ms ごと）bootFrame を出しながら、ms 進める */
function runWorld(ms: number, f: (t: number) => Partial<VBootFrame>) {
	for (let t = 0; t < ms; t += 16) {
		vi.advanceTimersByTime(16);
		events.emit('bootFrame', frame(f(t)));
	}
}

/**
 * モックの起動（src/main.js の start の 126〜127 行）と同じ段を入れた進み（logic/boot-progress.js）を、16ms ごとに ms 進めた見せる値。
 * コードの段（code）は初めから、字形の段（fonts）は fontsAt から（null なら読めないまま）
 */
function mockShown(ms: number, fontsAt: number | null): number {
	const p = createBootProgress();
	p.set('code', 1);
	for (let t = 0; t < ms; t += 16) {
		if (fontsAt != null && t >= fontsAt) p.set('fonts', 1);
		p.step(16);
	}
	return p.shown;
}

/** 字形の読み込み（document.fonts.ready）の偽物。返す関数を呼ぶと読めたことになる */
function stubFonts(): () => void {
	let resolveReady: () => void = () => {};
	const ready = new Promise<void>(r => {
		resolveReady = r;
	});
	Object.defineProperty(window.document, 'fonts', { configurable: true, value: { ready } });
	return () => resolveReady();
}

/** 約束の続き（字形が読めたあとの then）を流す */
async function flushPromises() {
	for (let i = 0; i < 3; i++) await Promise.resolve();
}

const originalFonts = Object.getOwnPropertyDescriptor(window.document, 'fonts');
/** この回の字形の読み込み（初めはまだ読めていない） */
let fontsReady: () => void = () => {};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
	fontsReady = stubFonts();
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
	vi.restoreAllMocks();
	if (originalFonts) Object.defineProperty(window.document, 'fonts', originalFonts);
	else delete (window.document as { fonts?: unknown }).fonts;
});

describe('VBootScreen：景色の順番が来る前', () => {
	test('bootFrame がなくても、部品が出てから 1.5 秒で細い線の階数計・扉の下の字・進みの線を出す（出る速さ 220ms）。それまでは暗い地だけ', () => {
		mount();
		vi.advanceTimersByTime(1400);
		expect(opacity('bd-fallback')).toBeLessThan(0.01);
		expect(opacity('boot-note')).toBeLessThan(0.01);
		expect(opacity('bd-arc')).toBeLessThan(0.01);
		expect(part('boot-bg').style.opacity).toBe('1');
		// 1.5 秒で出始め、220ms でおよそ 63%（1 - e^-1）
		vi.advanceTimersByTime(100 + 220);
		expect(opacity('bd-fallback')).toBeGreaterThan(0.5);
		expect(opacity('bd-fallback')).toBeLessThan(0.75);
		vi.advanceTimersByTime(900);
		expect(opacity('bd-fallback')).toBeGreaterThan(0.95);
		expect(opacity('boot-note')).toBeGreaterThan(0.95);
		expect(opacity('bd-arc')).toBeGreaterThan(0.95);
		expect(part('boot-bg').style.opacity).toBe('1');
		// 上の段は「UI を読み込んでいます」、下の段は景色が始まる前の「描画の準備」と割合
		expect(part('bn-title').textContent).toBe('UI を読み込んでいます');
		expect(part('bn-step-text').textContent).toBe('描画の準備をしています');
		expect(part('bn-pct').textContent).toBe(`${host.querySelector('#v-boot')?.getAttribute('aria-valuenow')}%`);
	});

	test('下の段は、景色が知らせた「いま組んでいるもの」（bootStep）にその場で替わり、割合は進みの線と同じ値。読み上げにも出す', async () => {
		mount();
		vi.advanceTimersByTime(2000);
		events.emit('bootStep', { step: 'city' });
		await nextTick();
		expect(part('bn-step-text').textContent).toBe('街と海を描いています');
		runWorld(32, () => ({ phase: 'building', light: 1, shown: 0.42 }));
		await nextTick();
		expect(part('bn-pct').textContent).toBe('42%');
		const boot = host.querySelector('#v-boot')!;
		expect(boot.getAttribute('aria-valuetext')).toBe('街と海を描いています 42%');
		events.emit('bootStep', { step: 'firstFrame' });
		await nextTick();
		runWorld(16, () => ({ phase: 'building', light: 1, shown: 0.9 }));
		expect(part('bn-step-text').textContent).toBe('最初の画面を描いています');
		expect(boot.getAttribute('aria-valuetext')).toBe('最初の画面を描いています 90%');
	});

	test('進みの線は、モックの start と同じく、部品が出た時点でコードの段（code）を入れ、待たされている間も少しずつ伸びる（読めた量＋0.12 へ時定数 4 秒）', () => {
		// 部品が出た時点は、UI V のコードが読めた時点（モックの start）。字形はまだ読めていない
		mount();
		vi.advanceTimersByTime(4000);
		// 読めた量 0.05 へ半減期 250ms、0.17 へ時定数 4 秒で、およそ 0.119
		expect(dashoffset()).toBeCloseTo(1 - mockShown(4000, null), 2);
		expect(host.querySelector('#v-boot')?.getAttribute('aria-valuenow')).toBe('12');
	});

	test('字形が読めたら（document.fonts.ready）字形の段（fonts）も入れる。低スペックの警告を選ぶまで待つ 10 秒で、モックと同じおよそ 0.26', async () => {
		fontsReady();
		mount();
		await flushPromises();
		vi.advanceTimersByTime(10_000);
		expect(dashoffset()).toBeCloseTo(1 - mockShown(10_000, 0), 2);
		expect(host.querySelector('#v-boot')?.getAttribute('aria-valuenow')).toBe('26');
	});

	test('外したあとに字形が読めても、進みは入れず回さない', async () => {
		mount();
		app?.unmount();
		app = undefined;
		fontsReady();
		await flushPromises();
		vi.advanceTimersByTime(1000);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('裏のタブで rAF が来なくても、100ms ごとに進む（モックの schedule）', () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
		mount();
		vi.advanceTimersByTime(2700);
		expect(opacity('bd-fallback')).toBeGreaterThan(0.95);
		expect(dashoffset()).toBeLessThan(1);
	});

	test('起動できなかった（failure）ときは、自分では回さない（暗い地だけ。理由の窓は VRendererFailed）', () => {
		mount({ overDoors: false });
		vi.advanceTimersByTime(2700);
		expect(opacity('bd-fallback')).toBeLessThan(0.01);
		expect(part('boot-note').style.opacity).toBe('0');
		expect(part('bd-arc').style.opacity).toBe('0');
		expect(part('boot-bg').style.opacity).toBe('1');
	});

	test('描く値が動かなくなったら（階数計・字・線が出きり、進みの線が読めた量＋0.12 に追いついた）自分でも回すのをやめ、景色の進み（bootProgress）・窓の大きさ・字形の読み込みが来たら回し直す', async () => {
		// 低スペックの警告を選ぶまで待つ間など、景色が始まらないままでも毎コマ描き続けない（見た目は回し続けたときと同じ）
		mount();
		vi.advanceTimersByTime(60_000);
		// 読めた量はコードの段 0.05。0.17 に追いつく
		expect(dashoffset()).toBeCloseTo(1 - 0.17, 4);
		expect(opacity('bd-fallback')).toBe(1);
		expect(vi.getTimerCount()).toBe(0);
		// 景色が段の割合を渡したら、また回して伸ばす
		events.emit('bootProgress', { stage: 'code', value: 1 });
		events.emit('bootProgress', { stage: 'renderer', value: 1 });
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		vi.advanceTimersByTime(2000);
		expect(dashoffset()).toBeLessThan(0.82);
		vi.advanceTimersByTime(60_000);
		expect(dashoffset()).toBeCloseTo(1 - 0.32, 4);
		expect(vi.getTimerCount()).toBe(0);
		// 窓の大きさが変わったら、並べ直して描き、また止まる
		window.dispatchEvent(new Event('resize'));
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		vi.advanceTimersByTime(1000);
		expect(vi.getTimerCount()).toBe(0);
		expect(dashoffset()).toBeCloseTo(1 - 0.32, 4);
		// 字形が読めたら、また回して伸ばす（読めた量 0.30・上限 0.42）
		fontsReady();
		await flushPromises();
		expect(vi.getTimerCount()).toBeGreaterThan(0);
		vi.advanceTimersByTime(60_000);
		expect(dashoffset()).toBeCloseTo(1 - 0.42, 4);
		expect(vi.getTimerCount()).toBe(0);
	});

	test('外したら回すのをやめる（待っている時計を残さない）', () => {
		mount();
		vi.advanceTimersByTime(500);
		app?.unmount();
		app = undefined;
		vi.advanceTimersByTime(1000);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('VBootScreen：景色の bootFrame への受け渡し', () => {
	test('3F HATARIA の起動案内と針は、1F に戻った場合も実際の階に従う', async () => {
		mount(null, undefined, 3);
		events.emit('bootStep', { step: 'fire' });
		runWorld(32, () => ({ phase: 'building', floor: 3, light: 1, shown: 0.42 }));
		await nextTick();
		const needle = part<SVGLineElement>('bd-needle');
		const angle = () => Number(needle.getAttribute('x2')) - Number(needle.getAttribute('x1'));
		expect(angle()).toBeGreaterThan(0);
		expect(part('bn-step-text').textContent).toBe('池と席を用意しています');
		expect(host.querySelector('#v-boot')!.getAttribute('aria-valuetext')).toBe('池と席を用意しています 42%');
		runWorld(32, () => ({ phase: 'building', floor: 1, light: 1, shown: 0.5 }));
		await nextTick();
		expect(angle()).toBeLessThan(0);
		expect(part('bn-step-text').textContent).toBe('焚き火と席を用意しています');
		runWorld(32, () => ({ phase: 'building', floor: 2, light: 1, shown: 0.6 }));
		expect(angle()).toBe(0);
	});

	test('景色の順番が暗い間を 0 から数え直しても、細い線の階数計は消えず、進みの線は戻らない', () => {
		mount();
		vi.advanceTimersByTime(2700);
		expect(opacity('bd-fallback')).toBeGreaterThan(0.95);
		const before = dashoffset();
		expect(before).toBeLessThan(1);
		// 景色が始まった：暗いまま、景色の順番の fallbackDial はまだ false、見せる進みも 0 から
		runWorld(1000, t => ({ shown: t / 100000 }));
		expect(opacity('bd-fallback')).toBeGreaterThan(0.95);
		expect(opacity('boot-note')).toBeGreaterThan(0.95);
		expect(opacity('bd-arc')).toBeGreaterThan(0.95);
		expect(dashoffset()).toBeLessThanOrEqual(before);
		// 景色が渡す段の割合（bootProgress）は自分の進みにも入るので、線は伸び続ける
		const mid = dashoffset();
		events.emit('bootProgress', { stage: 'code', value: 1 });
		events.emit('bootProgress', { stage: 'renderer', value: 1 });
		runWorld(500, () => ({ shown: 0.02 }));
		expect(dashoffset()).toBeLessThan(mid - 0.05);
	});

	test('受け渡したあとは自分では回さず、景色の様子を描く。描き手が立ち上がったら（lighting）階数計は消え、景色の進みが先なら、そちらを描く', () => {
		mount();
		vi.advanceTimersByTime(2700);
		runWorld(200, () => ({}));
		runWorld(1200, () => ({ phase: 'lighting', light: 1, shown: 0.3 }));
		expect(opacity('bd-fallback')).toBeLessThan(0.01);
		// 灯りと一緒に出る進みの線と字は残る。地は透けて扉が見える
		expect(opacity('bd-arc')).toBeGreaterThan(0.95);
		expect(opacity('boot-note')).toBeGreaterThan(0.95);
		expect(part('boot-bg').style.opacity).toBe('0');
		expect(dashoffset()).toBeCloseTo(0.7, 4);
		// 景色がコマを出さない間は、何も動かない（自分の回しは止まっている）
		const shownBefore = part('bd-arc').getAttribute('stroke-dashoffset');
		vi.advanceTimersByTime(2000);
		expect(part('bd-arc').getAttribute('stroke-dashoffset')).toBe(shownBefore);
	});

	test('done のコマで done を出す', async () => {
		const done = vi.fn();
		mount(null, done);
		vi.advanceTimersByTime(100);
		events.emit('bootFrame', frame({ phase: 'done', fade: 1, shown: 1 }));
		await nextTick();
		expect(done).toHaveBeenCalledTimes(1);
	});
});
