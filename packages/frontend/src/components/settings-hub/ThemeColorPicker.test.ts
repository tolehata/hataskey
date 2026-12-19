/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));

const ThemeColorPicker = (await import('./ThemeColorPicker.vue')).default;
const { EDITOR_SWATCHES, editorSwatches } = await import('@/theme/theme-edit.js');

let cleanup: (() => void) | null = null;
afterEach(() => {
	cleanup?.();
	cleanup = null;
	delete (window as { EyeDropper?: unknown }).EyeDropper;
});

function open(value = '#808080', extra: Partial<{ auto: boolean; swatches: string[] }> = {}) {
	const state = reactive({ label: '背景', value, swatches: ['#ffffff', '#000000'], auto: false, ...extra });
	const inputs: string[] = [];
	let commits = 0;
	let autos = 0;
	const root = window.document.createElement('div');
	window.document.body.appendChild(root);
	const app = createApp({ render: () => h(ThemeColorPicker, { ...state, onInput: (c: string) => { inputs.push(c); state.value = c; }, onCommit: () => { commits++; }, onAuto: () => { autos++; } }) });
	app.mount(root);
	cleanup = () => {
		app.unmount();
		root.remove();
	};
	return {
		state, inputs, root,
		commits: () => commits,
		autos: () => autos,
		code: () => root.querySelector<HTMLInputElement>('input[type="text"]')!,
		pad: () => root.querySelector<HTMLElement>('[role="slider"]')!,
	};
}

const type = async (input: HTMLInputElement, text: string) => {
	input.value = text;
	input.dispatchEvent(new window.Event('input', { bubbles: true }));
	await nextTick();
};

describe('ThemeColorPicker', () => {
	test('typing a code', async () => {
		const p = open('#808080');
		await type(p.code(), '#7a2bb0');
		expect(p.inputs.at(-1)).toBe('#7a2bb0');
		const before = p.inputs.length;
		await type(p.code(), '#zzz');
		expect(p.inputs.length).toBe(before);
		p.code().dispatchEvent(new window.Event('blur'));
		await nextTick();
		expect(p.code().value).toBe('#7a2bb0');
		await type(p.code(), '#abc');
		expect(p.inputs.at(-1)).toBe('#aabbcc');
	});

	test('arrow keys move the pad', async () => {
		const p = open('#808080');
		expect(p.pad().getAttribute('aria-valuenow')).toBe('50');
		p.pad().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
		await nextTick();
		expect(p.pad().getAttribute('aria-valuenow')).toBe('52');
		p.pad().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }));
		await nextTick();
		expect(p.pad().getAttribute('aria-valuenow')).toBe('62');
		expect(p.commits()).toBe(2);
	});

	test('dragging emits input many times and commit once', async () => {
		const p = open('#808080');
		const pad = p.pad();
		pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
		pad.setPointerCapture = () => {};
		pad.dispatchEvent(new window.PointerEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true, pointerId: 1 }));
		pad.dispatchEvent(new window.PointerEvent('pointermove', { clientX: 30, clientY: 30, bubbles: true, pointerId: 1 }));
		pad.dispatchEvent(new window.PointerEvent('pointermove', { clientX: 60, clientY: 20, bubbles: true, pointerId: 1 }));
		pad.dispatchEvent(new window.PointerEvent('pointerup', { clientX: 60, clientY: 20, bubbles: true, pointerId: 1 }));
		await nextTick();
		expect(p.inputs.length).toBeGreaterThanOrEqual(3);
		expect(p.commits()).toBe(1);
	});

	test('eyedropper only when available', async () => {
		const without = open();
		expect(without.root.querySelector('.ti-color-picker')).toBeNull();
		cleanup?.();
		(window as { EyeDropper?: unknown }).EyeDropper = class { async open() { return { sRGBHex: '#123456' }; } };
		const withIt = open();
		const button = withIt.root.querySelector('.ti-color-picker')!.closest('button')!;
		button.click();
		await new Promise(r => window.setTimeout(r, 0));
		expect(withIt.inputs.at(-1)).toBe('#123456');
		expect(withIt.commits()).toBe(1);
	});

	test('back to auto only when auto', async () => {
		expect(open('#808080', { auto: false }).root.querySelector('.ti-wand')).toBeNull();
		cleanup?.();
		const p = open('#808080', { auto: true });
		p.root.querySelector('.ti-wand')!.closest('button')!.click();
		expect(p.autos()).toBe(1);
	});

	test('a swatch is pressed when it is the value', async () => {
		const p = open('#ffffff');
		const [white, black] = [...p.root.querySelectorAll<HTMLButtonElement>('[aria-pressed]')];
		expect(white.getAttribute('aria-pressed')).toBe('true');
		black.click();
		await nextTick();
		expect(p.inputs.at(-1)).toBe('#000000');
		expect(p.commits()).toBe(1);
	});

	test('swatches follow the background', () => {
		expect(editorSwatches('bg', true)).toEqual(EDITOR_SWATCHES.bg[0]);
		expect(editorSwatches('bg', false)).toEqual(EDITOR_SWATCHES.bg[1]);
		expect(editorSwatches('panel', true)[0]).toBe('#ffffff');
		expect(editorSwatches('text', true)).toEqual(EDITOR_SWATCHES.text[0]);
		expect(editorSwatches('text', false)).toEqual(EDITOR_SWATCHES.text[1]);
		// アクセントの上の字は、地と逆の組
		expect(editorSwatches('onAccent', true)).toEqual(EDITOR_SWATCHES.text[1]);
		expect(editorSwatches('accent', true)).toEqual(EDITOR_SWATCHES.accent[0]);
		expect(editorSwatches('link', false)).toEqual(EDITOR_SWATCHES.accent[1]);
	});
});
