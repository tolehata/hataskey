/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createSwipeTipGate, loadSwipeTipSeen, saveSwipeTipSeen } from '../logic/swipe-tip.js';
import VSwipeTip from './VSwipeTip.vue';
import type { App } from 'vue';
import type { VStorage } from '../world-types.js';

const part = <T extends Element = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[class*="_${name}_"]`);

const state = reactive({ open: false, still: false });
const events: string[] = [];
let app: App | undefined;
let host: HTMLElement;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VSwipeTip, { open: state.open, still: state.still, onClose: () => events.push('close') }) });
	app.mount(host);
}

const tip = () => host.querySelector<HTMLElement>('section')!;

beforeEach(() => {
	vi.useFakeTimers();
	events.length = 0;
	state.open = false;
	state.still = false;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
});

describe('VSwipeTip', () => {
	test('モックと同じ DOM（dialog・帯の 4 枚・手・矢印・題の 2 つの span）', () => {
		mount();
		const el = tip();
		expect(el.hidden).toBe(true);
		expect(el.getAttribute('role')).toBe('dialog');
		expect(el.getAttribute('aria-modal')).toBe('false');
		expect(el.getAttribute('aria-labelledby')).toBe('swipe-tip-title');
		expect(el.classList.contains('swipe-tip')).toBe(true);
		expect(el.classList.contains('glass')).toBe(true);
		const stage = part(el, 'swipe-tip-stage')!;
		expect(stage.getAttribute('aria-hidden')).toBe('true');
		const cards = [...stage.querySelectorAll('[class*="_st-card_"]')];
		expect(cards.map(c => c.querySelector('i')!.className)).toEqual(['ti ti-messages', 'ti ti-campfire', 'ti ti-star', 'ti ti-home']);
		expect(cards.map(c => c.className.includes('fire'))).toEqual([false, true, false, false]);
		expect(stage.querySelector('.ti-hand-finger')).not.toBeNull();
		expect(stage.querySelector('.ti-chevron-left')).not.toBeNull();
		expect(stage.querySelector('.ti-chevron-right')).not.toBeNull();
		const title = part(el, 'swipe-tip-title')!;
		expect(title.tagName).toBe('P');
		expect(title.id).toBe('swipe-tip-title');
		expect([...title.querySelectorAll('span')].map(s => s.textContent)).toEqual(['左右にスワイプして、', 'ページを行き来できます']);
		expect(title.textContent).toBe('左右にスワイプして、ページを行き来できます');
	});

	test('閉じるボタンは ti-x の絵・aria-label と title が「閉じる」・押すと close', () => {
		mount();
		const close = part<HTMLButtonElement>(tip(), 'swipe-tip-close')!;
		expect(close.type).toBe('button');
		expect(close.getAttribute('aria-label')).toBe('閉じる');
		expect(close.title).toBe('閉じる');
		expect(close.querySelector('i')!.className).toBe('ti ti-x');
		expect(close.classList.contains('glass-btn')).toBe(true);
		expect(close.classList.contains('icon-btn')).toBe(true);
		close.click();
		expect(events).toEqual(['close']);
	});

	test('open で hidden が外れ、2 コマ待って on。閉じると on が外れ 400ms 後に hidden', async () => {
		const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { return window.setTimeout(() => cb(0), 16) as unknown as number; });
		mount();
		state.open = true;
		await nextTick();
		expect(tip().hidden).toBe(false);
		expect(tip().classList.contains('on')).toBe(false);
		vi.advanceTimersByTime(40);
		await nextTick();
		expect(tip().classList.contains('on')).toBe(true);
		state.open = false;
		await nextTick();
		expect(tip().classList.contains('on')).toBe(false);
		expect(tip().hidden).toBe(false);
		vi.advanceTimersByTime(399);
		await nextTick();
		expect(tip().hidden).toBe(false);
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(tip().hidden).toBe(true);
		raf.mockRestore();
	});

	test('動きを減らす設定（still）のときは still の class が付く', async () => {
		mount();
		expect(tip().classList.contains('still')).toBe(false);
		state.still = true;
		await nextTick();
		expect(tip().classList.contains('still')).toBe(true);
	});
});

describe('なぞりの案内は、一度閉じたら二度と出ない', () => {
	const memory = (): VStorage & { data: Map<string, string> } => {
		const data = new Map<string, string>();
		return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } };
	};

	test('閉じて seen を残すと、新しく作った門は done から始まり出さない', () => {
		const storage = memory();
		const gate = createSwipeTipGate({ seen: loadSwipeTipSeen(storage) });
		expect(gate.update(5000, { onFire: 1, blocked: false })).toBe(true);
		expect(gate.done()).toBe('showing');
		saveSwipeTipSeen(storage);
		const next = createSwipeTipGate({ seen: loadSwipeTipSeen(storage) });
		expect(next.state).toBe('done');
		expect(next.update(60000, { onFire: 1, blocked: false })).toBe(false);
	});
});
