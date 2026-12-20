/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火の選び板・吹き出し・はじめての案内の見た目（モック ui/fire-picker.js と index.html 613〜651 行の写し）を、
// 親の代わりの reactive な props で確かめる。happy-dom は大きさを測らないので、class で大きさを返す。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, shallowRef } from 'vue';
import VFirePicker from './VFirePicker.vue';
import type { App } from 'vue';
import type { VFirePlace } from '../data/fire-flow.js';
import type { VCapsuleTimeline, VFloor } from '../world-types.js';

const state = reactive({ open: false, current: 'local' as VCapsuleTimeline, tipShown: false, hintShown: false, still: false });
const place = shallowRef<VFirePlace | null>(null);
const events: Array<[string, ...unknown[]]> = [];
let app: App | undefined;
let host: HTMLElement;
let picker: { contains(n: Node | null): boolean } | null = null;

function mount(floor: VFloor = 1) {
	host = window.document.createElement('div');
	host.id = 'v-chrome';
	window.document.body.append(host);
	app = createApp({
		render: () => h(VFirePicker, {
			ref: (r: unknown) => { picker = r as typeof picker; },
			open: state.open,
			floor,
			current: state.current,
			tipShown: state.tipShown,
			hintShown: state.hintShown,
			place,
			still: state.still,
			onChoose: (id: string) => events.push(['choose', id]),
			onCloseTip: () => events.push(['closeTip']),
			onHover: (on: boolean) => events.push(['hover', on]),
		}),
	});
	app.mount(host);
}

const box = () => host.querySelector<HTMLElement>(':scope > .fire-picker')!;
const tip = () => host.querySelector<HTMLElement>(':scope > .fire-tip')!;
const nudge = () => host.querySelector<HTMLElement>(':scope > .fire-nudge')!;
const ring = () => host.querySelector<HTMLElement>(':scope > .fire-ring')!;
const glow = () => box().querySelector<HTMLElement>('.fpk-glow')!;
const chips = () => [...box().querySelectorAll<HTMLButtonElement>('.fpk-chips > button.fpk-chip')];
const on = (el: HTMLElement) => el.classList.contains('on');
/** 素の class 名だけ（CSS モジュールの名前を除く） */
const plain = (el: Element) => [...el.classList].filter(n => !n.startsWith('_')).join('.');
const flush = async () => {
	await nextTick();
	await nextTick();
};

// 板 344×120・吹き出し 260×30・案内 300×52。札は 4 つ並び（左から 3・86・169・252、幅 81）
const SIZES: Record<string, [number, number]> = { 'fire-picker': [344, 120], 'fire-nudge': [260, 30], 'fire-tip': [300, 52] };
const sizeOf = (el: HTMLElement) => Object.entries(SIZES).find(([k]) => el.classList.contains(k))?.[1];

