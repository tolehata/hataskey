/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 焚き火の選び板・吹き出し・はじめての案内の流れ（useFireFlow。モック main.js の firePicker・fireHint・fireTipGate のつなぎ）を、
// 偽の景色の知らせと、手で作った覚えの入れ物で確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEmitter } from '../world-events.js';
import { FIRE_HINT_MS, useFireFlow } from './fire-flow.js';
import type { VCapsuleTimeline, VEmitter, VFrame, VStorage, VWorldEvents } from '../world-types.js';

const frameOf = (dt: number, o: Partial<VFrame> = {}): VFrame => ({
	dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null, ...o,
});

let world: { events: VEmitter<VWorldEvents> };
let store: Map<string, string>;
let storage: VStorage;
const switched: VCapsuleTimeline[] = [];
const gates = { swipeDone: true, annBlocking: false, annDialogOpen: false };
const made: Array<{ dispose(): void }> = [];

function setup(current: VCapsuleTimeline = 'home') {
	const flow = useFireFlow({
		world,
		storage,
		current,
		switchTo: id => switched.push(id),
		swipeDone: () => gates.swipeDone,
		annBlocking: () => gates.annBlocking,
		annDialogOpen: () => gates.annDialogOpen,
	});
	made.push(flow);
	return flow;
}

const frames = (ms: number, o: Partial<VFrame> = {}, dt = 100) => {
	for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(Math.min(dt, ms - t), o));
};
const tapFire = () => world.events.emit('fireTap', {});
const hintSaved = () => JSON.parse(store.get('campfire-mock:fire-hint') ?? 'null');

beforeEach(() => {
	world = { events: createEmitter<VWorldEvents>() };
	store = new Map();
	storage = {
		getItem: k => store.get(k) ?? null,
		setItem: (k, v) => { store.set(k, v); },
		removeItem: k => { store.delete(k); },
	};
	switched.length = 0;
	Object.assign(gates, { swipeDone: true, annBlocking: false, annDialogOpen: false });
});
afterEach(() => {
	for (const f of made.splice(0)) f.dispose();
	vi.useRealTimers();
});

describe('焚き火を押す（fireTap）と選び板', () => {
	test('押すたびに ホーム → ローカル → ソーシャル → グローバル → ホーム の順で次へ進めて切り替え、選び板を出す', () => {
		const flow = setup('home');
		expect(flow.current.value).toBe('home');
		expect(flow.pickerOpen.value).toBe(false);
		tapFire();
		expect(flow.pickerOpen.value).toBe(true);
		expect(flow.current.value).toBe('local');
		tapFire();
		tapFire();
		tapFire();
		expect(switched).toEqual(['local', 'social', 'global', 'home']);
		expect(flow.current.value).toBe('home');
	});

	test('札（choose）で違うタイムラインを選ぶと切り替え、同じもの・知らないものは何もしない', () => {
		const flow = setup('local');
		flow.choose('global');
		expect(switched).toEqual(['global']);
		expect(flow.current.value).toBe('global');
		flow.choose('global');
		flow.choose('nope' as VCapsuleTimeline);
		expect(switched).toEqual(['global']);
		// メニューから替えても同じ口で、板の今の値がそろう（閉じていても）
		expect(flow.pickerOpen.value).toBe(false);
		tapFire();
		expect(flow.current.value).toBe('home');
	});

	test('触れずに 4.5 秒で閉じる。乗せている間（hover）は数えず、離すと数え直す', () => {
		const flow = setup();
		tapFire();
		frames(4400);
		expect(flow.pickerOpen.value).toBe(true);
		flow.setHover(true);
		frames(10000);
		expect(flow.pickerOpen.value).toBe(true);
		flow.setHover(false);
		frames(4400);
		expect(flow.pickerOpen.value).toBe(true);
		frames(200);
		expect(flow.pickerOpen.value).toBe(false);
	});

	test('押し直す・札を選ぶたびに 4.5 秒を数え直す', () => {
		const flow = setup();
		tapFire();
		frames(4000);
		tapFire();
		frames(4000);
		flow.choose('home');
		frames(4000);
		expect(flow.pickerOpen.value).toBe(true);
	});

	test('焚き火のページを離れた（onFire < 0.6）・お知らせのダイアログが開いた・ページを離れた・階に着いたら閉じる', () => {
		const flow = setup();
		tapFire();
		frames(100, { onFire: 0.59 });
		expect(flow.pickerOpen.value).toBe(false);

		tapFire();
		frames(100, { onFire: 0.6 });
		expect(flow.pickerOpen.value).toBe(true);
		gates.annDialogOpen = true;
		frames(100);
		expect(flow.pickerOpen.value).toBe(false);
		gates.annDialogOpen = false;

		tapFire();
		world.events.emit('pageLeave', { uid: 'fire' });
		expect(flow.pickerOpen.value).toBe(false);

		tapFire();
		world.events.emit('floorArrived', { floor: 2, quiet: false });
		expect(flow.pickerOpen.value).toBe(false);

		tapFire();
		flow.closePicker();
		expect(flow.pickerOpen.value).toBe(false);
	});

	test('閉じたら乗せている印も外す（次に出したときは、触れずにいれば閉じる）', () => {
		const flow = setup();
		tapFire();
		flow.setHover(true);
		flow.closePicker();
		tapFire();
		frames(4600);
		expect(flow.pickerOpen.value).toBe(false);
	});
});

