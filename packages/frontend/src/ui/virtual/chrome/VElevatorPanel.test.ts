/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_LEFT_ISLAND, V_WORLD, createVLeftIsland } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import VChrome from './VChrome.vue';
import VLeftIsland from './VLeftIsland.vue';
import VElevatorPanel from './VElevatorPanel.vue';
import type { App } from 'vue';
import type { VLeftIsland as VLeftIslandHub } from '../inject.js';
import type { VEmitter, VFloor, VFrame, VWorldEvents } from '../world-types.js';

const preloadFloor = vi.hoisted(() => vi.fn());
vi.mock('../logic/floor-modules.js', () => ({ preloadFloor }));

// ── happy-dom は大きさを測らないので、ResizeObserver は手で呼ぶ偽物、getBoundingClientRect は class ごとの決まった値にする ──
class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}
type Box = { left: number; top: number; width: number; height: number };
const BOXES: Array<[string, Box]> = [
	['lc-row', { left: 12, top: 12, width: 250, height: 50 }],
	['lc-cap', { left: 11, top: 11, width: 0, height: 0 }],
	['top-right', { left: 800, top: 16, width: 208, height: 42 }],
];
const rectOf = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b }) as DOMRect;

const state = reactive({ floor: 1 as VFloor, upperAllowed: true, calm: false, blocked: false });
const picks: VFloor[] = [];
const panelRef = ref<InstanceType<typeof VElevatorPanel> | null>(null);
let app: App | undefined;
let host: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };
let island: VLeftIslandHub;
let unlistenEsc: () => void;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	island = createVLeftIsland();
	app = createApp({
		render: () => h(VChrome, { calm: state.calm, onFloor: () => panelRef.value?.toggle() }, {
			left: () => h(VLeftIsland, { calm: state.calm }),
			default: () => h(VElevatorPanel, { ref: panelRef, ...state, onPick: (to: VFloor) => picks.push(to) }),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_LEFT_ISLAND, island);
	app.mount(host);
}

const cap = () => host.querySelector<HTMLElement>('.lc-cap')!;
const floorBtn = () => cap().querySelector<HTMLButtonElement>('.lc-row > button.lc-floor')!;
const panel = () => cap().querySelector<HTMLElement>('.li-body > #elevator-panel')!;
const evBtn = (n: number) => panel().querySelector<HTMLButtonElement>(`button.ev-btn[data-floor="${n}"]`)!;
const msg = () => panel().querySelector<HTMLElement>('p.ev-locked')!;
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };
const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const pointerDown = (target: Element) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

async function openPanel() {
	floorBtn().click();
	await nextTick();
	frames(16);
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		const hit = BOXES.find(([cls]) => this.classList.contains(cls));
		return rectOf(hit ? hit[1] : { left: 0, top: 0, width: 0, height: 0 });
	});
	Object.assign(state, { floor: 1, upperAllowed: true, calm: false, blocked: false });
	picks.length = 0;
	unlistenEsc = listenEsc(window);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	unlistenEsc();
	escStack.close('elevator');
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('階を移る操作盤（elevator-panel.js）', () => {
	test('真鍮の操作盤は屋上・書斎・ラウンジの順。階数計の目盛りは三つ', async () => {
		mount();
		// 中身は島が胴の置き場を作ってから描く
		await nextTick();
		const root = panel();
		expect(root.classList.contains('ev-panel')).toBe(true);
		expect(root.classList.contains('li-panel')).toBe(true);
		expect(root.getAttribute('role')).toBe('dialog');
		expect(root.getAttribute('aria-label')).toBe('エレベーター');
		expect(root.classList.contains('calm')).toBe(false);
		const inner = root.querySelector(':scope > .ev-inner')!;
		expect([...inner.children].map(e => e.classList.contains('ev-plate') ? 'plate' : e.classList.contains('ev-locked') ? 'msg' : '?')).toEqual(['plate', 'msg']);
		const plate = inner.querySelector(':scope > .ev-plate')!;
		const dial = plate.querySelector<SVGSVGElement>(':scope > svg.ev-dial')!;
		expect(dial.getAttribute('viewBox')).toBe('0 0 120 64');
		expect(dial.getAttribute('aria-hidden')).toBe('true');
		expect(dial.querySelector('path.ev-dial-arc')!.getAttribute('d')).toBe('M8 62 A52 52 0 0 1 112 62');
		const ticks = [...dial.querySelectorAll('line.ev-dial-tick')].map(l => l.getAttribute('transform'));
		expect(ticks).toEqual(['rotate(-64 60 60)', 'rotate(0 60 60)', 'rotate(64 60 60)']);
		expect([...dial.querySelectorAll('text.ev-dial-num')].map(t => t.textContent)).toEqual(['1', '2', '3']);
		const needle = dial.querySelector<SVGLineElement>('line.ev-needle')!;
		expect(['x1', 'y1', 'x2', 'y2'].map(k => needle.getAttribute(k))).toEqual(['60', '60', '60', '36']);
		const hub = dial.querySelector('circle.ev-dial-hub')!;
		expect(['cx', 'cy', 'r'].map(k => hub.getAttribute(k))).toEqual(['60', '60', '4.2']);
		// 行：ボタンと名前の組が 3・2・1 の順
		const rows = plate.querySelector(':scope > .ev-rows')!;
		expect([...rows.children].map(e => (e.tagName === 'BUTTON' ? `btn${(e as HTMLElement).dataset.floor}` : e.textContent))).toEqual(['btn3', '屋上 HATARIA', 'btn2', '書斎', 'btn1', 'ラウンジ']);
		for (const n of [1, 2, 3]) {
			const b = evBtn(n);
			expect(b.type).toBe('button');
			expect(b.querySelector(':scope > span.ev-num')!.textContent).toBe(String(n));
			expect(b.querySelector(':scope > span.ev-num')!.getAttribute('aria-hidden')).toBe('true');
			expect(b.nextElementSibling!.classList.contains('ev-name')).toBe(true);
			expect(b.nextElementSibling!.getAttribute('aria-hidden')).toBe('true');
		}
		const lock = evBtn(2).querySelector(':scope > i.ev-lock')!;
		expect(lock.classList.contains('ti')).toBe(true);
		expect(lock.classList.contains('ti-lock')).toBe(true);
		expect(lock.getAttribute('aria-hidden')).toBe('true');
		expect(evBtn(1).querySelector('.ev-lock')).toBeNull();
		// 一行は隠れていて、鍵の絵と理由
		expect(msg().getAttribute('role')).toBe('status');
		expect(msg().hidden).toBe(true);
		expect(msg().querySelector(':scope > i.ti.ti-lock')!.getAttribute('aria-hidden')).toBe('true');
		expect(msg().querySelector(':scope > span')!.textContent).toBe('2F 書斎はロールによって制御されています');
	});

	test('2F に入れなくても 3F へ直接移れる。移動待ちの連打では別の階を選ばない', async () => {
		vi.useFakeTimers();
		preloadFloor.mockClear();
		state.upperAllowed = false;
		mount();
		await openPanel();
		expect(evBtn(3).querySelector('.ev-lock')).toBeNull();
		expect(evBtn(3).getAttribute('aria-label')).toBe('3F 屋上 HATARIA');
		evBtn(2).click();
		await nextTick();
		expect(msg().hidden).toBe(false);
		expect(preloadFloor).not.toHaveBeenCalled();
		evBtn(3).click();
		expect(preloadFloor).toHaveBeenCalledExactlyOnceWith(3);
		expect(picks).toEqual([]);
		await nextTick();
		expect(msg().hidden).toBe(true);
		expect(evBtn(3).classList.contains('lit')).toBe(true);
		evBtn(2).click();
		vi.advanceTimersByTime(320);
		expect(picks).toEqual([3]);
		expect(preloadFloor).toHaveBeenCalledTimes(1);
	});

	test('3F で開くと屋上にフォーカスが移り、1F に直接戻れる', async () => {
		vi.useFakeTimers();
		state.floor = 3;
		state.calm = true;
		mount();
		await openPanel();
		frames(400);
		vi.advanceTimersByTime(0);
		expect(window.document.activeElement).toBe(evBtn(3));
		const lamp = () => panel().querySelector('.ev-dial-num[data-lit="true"]')?.textContent;
		expect(lamp()).toBe('3');
		evBtn(1).click();
		await nextTick();
		expect(lamp()).toBe('1');
		expect(evBtn(3).getAttribute('aria-current')).toBe('true');
		expect(panel().querySelector<SVGLineElement>('.ev-needle')?.style.transform).toBe('rotate(64deg)');
		vi.advanceTimersByTime(320);
		expect(picks).toEqual([1]);
	});

	test('いまの階のボタンだけ灯り（here・aria-current）、針はその階へ振れる', async () => {
		mount();
		await nextTick();
		expect(evBtn(1).classList.contains('here')).toBe(true);
		expect(evBtn(1).getAttribute('aria-current')).toBe('true');
		expect(evBtn(2).classList.contains('here')).toBe(false);
		expect(evBtn(2).hasAttribute('aria-current')).toBe(false);
		expect(evBtn(1).getAttribute('aria-label')).toBe('1F ラウンジ');
		expect(evBtn(2).getAttribute('aria-label')).toBe('2F 書斎');
		expect(panel().querySelector<SVGLineElement>('.ev-needle')!.style.transform).toBe('rotate(-64deg)');
		state.floor = 2;
		await nextTick();
		expect(evBtn(2).classList.contains('here')).toBe(true);
		expect(evBtn(2).getAttribute('aria-current')).toBe('true');
		expect(evBtn(1).hasAttribute('aria-current')).toBe(false);
		expect(panel().querySelector<SVGLineElement>('.ev-needle')!.style.transform).toBe('rotate(0deg)');
		state.floor = 3;
		await nextTick();
		expect(evBtn(2).hasAttribute('aria-current')).toBe(false);
		expect(evBtn(3).getAttribute('aria-current')).toBe('true');
		expect(panel().querySelector<SVGLineElement>('.ev-needle')!.style.transform).toBe('rotate(64deg)');
	});

	test('札を押すと左上の島の胴が操作盤になり、札そのものが × になる（aria-expanded="true"・「エレベーターを閉じる」）', async () => {
		mount();
		const label = floorBtn().getAttribute('aria-label');
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		await openPanel();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
		expect(floorBtn().getAttribute('aria-label')).toBe('エレベーターを閉じる');
		expect(floorBtn().querySelector('.lc-floor-ic > .ti-x')).not.toBeNull();
		expect(island.kind).toBe('panel');
		expect(panel().inert).toBe(false);
		expect(cap().classList.contains('open')).toBe(true);
		expect(escStack.size).toBe(1);
		floorBtn().click();
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(floorBtn().getAttribute('aria-label')).toBe(label);
	});

	test('開いたら、島が伸びて見えてから今の階のボタンへフォーカス（220ms。動きを減らす設定では待たない）', async () => {
		vi.useFakeTimers();
		mount();
		await openPanel();
		frames(400);
		vi.advanceTimersByTime(219);
		expect(window.document.activeElement).not.toBe(evBtn(1));
		vi.advanceTimersByTime(1);
		expect(window.document.activeElement).toBe(evBtn(1));
	});

	test('もう一度押す・Esc で閉じ、フォーカスは札へ戻る', async () => {
		mount();
		await openPanel();
		evBtn(1).focus();
		floorBtn().click();
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(floorBtn());
		expect(escStack.size).toBe(0);

		await openPanel();
		evBtn(2).focus();
		press(evBtn(2), 'Escape');
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(floorBtn());

		// フォーカスが外（本文）にあっても、窓の Esc で閉じて札へ戻す
		await openPanel();
		floorBtn().blur();
		press(window.document.body, 'Escape');
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(floorBtn());
	});

	test('外を押すと静かに閉じる（カプセルの中は外に数えない。板の中にフォーカスがあっても札へは戻さない）', async () => {
		mount();
		await openPanel();
		pointerDown(panel());
		pointerDown(floorBtn());
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		elsewhere.focus();
		pointerDown(elsewhere);
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(elsewhere);
		frames(16);
		expect(island.kind).toBeNull();
	});

	test('行き先を押すと沈んで灯り（lit）、320ms で胴を閉じて札へフォーカスを戻してから pick', async () => {
		vi.useFakeTimers();
		mount();
		await openPanel();
		evBtn(2).click();
		await nextTick();
		expect(evBtn(2).classList.contains('lit')).toBe(true);
		// 灯っている間は、ほかを押しても受けない
		evBtn(2).click();
		vi.advanceTimersByTime(319);
		expect(picks).toEqual([]);
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(picks).toEqual([2]);
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(floorBtn());
		// 灯りは、しまう間も残り、次に映し直すとき（開く・着く）に消える
		expect(evBtn(2).classList.contains('lit')).toBe(true);
		await openPanel();
		expect(evBtn(2).classList.contains('lit')).toBe(false);
	});

	test('いまの階を押しても何もしない', async () => {
		vi.useFakeTimers();
		mount();
		await openPanel();
		evBtn(1).click();
		vi.advanceTimersByTime(400);
		expect(evBtn(1).classList.contains('lit')).toBe(false);
		expect(picks).toEqual([]);
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
	});

	test('2F に入れない人の「2」には鍵（ti-lock）と沈んだ色。名前は「2F 書斎（ロールが必要です）」で、押すと理由が出る', async () => {
		vi.useFakeTimers();
		state.upperAllowed = false;
		mount();
		await openPanel();
		const two = evBtn(2);
		expect(two.classList.contains('locked')).toBe(true);
		expect(two.getAttribute('aria-label')).toBe('2F 書斎（ロールが必要です）');
		expect(evBtn(1).classList.contains('locked')).toBe(false);
		two.click();
		await nextTick();
		expect(msg().hidden).toBe(false);
		expect(msg().querySelector('i')!.className).toBe('ti ti-lock');
		expect(msg().querySelector('span')!.textContent).toBe('2F 書斎はロールによって制御されています');
		vi.advanceTimersByTime(400);
		expect(picks).toEqual([]);
		expect(two.classList.contains('lit')).toBe(false);

		// ロールが戻ったら、鍵も理由も消える
		state.upperAllowed = true;
		await nextTick();
		expect(two.classList.contains('locked')).toBe(false);
		expect(two.getAttribute('aria-label')).toBe('2F 書斎');
		expect(msg().hidden).toBe(true);
	});

	test('開き直すと一行は隠れている', async () => {
		state.upperAllowed = false;
		mount();
		await openPanel();
		evBtn(2).click();
		await nextTick();
		expect(msg().hidden).toBe(false);
		floorBtn().click();
		await nextTick();
		await openPanel();
		expect(msg().hidden).toBe(true);
	});

	test('扉が動いている間（blocked）は札を押しても開かない', async () => {
		state.blocked = true;
		mount();
		await openPanel();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(island.kind).toBeNull();
	});

	test('showNotice：扉が動いていても板を開いて、知らせの絵（alert-circle）と文を出す。フォーカスは今の階へ', async () => {
		vi.useFakeTimers();
		state.blocked = true;
		mount();
		panelRef.value!.showNotice('2F に上がれませんでした。もう一度お試しください');
		await nextTick();
		frames(400);
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
		expect(msg().hidden).toBe(false);
		expect(msg().querySelector('i')!.className).toBe('ti ti-alert-circle');
		expect(msg().querySelector('span')!.textContent).toBe('2F に上がれませんでした。もう一度お試しください');
		vi.advanceTimersByTime(220);
		expect(window.document.activeElement).toBe(evBtn(1));
	});

	test('showStatus：待つ間の一行（elevator の絵）を出し、その間はボタンを押せない（busy・aria-disabled）。null で消して静かに閉じる', async () => {
		vi.useFakeTimers();
		mount();
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		elsewhere.focus();
		// 出していなければ null は何もしない
		panelRef.value!.showStatus(null);
		await nextTick();
		expect(evBtn(1).hasAttribute('aria-disabled')).toBe(false);
		panelRef.value!.showStatus('移動しています…');
		await nextTick();
		frames(400);
		vi.advanceTimersByTime(400);
		expect(floorBtn().getAttribute('aria-expanded')).toBe('true');
		expect(panel().classList.contains('busy')).toBe(true);
		expect(evBtn(1).getAttribute('aria-disabled')).toBe('true');
		expect(evBtn(2).getAttribute('aria-disabled')).toBe('true');
		expect(evBtn(3).getAttribute('aria-disabled')).toBe('true');
		expect(msg().querySelector('i')!.className).toBe('ti ti-elevator');
		expect(msg().querySelector('span')!.textContent).toBe('移動しています…');
		// フォーカスは動かさない
		expect(window.document.activeElement).toBe(elsewhere);
		evBtn(2).click();
		vi.advanceTimersByTime(400);
		expect(evBtn(2).classList.contains('lit')).toBe(false);
		expect(picks).toEqual([]);

		panelRef.value!.showStatus(null);
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(panel().classList.contains('busy')).toBe(false);
		expect(evBtn(1).getAttribute('aria-disabled')).toBe('false');
		expect(msg().hidden).toBe(true);
		expect(window.document.activeElement).toBe(elsewhere);
	});

	test('ほかの押して開くもの（左メニュー・人の一覧）を開くと、操作盤は静かに閉じる（フォーカスは動かさない）', async () => {
		mount();
		await openPanel();
		const menu = island.panel('menu', { exclusive: true });
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		elsewhere.focus();
		menu.want({ w: 264, h: 400 });
		await nextTick();
		expect(floorBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(elsewhere);
		expect(escStack.size).toBe(0);
	});

	test('動きを減らす設定では、板に calm が付く', () => {
		state.calm = true;
		mount();
		expect(panel().classList.contains('calm')).toBe(true);
	});

	test('外れると置き場を返し、Esc の積み重ねを外す', async () => {
		mount();
		await openPanel();
		const node = panel();
		app!.unmount();
		app = undefined;
		expect(node.isConnected).toBe(false);
		expect(escStack.size).toBe(0);
	});
});