beforeEach(() => {
	vi.useFakeTimers();
	events.length = 0;
	Object.assign(state, { open: false, current: 'local', tipShown: false, hintShown: false, still: false });
	place.value = null;
	picker = null;
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
		if (this.classList.contains('fpk-chip')) return 81;
		return sizeOf(this)?.[0] ?? 0;
	});
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
		return sizeOf(this)?.[1] ?? 0;
	});
	vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
		if (!this.classList.contains('fpk-chip')) return 0;
		return 3 + [...this.parentElement!.querySelectorAll('.fpk-chip')].indexOf(this) * 83;
	});
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('モックと同じ DOM', () => {
	test('HATARIA は水面の案内になり、同じタイムラインを選べる', () => {
		state.open = true;
		mount(3);
		expect(box().getAttribute('aria-label')).toBe('水面から浮かぶ投稿のタイムライン');
		expect(box().querySelector('.fpk-head')!.textContent).toBe('水面から浮かぶ投稿');
		expect(tip().textContent).toContain('水面を押すと');
		expect(nudge().textContent).toContain('水面を押すたびに');
		chips()[0].click();
		expect(events).toContainEqual(['choose', 'home']);
	});

	test('#v-chrome の直下に、輪・選び板・吹き出し・案内の順で並ぶ（モックの layer.append(ring, box, nudge, tip)）', () => {
		mount();
		expect([...host.children].map(plain)).toEqual(['fire-ring', 'fire-picker.glass', 'fire-nudge.glass', 'fire-tip.glass']);
	});

	test('選び板：見出し（ti-flame と「焚き火から湧く投稿」）・灯りと 4 つの札・光の尾・読み上げ', () => {
		mount();
		const b = box();
		expect(b.tagName).toBe('DIV');
		expect(b.getAttribute('role')).toBe('group');
		expect(b.getAttribute('aria-label')).toBe('焚き火から湧く投稿のタイムライン');
		expect([...b.children].map(plain)).toEqual(['fpk-head', 'fpk-chips', 'fpk-tail', 'fpk-live']);
		const head = b.querySelector('.fpk-head')!;
		expect(head.querySelector('i')!.className).toBe('ti ti-flame');
		expect(head.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
		expect(head.querySelector('span')!.textContent).toBe('焚き火から湧く投稿');
		const row = b.querySelector('.fpk-chips')!;
		expect([...row.children].map(plain)).toEqual(['fpk-glow', 'fpk-chip', 'fpk-chip', 'fpk-chip', 'fpk-chip']);
		expect(chips().map(c => c.type)).toEqual(['button', 'button', 'button', 'button']);
		expect(chips().map(c => c.querySelector('i')!.className)).toEqual(['ti ti-home', 'ti ti-planet', 'ti ti-universe', 'ti ti-whirl']);
		expect(chips().map(c => c.querySelector('i')!.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true', 'true']);
		expect(chips().map(c => c.querySelector('span')!.textContent)).toEqual(['ホーム', 'ローカル', 'ソーシャル', 'グローバル']);
		expect(b.querySelector('.fpk-live')!.getAttribute('aria-live')).toBe('polite');
		expect(b.querySelector('.fpk-live')!.textContent).toBe('');
	});

	test('吹き出し：ti-hand-finger と「焚き火を押すたびに、次のタイムラインへ」（role=status）', () => {
		mount();
		const n = nudge();
		expect(n.getAttribute('role')).toBe('status');
		expect(n.querySelector('i')!.className).toBe('ti ti-hand-finger');
		expect(n.querySelector('span')!.textContent).toBe('焚き火を押すたびに、次のタイムラインへ');
	});

	test('案内：ti-hand-finger・言葉の区切りで 2 行の字・閉じるボタン（ti-x、glass-btn icon-btn small）・光の尾（role=status）', () => {
		mount();
		const t = tip();
		expect(t.getAttribute('role')).toBe('status');
		expect([...t.children].map(plain)).toEqual(['ti.ti-hand-finger', 'fire-tip-text', 'glass-btn.icon-btn.small', 'fpk-tail']);
		expect([...t.querySelectorAll('.fire-tip-text > span')].map(s => s.textContent)).toEqual(['焚き火を押すと、湧き上がる投稿の', 'タイムラインを切り替えられます']);
		const x = t.querySelector<HTMLButtonElement>('button')!;
		expect(x.type).toBe('button');
		expect(x.getAttribute('aria-label')).toBe('閉じる');
		expect(x.title).toBe('閉じる');
		expect(x.querySelector('i')!.className).toBe('ti ti-x');
		expect(x.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
	});

	test('輪：aria-hidden で、中に 2 つの span', () => {
		mount();
		expect(ring().getAttribute('aria-hidden')).toBe('true');
		expect([...ring().children].map(c => c.tagName)).toEqual(['SPAN', 'SPAN']);
	});
});

describe('出し入れ', () => {
	test('open で on が付き、今の札が aria-pressed="true"。灯りは滑らせずに今の札へ置き（instant）、次のコマで外す。切り替えたことを読み上げる', async () => {
		mount();
		expect(on(box())).toBe(false);
		state.open = true;
		await flush();
		expect(on(box())).toBe(true);
		expect(chips().map(c => c.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false']);
		expect(glow().classList.contains('instant')).toBe(true);
		expect(glow().style.translate).toBe('86px 0');
		expect(glow().style.width).toBe('81px');
		expect(box().querySelector('.fpk-live')!.textContent).toBe('ローカルに切り替えました');
		vi.advanceTimersByTime(50);
		expect(glow().classList.contains('instant')).toBe(false);
	});

	test('開いている間に今の値が変わると、灯りが滑って移り（instant なし）、読み上げる', async () => {
		mount();
		state.open = true;
		await flush();
		vi.advanceTimersByTime(50);
		state.current = 'global';
		await flush();
		expect(glow().classList.contains('instant')).toBe(false);
		expect(glow().style.translate).toBe('252px 0');
		expect(chips().map(c => c.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true']);
		expect(box().querySelector('.fpk-live')!.textContent).toBe('グローバルに切り替えました');
	});

	test('閉じている間に今の値が変わっても読み上げない（次に開いたときに、その札へ置く）', async () => {
		mount();
		state.current = 'home';
		await flush();
		expect(box().querySelector('.fpk-live')!.textContent).toBe('');
		state.open = true;
		await flush();
		expect(glow().style.translate).toBe('3px 0');
		expect(box().querySelector('.fpk-live')!.textContent).toBe('ホームに切り替えました');
	});

	test('閉じている間は、札と案内の × に Tab で入らない（見えない板に焦点が入らないように）', async () => {
		mount();
		expect(chips().map(c => c.tabIndex)).toEqual([-1, -1, -1, -1]);
		expect(tip().querySelector('button')!.tabIndex).toBe(-1);
		state.open = true;
		state.tipShown = true;
		await flush();
		expect(chips().map(c => c.getAttribute('tabindex'))).toEqual([null, null, null, null]);
		expect(tip().querySelector('button')!.getAttribute('tabindex')).toBeNull();
	});

	test('tipShown で案内と輪に on。吹き出しは板が開いていて hintShown の間だけ on', async () => {
		mount();
		state.tipShown = true;
		await flush();
		expect(on(tip())).toBe(true);
		expect(on(ring())).toBe(true);
		state.tipShown = false;
		state.hintShown = true;
		await flush();
		expect(on(tip())).toBe(false);
		expect(on(ring())).toBe(false);
		expect(on(nudge())).toBe(false);
		state.open = true;
		await flush();
		expect(on(nudge())).toBe(true);
		state.open = false;
		await flush();
		expect(on(nudge())).toBe(false);
	});

	test('still（動きを減らす設定）で still が付く', async () => {
		mount();
		expect(box().classList.contains('still')).toBe(false);
		state.still = true;
		await flush();
		for (const el of [box(), tip(), ring()]) expect(el.classList.contains('still')).toBe(true);
	});
});

describe('押す・乗せる', () => {
	test('札を押すと choose（そのタイムラインの id）、案内の × を押すと closeTip', async () => {
		mount();
		state.open = true;
		state.tipShown = true;
		await flush();
		chips()[2].click();
		tip().querySelector('button')!.click();
		expect(events).toEqual([['choose', 'social'], ['closeTip']]);
	});

	test('ポインタを乗せている間と、キーボードで中を選んでいる間は hover（変わったときだけ知らせる）', async () => {
		mount();
		state.open = true;
		await flush();
		box().dispatchEvent(new PointerEvent('pointerenter'));
		box().dispatchEvent(new PointerEvent('pointerenter'));
		expect(events).toEqual([['hover', true]]);
		chips()[0].focus();
		box().dispatchEvent(new PointerEvent('pointerleave'));
		expect(events).toEqual([['hover', true]]);
		chips()[1].focus();
		expect(events).toEqual([['hover', true]]);
		chips()[1].blur();
		expect(events).toEqual([['hover', true], ['hover', false]]);
	});

	test('閉じたら乗せている印を外し、中の焦点を外す', async () => {
		mount();
		state.open = true;
		await flush();
		box().dispatchEvent(new PointerEvent('pointerenter'));
		chips()[1].focus();
		expect(window.document.activeElement).toBe(chips()[1]);
		state.open = false;
		await flush();
		expect(events.at(-1)).toEqual(['hover', false]);
		expect(window.document.activeElement).not.toBe(chips()[1]);
	});

	test('contains は選び板と案内の中なら true（モックの fireUI.contains）', () => {
		mount();
		expect(picker!.contains(chips()[0])).toBe(true);
		expect(picker!.contains(tip().querySelector('button'))).toBe(true);
		expect(picker!.contains(nudge())).toBe(false);
		expect(picker!.contains(host)).toBe(false);
		expect(picker!.contains(null)).toBe(false);
	});
});

describe('置き場（モックの place）', () => {
	const W = () => window.innerWidth;

	test('開いている間、選び板を炎の先へ置く。横は端から 8px、上は板が入りきる所（高さ＋尾 16＋8）まで', async () => {
		mount();
		state.open = true;
		await flush();
		place.value = { tip: { x: 500.4, y: 400.6 }, rim: null };
		await flush();
		expect(box().style.translate).toBe('500px 401px');
		place.value = { tip: { x: 10, y: 20 }, rim: null };
		await flush();
		expect(box().style.translate).toBe(`${8 + 172}px ${120 + 16 + 8}px`);
		place.value = { tip: { x: W() + 50, y: 300 }, rim: null };
		await flush();
		expect(box().style.translate).toBe(`${W() - 8 - 172}px 300px`);
	});

	test('炎の先が画面の外（null）なら置き直さない。閉じている間は選び板を動かさない', async () => {
		mount();
		state.open = true;
		await flush();
		place.value = { tip: { x: 500, y: 400 }, rim: null };
		await flush();
		place.value = { tip: null, rim: { x: 1, y: 1, w: 1, h: 1 } };
		await flush();
		expect(box().style.translate).toBe('500px 400px');
		state.open = false;
		await flush();
		place.value = { tip: { x: 600, y: 400 }, rim: null };
		await flush();
		expect(box().style.translate).toBe('500px 400px');
	});

	test('吹き出しは板の上の縁から 8px 上（入りきらなければ入る所まで下げる）。横は板にそろえ、端から 8px', async () => {
		mount();
		state.open = true;
		state.hintShown = true;
		await flush();
		place.value = { tip: { x: 500, y: 400 }, rim: null };
		await flush();
		expect(nudge().style.translate).toBe(`500px ${400 - 16 - 120 - 8}px`);
		// 板は端から 8px（中心 180）に寄り、吹き出しは画面の上に入りきる所（8＋高さ 30）まで下がる
		place.value = { tip: { x: 20, y: 150 }, rim: null };
		await flush();
		expect(nudge().style.translate).toBe(`${8 + 172}px ${8 + 30}px`);
	});

	test('案内は炎の先へ、輪は火床の縁へ置き、火床の見た目の幅と奥行きに合わせて伸ばす（120×40 の楕円）', async () => {
		mount();
		state.tipShown = true;
		await flush();
		place.value = { tip: { x: 400, y: 300 }, rim: { x: 400.2, y: 500.7, w: 180, h: 12 } };
		await flush();
		expect(tip().style.translate).toBe('400px 300px');
		expect(ring().style.translate).toBe('400px 501px');
		// 奥行きは幅の 0.12 倍より薄くしない
		expect(ring().style.scale).toBe(`${(180 / 120).toFixed(2)} ${(Math.max(12, 180 * 0.12) / 40).toFixed(2)}`);
		expect(box().style.translate).toBe('');
	});

	test('案内を出していない間は、案内も輪も動かさない', async () => {
		mount();
		place.value = { tip: { x: 400, y: 300 }, rim: { x: 400, y: 500, w: 180, h: 30 } };
		await flush();
		expect(tip().style.translate).toBe('');
		expect(ring().style.translate).toBe('');
	});
});
