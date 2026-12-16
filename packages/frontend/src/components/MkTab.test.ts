/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import MkTab from './MkTab.vue';

vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));

it.each([true, false])('ピルだけ選択中の名前を表示し、アイコンのないタブの文字は常に残す (pill=%s)', async pill => {
	const selected = ref<string | undefined>('a');
	const tabs = [{ key: 'a', label: 'Home', icon: 'ti ti-home' }, { key: 'b', label: 'Files', icon: 'ti ti-photo' }, { key: 'c', label: 'More' }];
	const app = createApp({
		render: () => h(MkTab, { tabs, pill, modelValue: selected.value, 'onUpdate:modelValue': (value: string | undefined) => { selected.value = value; } }),
	});
	const host = window.document.createElement('div');
	window.document.body.append(host);
	try {
		app.mount(host);
		const buttons = [...host.querySelectorAll('button')];
		const labels = () => buttons.map(b => b.textContent?.trim());
		expect(labels()).toEqual(['Home', pill ? '' : 'Files', 'More']);
		if (pill) expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['Home', 'Files', 'More']);
		buttons[1].click();
		await nextTick();
		expect(selected.value).toBe('b');
		expect(labels()).toEqual([pill ? '' : 'Home', 'Files', 'More']);
		expect(buttons[1].getAttribute('aria-current')).toBe(pill ? 'page' : null);
	} finally {
		app.unmount();
		host.remove();
	}
});
