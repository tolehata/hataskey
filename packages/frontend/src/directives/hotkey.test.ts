/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, withDirectives } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import { hotkeyDirective } from './hotkey.js';

const hotkey = vi.hoisted(() => ({ make: vi.fn() }));
vi.mock('@/utility/hotkey.js', async importOriginal => {
	const original = await importOriginal<typeof import('@/utility/hotkey.js')>();
	hotkey.make.mockImplementation(original.makeHotkey);
	return { ...original, makeHotkey: hotkey.make };
});

const cleanups: (() => void)[] = [];
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	hotkey.make.mockClear();
});

function mount(global = false) {
	const reply = vi.fn();
	const renote = vi.fn();
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const app = createApp({ render: () => withDirectives(h('article', { tabindex: 0 }), [[hotkeyDirective, { r: reply, q: renote }, '', { global }]]) });
	app.mount(host);
	let mounted = true;
	const unmount = () => {
		if (mounted) app.unmount();
		mounted = false;
		host.remove();
	};
	cleanups.push(unmount);
	return { reply, renote, article: host.querySelector('article')!, unmount };
}

const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true }));

test('キーの表は最初に押されたときに 1 回だけ作り、その 1 回目から効く', () => {
	const { reply, renote, article } = mount();
	expect(hotkey.make).not.toHaveBeenCalled();
	press(article, 'r');
	expect(reply).toHaveBeenCalledTimes(1);
	press(article, 'q');
	expect(renote).toHaveBeenCalledTimes(1);
	press(article, 'r');
	expect(reply).toHaveBeenCalledTimes(2);
	expect(hotkey.make).toHaveBeenCalledTimes(1);
});

test('global は文書全体で聞き、外れたら聞くのをやめる', () => {
	const { reply, unmount } = mount(true);
	press(window.document, 'r');
	expect(reply).toHaveBeenCalledTimes(1);
	unmount();
	press(window.document, 'r');
	expect(reply).toHaveBeenCalledTimes(1);
});
