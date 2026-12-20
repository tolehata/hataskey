/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, reactive } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_LEFT_ISLAND, V_WORLD, createVActions, createVLeftIsland } from '../inject.js';
import VChrome from './VChrome.vue';
import VLeftIsland from './VLeftIsland.vue';
import type { App } from 'vue';
import type { VLeftIsland as VLeftIslandHub } from '../inject.js';
import type { VEmitter, VFrame, VWorldEvents } from '../world-types.js';

// ── happy-dom は大きさを測らないので、ResizeObserver は手で呼ぶ偽物、getBoundingClientRect は class ごとの決まった値にする ──
class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}

type Box = { left: number; top: number; width: number; height: number };
/** 左上の 1 行目（≡・札・人で 250px）・左上の箱・右上の並び（1024 の窓の右端から 16px） */
const BOXES: Array<[string, Box]> = [
	['lc-row', { left: 12, top: 12, width: 250, height: 50 }],
	['lc-cap', { left: 11, top: 11, width: 0, height: 0 }],
	['top-right', { left: 800, top: 16, width: 208, height: 42 }],
];
const rectOf = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b }) as DOMRect;

const props = reactive({ calm: false });
let app: App | undefined;
let host: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };
let island: VLeftIslandHub;

function mount(before?: (hub: VLeftIslandHub) => void) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	island = createVLeftIsland();
	before?.(island);
	app = createApp({
		render: () => h(VChrome, {}, { left: () => h(VLeftIsland, { calm: props.calm }) }),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
	app.provide(V_LEFT_ISLAND, island);
	app.mount(host);
}

const cap = () => host.querySelector<HTMLElement>('.lc-cap')!;
const body = () => cap().querySelector<HTMLElement>(':scope > .li-body')!;
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		const hit = BOXES.find(([cls]) => this.classList.contains(cls));
		return rectOf(hit ? hit[1] : { left: 0, top: 0, width: 0, height: 0 });
	});
	props.calm = false;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('左上の島（left-island.js）', () => {
	test('ガラス・縁の SVG・胴が左上の箱の 1 行目より前に入る（縁の絵はモックと同じ id と形）', () => {
		mount();
		const kids = [...cap().children];
		expect(kids.map(e => ['li-glass', 'li-edge', 'li-body', 'lc-row'].find(c => e.classList.contains(c)))).toEqual(['li-glass', 'li-edge', 'li-body', 'lc-row']);
		const svg = cap().querySelector('svg.li-edge')!;
		expect(svg.getAttribute('aria-hidden')).toBe('true');
		const stops = [...svg.querySelectorAll('#li-line-grad stop')].map(s => [s.getAttribute('offset'), s.getAttribute('stop-opacity')]);
		expect(stops).toEqual([['0', '0.34'], ['0.35', '0.2'], ['1', '0.12']]);
		expect(svg.querySelector('#li-blur feGaussianBlur')!.getAttribute('stdDeviation')).toBe('11');
		expect(svg.querySelector('mask#li-out')!.getAttribute('maskUnits')).toBe('userSpaceOnUse');
		expect(svg.querySelector('g[mask="url(#li-out)"] > path.ni-shadow')!.getAttribute('filter')).toBe('url(#li-blur)');
		expect(svg.querySelector('g[clip-path="url(#li-clip)"] > path.li-line')).not.toBeNull();
	});

	test('毎コマ、頭（1 行目のまわり 1px）の大きさで箱・ガラス・縁を描く', () => {
		mount();
		frames(32);
		expect(cap().style.width).toBe('252px');
		expect(cap().style.height).toBe('52px');
		const glass = cap().querySelector<HTMLElement>('.li-glass')!;
		expect(glass.style.clipPath).toMatch(/^path\('M/);
		expect(body().style.clipPath).toBe(glass.style.clipPath);
		const d = cap().querySelector('path.li-line')!.getAttribute('d');
		expect(d).toBeTruthy();
		expect(cap().querySelector('#li-clip path')!.getAttribute('d')).toBe(d);
		const mask = cap().querySelector('mask#li-out')!;
		expect([mask.getAttribute('x'), mask.getAttribute('y'), mask.getAttribute('width'), mask.getAttribute('height')]).toEqual(['-120', '-120', '492', '292']);
		expect(island.headRect).toEqual({ right: 11 + 252, bottom: 11 + 52 });
	});

	test('横から縦へ回すと、次の3D描画を待たずガラスと縁もボタンの幅に縮む', () => {
		mount();
		frames(32);
		const row = cap().querySelector<HTMLElement>('.lc-row')!;
		const path = cap().querySelector('path.li-line')!;
		const before = path.getAttribute('d');
		row.getBoundingClientRect = () => rectOf({ left: 12, top: 12, width: 122, height: 46 });
		window.dispatchEvent(new Event('resize'));
		expect(cap().style.width).toBe('124px');
		expect(cap().style.height).toBe('48px');
		expect(path.getAttribute('d')).not.toBe(before);
		expect(cap().querySelector<HTMLElement>('.li-glass')!.style.clipPath).toBe(body().style.clipPath);
	});

	test('入る前に頼んだ置き場は、入ったときに胴の中に作る（中身の根の形に li-panel を足し、押せない）', () => {
		let el: HTMLElement | null = null;
		let panel: ReturnType<VLeftIslandHub['panel']> | null = null;
		mount(hub => {
			panel = hub.panel('roster', { class: ['lc-roster'], attrs: { id: 'lc-roster', role: 'region', 'aria-label': '一緒にいる人' }, bottom: 108, exclusive: true });
			el = panel.el.value;
		});
		expect(el).toBeNull();
		const node = body().querySelector<HTMLElement>(':scope > div#lc-roster')!;
		expect(node).not.toBeNull();
		expect(node.classList.contains('lc-roster')).toBe(true);
		expect(node.classList.contains('li-panel')).toBe(true);
		expect(node.getAttribute('role')).toBe('region');
		expect(node.getAttribute('aria-label')).toBe('一緒にいる人');
		expect(node.inert).toBe(true);
		expect(panel!.el.value).toBe(node);
	});

	test('want で胴が中身の大きさへ伸びて中身が浮かび、カプセルに open と lifted が付く。null で縮み、縮み終わると外れる', () => {
		mount();
		const roster = island.panel('roster', { tag: 'div', class: ['lc-roster'], bottom: 108, exclusive: true });
		const node = roster.el.value!;
		frames(32);
		expect(node.classList.contains('on')).toBe(false);
		roster.want({ w: 320, h: 200 });
		frames(16);
		expect(roster.shown).toBe(true);
		expect(island.kind).toBe('roster');
		expect(node.inert).toBe(false);
		expect(cap().classList.contains('open')).toBe(true);
		expect(cap().classList.contains('lifted')).toBe(true);
		// 首はない（右上のカプセルに届かない）ので、中身は頭のすぐ下から。高さは画面に収まるので頼んだまま
		expect(node.style.top).toBe('52px');
		expect(node.style.width).toBe('320px');
		expect(node.style.height).toBe('200px');
		frames(1200);
		expect(node.classList.contains('on')).toBe(true);
		expect(node.style.opacity).toBe('1.000');
		expect(cap().style.width).toBe('320px');
		expect(cap().style.height).toBe('252px');

		roster.want(null);
		frames(16);
		expect(roster.shown).toBe(false);
		expect(node.inert).toBe(true);
		expect(cap().classList.contains('open')).toBe(false);
		// 縮み終わるまでは幕より手前のまま
		expect(cap().classList.contains('lifted')).toBe(true);
		frames(1500);
		expect(cap().classList.contains('lifted')).toBe(false);
		expect(node.classList.contains('on')).toBe(false);
		expect(node.style.opacity).toBe('0.000');
		expect(cap().style.height).toBe('52px');
	});

	test('胴の高さは、画面の下に空ける高さで切る（最低 80px）', () => {
		mount();
		const roster = island.panel('roster', { bottom: 108, exclusive: true });
		roster.want({ w: 320, h: 5000 });
		frames(16);
		// 768 − 108 − (11 + 52)
		expect(roster.el.value!.style.height).toBe('597px');
		roster.want({ w: 320, h: 5000, bottom: 700 });
		frames(16);
		expect(roster.el.value!.style.height).toBe('80px');
	});

	test('押して開くものは同時に 1 つ：あとから開いた方だけが胴に出て、前の方に onEvict が来る', () => {
		mount();
		const onEvictMenu = vi.fn();
		const menu = island.panel('menu', { exclusive: true, onEvict: onEvictMenu });
		const roster = island.panel('roster', { exclusive: true });
		menu.want({ w: 300, h: 400 });
		frames(16);
		expect(island.kind).toBe('menu');
		roster.want({ w: 320, h: 200 });
		expect(onEvictMenu).toHaveBeenCalledOnce();
		frames(16);
		expect(island.kind).toBe('roster');
		expect(menu.shown).toBe(false);
		expect(roster.shown).toBe(true);
		expect(menu.el.value!.inert).toBe(true);
		expect(roster.el.value!.inert).toBe(false);
	});

	test('押して開くものでない中身（exclusive なし）では、カプセルに open も lifted も付けない', () => {
		mount();
		const panel = island.panel('panel');
		panel.want({ w: 240, h: 200 });
		frames(400);
		expect(panel.shown).toBe(true);
		expect(cap().classList.contains('open')).toBe(false);
		expect(cap().classList.contains('lifted')).toBe(false);
	});

	test('動きを減らす設定では、胴は一度に出て、中身だけが薄れて出る', () => {
		props.calm = true;
		mount();
		const roster = island.panel('roster', { exclusive: true });
		roster.want({ w: 320, h: 200 });
		frames(16);
		expect(cap().style.width).toBe('320px');
		expect(cap().style.height).toBe('252px');
		const o = Number(roster.el.value!.style.opacity);
		expect(o).toBeGreaterThan(0);
		expect(o).toBeLessThan(1);
	});

	test('外れると胴の置き場を消して null に戻し、カプセルの印を外す。入り直すと作り直す', () => {
		mount();
		const roster = island.panel('roster', { class: ['lc-roster'], exclusive: true });
		roster.want({ w: 320, h: 200 });
		frames(16);
		const node = roster.el.value!;
		expect(cap().classList.contains('open')).toBe(true);
		app!.unmount();
		app = undefined;
		expect(node.isConnected).toBe(false);
		expect(roster.el.value).toBeNull();
		expect(island.kind).toBeNull();
		host.remove();

		// 同じ口（hub）のまま、島だけ入り直す
		const hub = island;
		host = window.document.createElement('div');
		window.document.body.append(host);
		app = createApp({ render: () => h(VChrome, {}, { left: () => h(VLeftIsland) }) });
		app.provide(V_WORLD, world as never);
		app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
		app.provide(V_LEFT_ISLAND, hub);
		app.mount(host);
		expect(roster.el.value).not.toBeNull();
		expect(roster.el.value!.classList.contains('lc-roster')).toBe(true);
		expect(cap().classList.contains('open')).toBe(false);
	});
});
