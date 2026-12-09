/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページを並べる画面のつなぎ（モック main.js 1234〜1262 行の openRingEditorUI と、779〜783 行の hideForRide）。
// 決めた並びに臨時のページを戻し（閉じている途中のものと、輪に出した種類と同じものは戻さない）、今のページが消えたら焚き火へ回る。
// 開いている間は Esc の積み重ね（esc.ts）に入り、どの道で閉じても抜ける。扉が閉まり始めたら・階が変わったら、決めずに閉じる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEmitter } from '../world-events.js';
import { escStack } from '../esc.js';
import { RING_EDIT_ESC_ID, createClosingTemps, ringAfterEdit, useRingEdit } from './ring-edit.js';
import type { VFloor, VRingEntry, VWorldEvents } from '../world-types.js';

const fire: VRingEntry = { uid: 'fire', kind: 'fire' };
const cal: VRingEntry = { uid: 'cal', kind: 'cal' };
const todo: VRingEntry = { uid: 'todo', kind: 'todo' };
const mood: VRingEntry = { uid: 'mood', kind: 'mood' };
const temp = (uid: string, kind: string, from: string, app: string | null = null): VRingEntry => ({ uid, kind, temp: true, app, name: app, from });

describe('ringAfterEdit（モックの onApply）', () => {
	const none = () => false;

	test('開いた階と今の階が違えば、捨てる（null）', () => {
		expect(ringAfterEdit({ next: [fire, todo], ring: [fire, cal], floor: 2, openedFloor: 1, current: 'cal', closing: none })).toBeNull();
	});

	test('臨時のページを、開いた元のページのすぐ右へ戻す。今のページが残っていれば、そのまま', () => {
		const t1 = temp('tmp-1', 'app', 'cal', '/my/drive');
		const t2 = temp('tmp-2', 'hatady', 'fire');
		const r = ringAfterEdit({ next: [fire, todo, cal], ring: [fire, t2, cal, t1, todo], floor: 1, openedFloor: 1, current: 'tmp-1', closing: none });
		expect(r).toEqual({ ring: [fire, t2, todo, cal, t1], keep: 'tmp-1', turned: false });
	});

	test('閉じている途中の臨時のページと、輪に出した種類と同じ臨時のページは戻さない（写しのないアプリは種類で比べない）', () => {
		const closingOne = temp('tmp-1', 'app', 'cal', '/my/drive');
		const sameKind = temp('tmp-2', 'hatady', 'fire');
		const app = temp('tmp-3', 'app', 'fire', '/settings');
		const r = ringAfterEdit({
			next: [fire, cal, { uid: 'hatady', kind: 'hatady' }],
			ring: [fire, sameKind, app, cal, closingOne],
			floor: 1,
			openedFloor: 1,
			current: 'cal',
			closing: uid => uid === 'tmp-1',
		})!;
		expect(r.ring.map(entry => entry.uid)).toEqual(['fire', 'tmp-3', 'cal', 'hatady']);
		expect(r.keep).toBe('cal');
		expect(r.turned).toBe(false);
	});

	test('今のページを隠したら、焚き火（2F は書斎）へ回る', () => {
		expect(ringAfterEdit({ next: [fire, todo], ring: [fire, cal, todo], floor: 1, openedFloor: 1, current: 'cal', closing: none }))
			.toEqual({ ring: [fire, todo], keep: 'fire', turned: true });
		const study: VRingEntry = { uid: 'study', kind: 'study' };
		expect(ringAfterEdit({ next: [study, todo], ring: [study, cal, todo], floor: 2, openedFloor: 2, current: 'cal', closing: none }))
			.toEqual({ ring: [study, todo], keep: 'study', turned: true });
	});

	test('今のページが戻さない臨時のページなら、焚き火へ回る', () => {
		const t = temp('tmp-1', 'mood', 'cal');
		expect(ringAfterEdit({ next: [fire, cal, mood], ring: [fire, cal, t], floor: 1, openedFloor: 1, current: 'tmp-1', closing: none }))
			.toEqual({ ring: [fire, cal, mood], keep: 'fire', turned: true });
	});

	test('渡した輪も中の項目も変えない', () => {
		const next = [fire, todo];
		const ring = [fire, cal, temp('tmp-1', 'app', 'cal', '/a')];
		const before = JSON.stringify([next, ring]);
		ringAfterEdit({ next, ring, floor: 1, openedFloor: 1, current: 'cal', closing: none });
		expect(JSON.stringify([next, ring])).toBe(before);
	});
});

