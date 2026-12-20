/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return { default: defineComponent({ emits: ['click', 'esc', 'closed'], setup: (_p, { slots, emit, expose }) => {
		expose({ close: () => emit('closed') });
		return () => hh('div', { 'data-modal': '', onClick: (ev: MouseEvent) => { if (ev.target === ev.currentTarget) emit('click'); }, onKeydown: (ev: KeyboardEvent) => { if (ev.key === 'Escape') emit('esc'); } }, slots.default?.());
	} }) };
});
vi.mock('@/components/MkThemePreview.vue', () => ({ default: { render: () => h('svg', { 'data-preview': '' }) } }));

const { default: SetLeaveDialog } = await import('./SetLeaveDialog.vue');
const { hataBuiltinTheme } = await import('@/theme/hata-builtin-themes.js');

let cleanup = () => {};
afterEach(() => cleanup());

async function open() {
	const answers: string[] = [];
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(SetLeaveDialog, { title: '見出し', text: '文', theme: hataBuiltinTheme('sakura'), saveText: '保存', discardText: '捨てる', keepText: '続ける', onDone: (r: string) => answers.push(r) }) });
	app.mount(root);
	cleanup = () => { app.unmount(); root.remove(); };
	await nextTick();
	await nextTick();
	return { root, answers };
}

test('shows the theme and three choices, focusing keep', async () => {
	const { root } = await open();
	expect(root.textContent).toContain('見出し');
	expect(root.textContent).toContain('文');
	expect(root.querySelector('[data-preview]')).not.toBeNull();
	const buttons = [...root.querySelectorAll('button')].map(b => b.textContent!.trim());
	expect(buttons).toEqual(['続ける', '捨てる', '保存']);
	expect(window.document.activeElement?.textContent?.trim()).toBe('続ける');
});

test('each choice answers once, and Esc or outside keeps editing', async () => {
	const a = await open();
	[...a.root.querySelectorAll('button')].find(b => b.textContent!.includes('保存'))!.click();
	expect(a.answers).toEqual(['save']);
	cleanup();
	const b = await open();
	b.root.querySelector<HTMLElement>('[data-modal]')!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	expect(b.answers).toEqual(['keep']);
	cleanup();
	const c = await open();
	c.root.querySelector<HTMLElement>('[data-modal]')!.click();
	expect(c.answers).toEqual(['keep']);
});
