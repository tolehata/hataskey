/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(マスコットのパワーアップ): 吹き出しの共通部品。既定の見た目は今の CSS の吹き出しのまま。

import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MkMascotBubble from './MkMascotBubble.vue';
import type { MascotBubbleShape, MascotBubbleTail } from '@/utility/mascot-bubble.js';
import type { MascotBubbleStyle } from '@/utility/mascot-options.js';
import { DEFAULT_BUBBLE_STYLE } from '@/utility/mascot-options.js';

type Props = { text: string; shape: MascotBubbleShape; tail: MascotBubbleTail; bubbleStyle: MascotBubbleStyle; animate: boolean; placeholder?: boolean };
const mounted: { unmount(): void; el: HTMLElement }[] = [];

function mount(initial: Partial<Props> = {}) {
	const props = reactive<Props>({ text: 'こんにちは', shape: 'round', tail: 'left', bubbleStyle: { ...DEFAULT_BUBBLE_STYLE }, animate: true, ...initial });
	const el = window.document.createElement('div');
	window.document.body.append(el);
	const app = createApp({ render: () => h(MkMascotBubble, { ...props, style: { left: '50%', top: '10%', color: '#123456' } }) });
	app.mount(el);
	mounted.push({ unmount: () => app.unmount(), el });
	return { el, props };
}

async function settle() {
	for (let i = 0; i < 5; i++) await nextTick();
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
	for (const m of mounted.splice(0)) { m.unmount(); m.el.remove(); }
	vi.useRealTimers();
});

test('the default bubble keeps the CSS drawing used today', async () => {
	const { el } = mount();
	await settle();
	const box = el.querySelector('[data-mascot-bubble-box]')!;
	expect(box.getAttribute('data-legacy')).toBe('true');
	expect(el.querySelector('svg')).toBeNull();
	expect(box.textContent).toBe('こんにちは');
	// 呼び出し側が渡す位置・文字色と口の向きは外側に付く(今と同じ)
	const root = el.firstElementChild as HTMLElement;
	expect(root.getAttribute('data-tail')).toBe('left');
	expect(el.querySelectorAll('[data-tail]')).toHaveLength(1);
	expect(root.style.left).toBe('50%');
	expect(['#123456', 'rgb(18, 52, 86)']).toContain(root.style.color);
});

test('other shapes and a thicker border are drawn with SVG', async () => {
	for (const initial of [{ shape: 'cloud' as const }, { bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, borderWidth: 3 } }]) {
		const { el } = mount(initial);
		await settle();
		const box = el.querySelector('[data-mascot-bubble-box]')!;
		expect(box.getAttribute('data-legacy')).toBe('false');
		expect(el.querySelectorAll('svg path').length).toBeGreaterThan(0);
	}
});

test('colors of the default bubble can be changed without leaving the CSS drawing', async () => {
	const { el } = mount({ bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, bgColor: '#fff7e6', borderColor: '#e98d7a', shadow: false } });
	await settle();
	const box = el.querySelector<HTMLElement>('[data-mascot-bubble-box]')!;
	expect(box.getAttribute('data-legacy')).toBe('true');
	expect(box.style.getPropertyValue('--mb-bg')).toBe('#fff7e6');
	expect(box.style.getPropertyValue('--mb-border')).toBe('#e98d7a');
	expect(box.getAttribute('data-shadow')).toBe('false');
});

test('no motion is added by default, so the phrase changes as it does today', async () => {
	const { el, props } = mount();
	await settle();
	props.text = 'つぎ';
	await settle();
	const box = el.querySelector('[data-mascot-bubble-box]')!;
	expect(box.textContent).toBe('つぎ');
	expect(box.getAttribute('data-motion')).toBeNull();
});

test('with motions, the old phrase leaves first and the new one enters', async () => {
	const { el, props } = mount({ bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, enter: 'pop', exit: 'shrink' } });
	await settle();
	props.text = 'つぎ';
	await settle();
	const box = () => el.querySelector('[data-mascot-bubble-box]')!;
	expect(box().getAttribute('data-motion')).toBe('out-shrink');
	expect(box().textContent).toBe('こんにちは');
	vi.advanceTimersByTime(230);
	await settle();
	expect(box().getAttribute('data-motion')).toBe('in-pop');
	expect(box().textContent).toBe('つぎ');
});

test('motions are skipped when animation is off', async () => {
	const { el, props } = mount({ animate: false, bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, enter: 'pop', exit: 'shrink' } });
	await settle();
	props.text = 'つぎ';
	await settle();
	const box = el.querySelector('[data-mascot-bubble-box]')!;
	expect(box.textContent).toBe('つぎ');
	expect(box.getAttribute('data-motion')).toBeNull();
});

test('typing keeps the whole phrase in place so the bubble does not resize', async () => {
	const { el, props } = mount({ bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, enter: 'type' } });
	await settle();
	props.text = 'おかえり';
	await settle();
	await vi.advanceTimersByTimeAsync(120);
	await settle();
	const box = el.querySelector('[data-mascot-bubble-box]')!;
	expect(box.textContent).toBe('おかえり');
	const hidden = box.querySelector('[data-typing-rest]')!;
	expect(hidden.textContent!.length).toBeGreaterThan(0);
	expect(hidden.textContent!.length).toBeLessThan(4);
	await vi.advanceTimersByTimeAsync(1000);
	await settle();
	expect(box.querySelector('[data-typing-rest]')?.textContent ?? '').toBe('');
});

test('an empty phrase hides the bubble after it leaves', async () => {
	const { el, props } = mount({ bubbleStyle: { ...DEFAULT_BUBBLE_STYLE, exit: 'fade' } });
	await settle();
	props.text = '';
	await settle();
	expect(el.querySelector('[data-mascot-bubble-box]')).not.toBeNull();
	vi.advanceTimersByTime(230);
	await settle();
	expect(el.querySelector('[data-mascot-bubble-box]')).toBeNull();
});
