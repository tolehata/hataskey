/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import VElevatorLayer from './VElevatorLayer.vue';
import type { App } from 'vue';

const state = reactive({ slowNote: false, lintelY: 0, veil: 0 });
const skips: number[] = [];
const layer = ref<InstanceType<typeof VElevatorLayer> | null>(null);
let app: App | undefined;
let host: HTMLElement;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VElevatorLayer, { ref: layer, ...state, onSkip: () => skips.push(1) }) });
	app.mount(host);
}

const shield = () => host.querySelector<HTMLElement>('#elevator-shield')!;
const note = () => host.querySelector<HTMLElement>('#elevator-note')!;
const veil = () => host.querySelector<HTMLElement>('#floor-veil')!;
const live = () => host.querySelector<HTMLElement>('#floor-live')!;

beforeEach(() => {
	vi.useFakeTimers();
	state.slowNote = false;
	state.lintelY = 0;
	state.veil = 0;
	skips.length = 0;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
});

describe('扉の間の幕・札・読み上げ（モック index.html の #elevator-shield・#elevator-note・#floor-veil・#floor-live）', () => {
	test('DOM はモックと同じ（幕は読み上げず・スワイプを拾わない。読み上げの所は sr-live で aria-live）', () => {
		mount();
		expect(shield().tagName).toBe('DIV');
		expect(shield().getAttribute('aria-hidden')).toBe('true');
		expect(shield().hasAttribute('data-swipe-ignore')).toBe(true);
		expect(note().tagName).toBe('P');
		expect(note().getAttribute('aria-hidden')).toBe('true');
		expect(note().textContent).toBe('読み込んでいます…');
		expect(veil().tagName).toBe('DIV');
		expect(live().tagName).toBe('P');
		expect(live().classList.contains('sr-live')).toBe(true);
		expect(live().getAttribute('aria-live')).toBe('polite');
		expect(live().textContent).toBe('');
	});

	test('幕を押す（pointerdown）と、既定の動きと伝わりを止めて skip を知らせる', () => {
		mount();
		const parentSeen = vi.fn();
		host.addEventListener('pointerdown', parentSeen);
		const e = new Event('pointerdown', { bubbles: true, cancelable: true });
		shield().dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
		expect(parentSeen).not.toHaveBeenCalled();
		expect(skips).toHaveLength(1);
	});

	test('読み上げ：いったん空にして 40ms のあとに出し、40ms の内に続いた文は 1 つにつなげる', async () => {
		mount();
		layer.value!.say('最初の文');
		await nextTick();
		expect(live().textContent).toBe('');
		vi.advanceTimersByTime(39);
		await nextTick();
		expect(live().textContent).toBe('');
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(live().textContent).toBe('最初の文');

		// 同じ文でも読み直すよう、空にしてから出す
		layer.value!.say('最初の文');
		await nextTick();
		expect(live().textContent).toBe('');
		vi.advanceTimersByTime(40);
		await nextTick();
		expect(live().textContent).toBe('最初の文');

		layer.value!.say('A');
		vi.advanceTimersByTime(20);
		layer.value!.say('B');
		await nextTick();
		expect(live().textContent).toBe('');
		vi.advanceTimersByTime(20);
		await nextTick();
		expect(live().textContent).toBe('A B');
	});

	test('slowNote の間だけ札が出て、--lintel-y は lintelY を丸めた px。出た時に 1 度だけ読み上げる', async () => {
		mount();
		expect(note().classList.contains('on')).toBe(false);
		state.lintelY = 123.6;
		state.slowNote = true;
		await nextTick();
		expect(note().classList.contains('on')).toBe(true);
		expect(note().style.getPropertyValue('--lintel-y')).toBe('124px');
		vi.advanceTimersByTime(40);
		await nextTick();
		expect(live().textContent).toBe('読み込んでいます…');
		// 毎コマ lintelY が変わっても読み直さない
		state.lintelY = 130;
		await nextTick();
		vi.advanceTimersByTime(100);
		await nextTick();
		expect(live().textContent).toBe('読み込んでいます…');
		state.slowNote = false;
		await nextTick();
		expect(note().classList.contains('on')).toBe(false);
	});

	test('動きを減らす設定の幕：veil が 0.001 以下なら隠し、そうでなければ min(1, veil) × 0.85 の濃さ', async () => {
		mount();
		expect(veil().hidden).toBe(true);
		state.veil = 0.5;
		await nextTick();
		expect(veil().hidden).toBe(false);
		expect(veil().style.opacity).toBe('0.425');
		state.veil = 3;
		await nextTick();
		expect(veil().style.opacity).toBe('0.85');
		state.veil = 0.001;
		await nextTick();
		expect(veil().hidden).toBe(true);
	});

	test('外れたら待っている時計を止める', async () => {
		mount();
		layer.value!.say('x');
		app!.unmount();
		app = undefined;
		expect(vi.getTimerCount()).toBe(0);
	});

	test('CSS はモックと同じ値（幕は z 25 で in-elevator の間だけ・札は z 24・薄い幕は z 23・sr-live）', () => {
		const src = readFileSync(resolve(__dirname, 'VElevatorLayer.vue'), 'utf8');
		expect(src).toContain('.shield { position: fixed; inset: 0; z-index: 25; display: none; }');
		expect(src).toContain(':global(:root.in-elevator) .shield { display: block; }');
		expect(src).toContain('.note { position: fixed; left: 0; right: 0; top: var(--lintel-y, 28%); z-index: 24; margin: 18px 0 0; text-align: center; font-size: 13px; letter-spacing: .06em; color: rgba(232, 220, 200, .78); text-shadow: 0 1px 3px rgba(0,0,0,.7); opacity: 0; transition: opacity .6s ease; pointer-events: none; }');
		expect(src).toContain('.note.on { opacity: 1; }');
		expect(src).toContain('.veil { position: fixed; inset: 0; z-index: 23; background: #0b0806; opacity: 0; pointer-events: none; }');
		expect(src).toContain('.veil[hidden] { display: none; }');
		expect(src).toContain('.sr-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .note { transition: none; } }');
	});
});