function fakeWorld() {
	const events = createEmitter<VWorldEvents>();
	const hosts = new Map<string, HTMLElement>();
	return {
		events,
		hosts,
		closeTemp: vi.fn(),
		goToPage: vi.fn(() => true),
		pageHost: vi.fn((uid: string) => hosts.get(uid) ?? null),
	};
}

/** 景色の板（scene/glass-pages.js の .gpage > .gp-inner > 中身の入れ物、臨時のページは右上に .gp-close） */
function panel(world: ReturnType<typeof fakeWorld>, uid: string, closable: boolean) {
	const box = window.document.createElement('div');
	box.className = 'gpage glass3d';
	const inner = window.document.createElement('div');
	inner.className = 'gp-inner';
	const content = window.document.createElement('div');
	content.className = 'v-page-host';
	inner.append(content);
	box.append(inner);
	const x = window.document.createElement('button');
	x.className = 'glass-btn icon-btn gp-close';
	const icon = window.document.createElement('i');
	icon.className = 'ti ti-x';
	x.append(icon);
	if (closable) box.append(x);
	world.hosts.set(uid, content);
	window.document.body.append(box);
	return { box, x, icon };
}

describe('createClosingTemps（閉じている途中の臨時のページ）', () => {
	const RING = [fire, cal, temp('tmp-1', 'app', 'cal', '/my/drive'), temp('tmp-2', 'mood', 'fire')];
	let world: ReturnType<typeof fakeWorld>;

	beforeEach(() => {
		world = fakeWorld();
	});
	afterEach(() => {
		window.document.body.replaceChildren();
	});

	test('closeTemp：景色の closeTemp に渡し、輪から抜けるまで閉じている途中として覚える（輪の臨時のページだけ）', () => {
		const c = createClosingTemps({ world });
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		c.closeTemp('tmp-1');
		c.closeTemp('cal');
		expect(world.closeTemp.mock.calls).toEqual([['tmp-1'], ['cal']]);
		expect(c.has('tmp-1')).toBe(true);
		expect(c.has('cal')).toBe(false);
		// まだ輪にある（消える動きの途中）
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 1 });
		expect(c.has('tmp-1')).toBe(true);
		// 消えきって輪から抜けた
		world.events.emit('ringChanged', { floor: 1, ring: [fire, cal, RING[3]], index: 1 });
		expect(c.has('tmp-1')).toBe(false);
		c.dispose();
	});

	test('板の右上の ×（景色の中で閉じる）を押したら、その板の臨時のページを覚える。ほかの所を押しても覚えない', () => {
		const c = createClosingTemps({ world });
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 3 });
		const calPanel = panel(world, 'cal', false);
		const t1 = panel(world, 'tmp-1', true);
		const t2 = panel(world, 'tmp-2', true);
		// virtual.vue は景色の層（#v-css3d）の捕まえる側で聞く
		window.document.body.addEventListener('click', c.panelClick, true);
		const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		click(calPanel.box);
		click(t1.box.querySelector('.v-page-host')!);
		expect([c.has('tmp-1'), c.has('tmp-2')]).toEqual([false, false]);
		click(t2.icon);
		expect([c.has('tmp-1'), c.has('tmp-2')]).toEqual([false, true]);
		// 景色の closeTemp は呼ばない（× は景色が自分で閉じる）
		expect(world.closeTemp).not.toHaveBeenCalled();
		c.dispose();
	});

	test('dispose のあとは輪を聞かない', () => {
		const c = createClosingTemps({ world });
		world.events.emit('ringChanged', { floor: 1, ring: RING, index: 2 });
		c.closeTemp('tmp-1');
		c.dispose();
		world.events.emit('ringChanged', { floor: 1, ring: [fire], index: 0 });
		expect(c.has('tmp-1')).toBe(true);
	});
});

