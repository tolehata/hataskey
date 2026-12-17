/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HubTray from './HubTray.vue';

const state = vi.hoisted(() => ({ size: null as unknown as { value: number }, applying: null as unknown as { value: boolean } }));
vi.mock('@/settings/staged.js', async () => {
	const { ref } = await import('vue');
	return { staged: { size: state.size = ref(0), applying: state.applying = ref(false) } };
});

const on = { apply: vi.fn(), discard: vi.fn(), blurred: vi.fn() };
let root: HTMLElement;
let unmount: () => void;

beforeEach(() => {
	state.size.value = 0;
	state.applying.value = false;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(HubTray, { onApply: on.apply, onDiscard: on.discard, onBlurred: on.blurred }) });
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
});
afterEach(() => {
	unmount();
	vi.clearAllMocks();
});

const tray = () => root.querySelector<HTMLElement>('[role="region"]')!;
const buttons = () => [...tray().querySelectorAll('button')];
const status = () => root.querySelector('[role="status"]')!.textContent;

test('ためた変更がある間だけ、件数と「取り消す」「反映」を出す', async () => {
	expect(tray().hasAttribute('inert')).toBe(true);
	expect(status()).toBe('');
	state.size.value = 2;
	await nextTick();
	expect(tray().hasAttribute('inert')).toBe(false);
	expect(status()).toBe('2件の変更');
	expect(tray().textContent).toContain('2件の変更');
	expect(buttons().map(b => b.textContent!.trim())).toEqual(['取り消す', '反映']);
	buttons()[0].click();
	expect(on.discard).toHaveBeenCalledTimes(1);
	buttons()[1].click();
	expect(on.apply).toHaveBeenCalledTimes(1);
	// 消えていく間に「0件」とは出さない
	state.size.value = 0;
	await nextTick();
	expect(tray().hasAttribute('inert')).toBe(true);
	expect(tray().textContent).toContain('2件の変更');
	expect(status()).toBe('');
});

test('反映している間は、押しても何もしない', async () => {
	state.size.value = 1;
	state.applying.value = true;
	await nextTick();
	for (const button of buttons()) {
		expect(button.getAttribute('aria-disabled')).toBe('true');
		button.click();
	}
	expect(on.apply).not.toHaveBeenCalled();
	expect(on.discard).not.toHaveBeenCalled();
});

test('中に焦点があるまま消えるときだけ知らせる', async () => {
	state.size.value = 1;
	await nextTick();
	state.size.value = 0;
	await nextTick();
	expect(on.blurred).not.toHaveBeenCalled();
	state.size.value = 1;
	await nextTick();
	buttons()[1].focus();
	state.size.value = 0;
	await nextTick();
	expect(on.blurred).toHaveBeenCalledTimes(1);
});