describe('「焚き火を押すたびに…」の吹き出し', () => {
	test('板を出すたびに、はじめの 3 回まで出し、3.6 秒で消える。数はこの端末に覚える', () => {
		vi.useFakeTimers();
		const flow = setup();
		for (let i = 1; i <= 3; i++) {
			tapFire();
			expect(flow.hintShown.value).toBe(true);
			expect(hintSaved()).toEqual({ shown: i, learned: false });
			vi.advanceTimersByTime(FIRE_HINT_MS - 1);
			expect(flow.hintShown.value).toBe(true);
			vi.advanceTimersByTime(1);
			expect(flow.hintShown.value).toBe(false);
			flow.closePicker();
		}
		tapFire();
		expect(flow.hintShown.value).toBe(false);
		expect(hintSaved()).toEqual({ shown: 3, learned: false });
	});

	test('出ている間にもう一度押したら引っ込め、もう出さない（覚える）', () => {
		const flow = setup();
		tapFire();
		expect(flow.hintShown.value).toBe(true);
		tapFire();
		expect(flow.hintShown.value).toBe(false);
		expect(hintSaved()).toEqual({ shown: 1, learned: true });
		flow.closePicker();
		tapFire();
		expect(flow.hintShown.value).toBe(false);
	});

	test('覚えた数から続ける。板を閉じたら吹き出しも消える', () => {
		store.set('campfire-mock:fire-hint', JSON.stringify({ shown: 2, learned: false }));
		const flow = setup();
		tapFire();
		expect(flow.hintShown.value).toBe(true);
		flow.closePicker();
		expect(flow.hintShown.value).toBe(false);
		tapFire();
		expect(flow.hintShown.value).toBe(false);
	});
});