describe('useRingEdit（開け閉め・決める・扉と階）', () => {
	const RING = [fire, cal, temp('tmp-1', 'app', 'cal', '/my/drive'), todo];
	let world: ReturnType<typeof fakeWorld>;
	let state: { ring: VRingEntry[]; floor: VFloor; current: string | null };
	let closing: Set<string>;
	let write: ReturnType<typeof vi.fn<(floor: VFloor, ring: VRingEntry[]) => void>>;
	let closeMenu: ReturnType<typeof vi.fn<() => void>>;
	let opener: HTMLButtonElement;
	let flow: ReturnType<typeof useRingEdit>;

	beforeEach(() => {
		world = fakeWorld();
		state = { ring: RING, floor: 1, current: 'cal' };
		closing = new Set();
		write = vi.fn();
		closeMenu = vi.fn();
		opener = window.document.createElement('button');
		window.document.body.append(opener);
		flow = useRingEdit({
			world,
			ring: () => state.ring,
			floor: () => state.floor,
			current: () => state.current,
			closing: { has: uid => closing.has(uid) },
			write,
			closeMenu,
		});
	});
	afterEach(() => {
		flow.dispose();
		window.document.body.replaceChildren();
	});

	test('開くと、臨時のページを除いた輪と階で画面を出し、メニューを閉じ、Esc の積み重ねに入る。開いている間に頼まれても開き直さない', () => {
		const before = escStack.size;
		flow.open(opener);
		expect(flow.session.value).toEqual({ ring: [fire, cal, todo], floor: 1, serial: 1 });
		expect(closeMenu).toHaveBeenCalledTimes(1);
		expect(escStack.size).toBe(before + 1);
		const first = flow.session.value;
		flow.open(null);
		expect(flow.session.value).toBe(first);
		expect(closeMenu).toHaveBeenCalledTimes(1);
		expect(escStack.size).toBe(before + 1);
	});

	test('閉じると Esc の積み重ねから抜け、開いた元へフォーカスを返す（画面は送らない）', () => {
		const before = escStack.size;
		const focus = vi.spyOn(opener, 'focus');
		flow.open(opener);
		flow.close();
		expect(flow.session.value).toBeNull();
		expect(escStack.size).toBe(before);
		expect(focus).toHaveBeenCalledWith({ preventScroll: true });
		expect(window.document.activeElement).toBe(opener);
		// 閉じたあとの close は何もしない
		flow.close();
		expect(focus).toHaveBeenCalledTimes(1);
	});

	test('Esc（積み重ねのいちばん上）で、決めずに閉じる', () => {
		flow.open(opener);
		expect(escStack.handle()).toBe(true);
		expect(flow.session.value).toBeNull();
		expect(write).not.toHaveBeenCalled();
		expect(window.document.activeElement).toBe(opener);
	});

	test('決める：臨時のページを戻した輪を書く。今のページを隠したら焚き火へ回る（閉じるのは画面の close）', () => {
		flow.open(opener);
		flow.apply([fire, todo]);
		// 開いた元（cal）がなくなった臨時のページは最後へ
		expect(write).toHaveBeenCalledExactlyOnceWith(1, [fire, todo, RING[2]]);
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(flow.session.value).not.toBeNull();
		write.mockClear();
		world.goToPage.mockClear();
		state.current = 'tmp-1';
		flow.apply([fire, todo, cal]);
		expect(write).toHaveBeenCalledExactlyOnceWith(1, [fire, todo, cal, RING[2]]);
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('閉じている途中の臨時のページは戻さない', () => {
		closing.add('tmp-1');
		flow.open(opener);
		flow.apply([fire, cal, todo]);
		expect(write).toHaveBeenCalledExactlyOnceWith(1, [fire, cal, todo]);
	});

	test('開いてから階が変わっていたら、決めても書かない。閉じているときの apply も書かない', () => {
		flow.apply([fire]);
		flow.open(opener);
		state.floor = 2;
		flow.apply([fire]);
		expect(write).not.toHaveBeenCalled();
	});

	test('2F で開いたら、2F の輪として書く', () => {
		const study: VRingEntry = { uid: 'study', kind: 'study' };
		state = { ring: [study, cal, todo], floor: 2, current: 'study' };
		flow.open(opener);
		expect(flow.session.value?.floor).toBe(2);
		flow.apply([study, todo, cal]);
		expect(write).toHaveBeenCalledExactlyOnceWith(2, [study, todo, cal]);
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('扉が閉まり始めたら（rideStarted）、決めずに閉じる。階が変わったとき（floorArrived）も', () => {
		const before = escStack.size;
		flow.open(opener);
		world.events.emit('rideStarted', { to: 2, boot: false });
		expect(flow.session.value).toBeNull();
		expect(escStack.size).toBe(before);
		flow.open(opener);
		expect(flow.session.value?.serial).toBe(2);
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		expect(flow.session.value).toBeNull();
		expect(write).not.toHaveBeenCalled();
		expect(escStack.size).toBe(before);
	});

	test('dispose で、開いていれば積み重ねから抜け、景色の知らせを聞かない', () => {
		const before = escStack.size;
		flow.open(opener);
		flow.dispose();
		expect(escStack.size).toBe(before);
		expect(flow.session.value).toBeNull();
		flow.open(opener);
		const s = flow.session.value;
		world.events.emit('rideStarted', { to: 2, boot: false });
		expect(flow.session.value).toBe(s);
		flow.close();
	});

	test('積み重ねの名前', () => {
		flow.open(opener);
		const spy = vi.spyOn(escStack, 'close');
		flow.close();
		expect(spy).toHaveBeenCalledWith(RING_EDIT_ESC_ID);
		spy.mockRestore();
	});
});
