/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 起動の歓迎のトーストを、自前の出し方を持つ UI（Hataskey UI V）へ渡す
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';

vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, useBlurEffect: true } } }));
vi.mock('@/os.js', () => ({ claimZIndex: () => 1000 }));
vi.mock('@/i.js', () => ({ $i: { id: 'self', username: 'self', name: '旗茶', avatarUrl: '/avatar.webp' } }));

import MkToast from '@/components/MkToast.vue';
import { registerWelcomeBackSink, welcomeBackRequest } from '@/utility/welcome-back-display.js';

let app: App | null = null;
let root: HTMLElement | null = null;
const offs: Array<() => void> = [];

afterEach(() => {
	app?.unmount();
	app = null;
	root?.remove();
	root = null;
	for (const off of offs.splice(0)) off();
	welcomeBackRequest.value = 'idle';
});

function mount(props: { message: string; welcome?: boolean; icon?: string }) {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const closed = vi.fn();
	app = createApp({ render: () => h(MkToast, { ...props, onClosed: closed }) });
	app.component('MkAvatar', { render: () => h('img') });
	app.component('Mfm', { props: ['text'], setup: p => () => h('span', String(p.text)) });
	app.mount(root);
	return { root, closed };
}

describe('歓迎のトーストの受け手', () => {
	test('受け手があれば、歓迎の文をそちらへ渡し、自分では出さずに閉じる', async () => {
		const sink = vi.fn();
		offs.push(registerWelcomeBackSink(sink));
		welcomeBackRequest.value = 'showing';
		const { root, closed } = mount({ message: 'またお会いしましたね、旗茶さん', welcome: true });
		await nextTick();
		expect(sink).toHaveBeenCalledTimes(1);
		expect(sink).toHaveBeenCalledWith('またお会いしましたね、旗茶さん');
		expect(closed).toHaveBeenCalledTimes(1);
		expect(root.textContent).toBe('');
		expect(welcomeBackRequest.value).toBe('idle');
	});

	test('ふつうのトーストは受け手へ渡さない', async () => {
		const sink = vi.fn();
		offs.push(registerWelcomeBackSink(sink));
		const { root } = mount({ message: '保存しました', icon: 'posted' });
		await nextTick();
		expect(sink).not.toHaveBeenCalled();
		expect(root.textContent).toContain('保存しました');
	});

	test('先に付けた受け手を外しても、いまの受け手は外れない。いまの受け手を外したあとは、今までどおり自分で出す', async () => {
		const first = vi.fn();
		const second = vi.fn();
		const offFirst = registerWelcomeBackSink(first);
		const offSecond = registerWelcomeBackSink(second);
		// 先の受け手を外しても、いまの受け手（後から付けたもの）は外れない
		offFirst();
		offs.push(offSecond);
		const shown = mount({ message: 'おかえりなさい、旗茶さん', welcome: true });
		await nextTick();
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
		app?.unmount();
		shown.root.remove();
		offSecond();
		const { root, closed } = mount({ message: 'おかえりなさい、旗茶さん', welcome: true });
		await nextTick();
		expect(second).toHaveBeenCalledTimes(1);
		expect(closed).not.toHaveBeenCalled();
		expect(root.textContent).toContain('おかえりなさい、旗茶さん');
	});
});