describe('はじめての案内（fireTipGate）', () => {
	const seen = () => store.get('campfire-mock:fire-tip');

	test('スワイプの案内が済み、焚き火に 5 秒止まったら一度だけ出し、9 秒で閉じて見た印を残す', () => {
		const flow = setup();
		frames(4900);
		expect(flow.tipShown.value).toBe(false);
		frames(100);
		expect(flow.tipShown.value).toBe(true);
		expect(seen()).toBeUndefined();
		// 出したコマから数える（モックと同じく、そのコマの分も足す）
		frames(8900);
		expect(flow.tipShown.value).toBe(true);
		frames(100);
		expect(flow.tipShown.value).toBe(false);
		expect(seen()).toBe('seen');
		frames(20000);
		expect(flow.tipShown.value).toBe(false);
	});

	test('出している間に焚き火から離れたら（onFire < 0.6）閉じる', () => {
		const flow = setup();
		frames(5000);
		expect(flow.tipShown.value).toBe(true);
		frames(100, { onFire: 0.5 });
		expect(flow.tipShown.value).toBe(false);
		expect(seen()).toBe('seen');
	});

	test('閉じるボタン（endTip）でも、焚き火を押しても終える', () => {
		const flow = setup();
		frames(5000);
		flow.endTip();
		expect(flow.tipShown.value).toBe(false);
		expect(seen()).toBe('seen');

		store.clear();
		const second = setup();
		frames(5000);
		expect(second.tipShown.value).toBe(true);
		tapFire();
		expect(second.tipShown.value).toBe(false);
		expect(seen()).toBe('seen');
	});

	test('選び板を出したら（出す前に焚き火を押したら）、開いている間も閉じたあとも、もう出さない（印を残す）', () => {
		const flow = setup();
		frames(4000);
		tapFire();
		expect(seen()).toBe('seen');
		flow.setHover(true);
		frames(10000);
		expect(flow.pickerOpen.value).toBe(true);
		expect(flow.tipShown.value).toBe(false);
		flow.closePicker();
		frames(20000);
		expect(flow.tipShown.value).toBe(false);
	});

	test('見た印があれば出さない', () => {
		store.set('campfire-mock:fire-tip', 'seen');
		const flow = setup();
		frames(20000);
		expect(flow.tipShown.value).toBe(false);
	});

	test('2F・スワイプの案内が済む前・景色が暗い・お知らせを待つ間と開いている間・正面にいない間は数えず、数え直す', () => {
		const flow = setup();
		const blocked: Array<() => void> = [
			() => frames(100, { floor: 2 }),
			() => frames(100, { dim: 0.02 }),
			() => frames(100, { onFire: 0.9 }),
			() => { gates.swipeDone = false; frames(100); gates.swipeDone = true; },
			() => { gates.annBlocking = true; frames(100); gates.annBlocking = false; },
		];
		for (const block of blocked) {
			frames(4900);
			block();
			expect(flow.tipShown.value).toBe(false);
		}
		frames(4900);
		expect(flow.tipShown.value).toBe(false);
		frames(100);
		expect(flow.tipShown.value).toBe(true);
	});
});

describe('置き場（place）', () => {
	const fire = { tip: { x: 300, y: 200 }, rim: { x: 300, y: 400, w: 120, h: 30 } };

	test('選び板か案内が出ている間だけ、景色のコマの fire を写して渡す（景色が使い回す物をそのまま持たない）', () => {
		const flow = setup();
		frames(100, { fire });
		expect(flow.place.value).toBeNull();
		tapFire();
		frames(100, { fire });
		expect(flow.place.value).toEqual(fire);
		expect(flow.place.value).not.toBe(fire);
		expect(flow.place.value!.tip).not.toBe(fire.tip);
		expect(flow.place.value!.rim).not.toBe(fire.rim);
	});

	test('炎の先・火床の縁が画面の外（null）なら null のまま渡し、fire が null のコマ（1F でない）は置き直さない', () => {
		const flow = setup();
		tapFire();
		frames(100, { fire: { tip: null, rim: fire.rim } });
		expect(flow.place.value).toEqual({ tip: null, rim: fire.rim });
		const last = flow.place.value;
		frames(100, { fire: null });
		expect(flow.place.value).toBe(last);
	});

	test('閉じたあとのコマでは置き直さない', () => {
		const flow = setup();
		tapFire();
		frames(100, { fire });
		const last = flow.place.value;
		flow.closePicker();
		frames(100, { fire: { tip: { x: 1, y: 2 }, rim: null } });
		expect(flow.place.value).toBe(last);
	});

	test('案内が出ている間も渡す', () => {
		const flow = setup();
		frames(5000, { fire });
		expect(flow.tipShown.value).toBe(true);
		expect(flow.place.value).toEqual(fire);
	});
});

test('dispose のあとは、景色の知らせを聞かず、吹き出しの時計も止める', () => {
	vi.useFakeTimers();
	const flow = setup();
	tapFire();
	expect(flow.hintShown.value).toBe(true);
	flow.dispose();
	tapFire();
	world.events.emit('pageLeave', { uid: 'fire' });
	frames(20000);
	vi.advanceTimersByTime(FIRE_HINT_MS);
	expect(flow.current.value).toBe('local');
	expect(flow.pickerOpen.value).toBe(true);
	expect(flow.hintShown.value).toBe(true);
});
