/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import MkHataSettingsScriptWarning from './MkHataSettingsScriptWarning.vue';

vi.mock('@/components/MkModal.vue', () => ({ default: { emits: ['click', 'esc', 'closed'], methods: { close() {} }, template: '<div data-backdrop @click.self="$emit(\'click\')"><slot/></div>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled'], template: '<button :disabled="disabled"><slot/></button>' } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { props: ['modelValue'], emits: ['update:modelValue'], template: '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)"><slot/></label>' } }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount() {
	const done = vi.fn();
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const app = createApp({ render: () => h(MkHataSettingsScriptWarning, {
		scripts: [{ kind: 'aiscriptApp', label: '時計のような名前', script: '<b>Mk:api</b>\nline2' }], onDone: done,
	}) });
	app.mount(host);
	cleanups.push(() => { app.unmount(); host.remove(); });
	const button = (choice: string) => host.querySelector<HTMLButtonElement>(`[data-choice="${choice}"]`)!;
	return { host, done, button };
}

describe('スクリプト入りの設定ファイルの警告', () => {
	test('スクリプトの中身を、そのままの字で見せる', () => {
		const { host } = mount();
		expect(host.querySelector('[data-script-content]')!.textContent).toBe('<b>Mk:api</b>\nline2');
		expect(host.textContent).toContain('時計のような名前');
	});

	test('信頼の切り替えを入れるまで、スクリプトを残す選択はできない', async () => {
		const { host, done, button } = mount();
		expect(button('include').disabled).toBe(true);
		button('include').dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(done).not.toHaveBeenCalled();
		const input = host.querySelector('input')!;
		input.checked = true;
		input.dispatchEvent(new Event('change'));
		await nextTick();
		expect(button('include').disabled).toBe(false);
		button('include').click();
		expect(done).toHaveBeenCalledExactlyOnceWith('include');
	});

	test('除外して読み込む・キャンセル・外を押すは、切り替えなしで選べる', () => {
		const exclude = mount();
		exclude.button('exclude').click();
		expect(exclude.done).toHaveBeenCalledExactlyOnceWith('exclude');
		const cancel = mount();
		cancel.button('cancel').click();
		expect(cancel.done).toHaveBeenCalledExactlyOnceWith('cancel');
		const outside = mount();
		outside.host.querySelector<HTMLElement>('[data-backdrop]')!.click();
		expect(outside.done).toHaveBeenCalledExactlyOnceWith('cancel');
	});
});
