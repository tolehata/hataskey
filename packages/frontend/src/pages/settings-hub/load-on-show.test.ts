/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue';

const toast = vi.hoisted(() => vi.fn());
vi.mock('@/os.js', () => ({ toast }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _settingsHub: { _notify: { _load: { failed: '読み込めませんでした' } } } } } } }));

import { loadOnShow } from './load-on-show.js';

describe('板を見せるたびに読み直す', () => {
	test('はじめに 1 回読み、KeepAlive から戻るたびに読み直す', async () => {
		const load = vi.fn(async () => {});
		const Panel = defineComponent({ setup: () => { loadOnShow(load); return () => h('p'); } });
		const Other = defineComponent({ render: () => h('div') });
		const shown = ref(true);
		const root = window.document.createElement('div');
		const app = createApp({ render: () => h(KeepAlive, null, [shown.value ? h(Panel, { key: 'panel' }) : h(Other, { key: 'other' })]) });
		app.mount(root);
		await nextTick();
		expect(load).toHaveBeenCalledTimes(1);
		shown.value = false;
		await nextTick();
		shown.value = true;
		await nextTick();
		expect(load).toHaveBeenCalledTimes(2);
		app.unmount();
	});

	test('KeepAlive の外では 1 回だけ。読めなければ知らせる', async () => {
		const load = vi.fn(async () => { throw new Error('offline'); });
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const Panel = defineComponent({ setup: () => { loadOnShow(load); return () => h('p'); } });
		const app = createApp(Panel);
		app.mount(window.document.createElement('div'));
		await nextTick();
		await Promise.resolve();
		expect(load).toHaveBeenCalledTimes(1);
		expect(toast).toHaveBeenCalledWith('読み込めませんでした');
		app.unmount();
	});
});
