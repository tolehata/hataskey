/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ claimZIndex: () => 1 }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/store.js', () => ({ store: { s: { recentlyUsedEmojis: [] } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {} } }));
vi.mock('@/custom-emojis.js', () => ({ customEmojis: { value: [] } }));

const { default: MkAutocomplete } = await import('./MkAutocomplete.vue');

beforeEach(() => { sessionStorage.clear(); });
afterEach(() => { window.document.body.replaceChildren(); });

test('一度打ったタグに戻ると、覚えた候補を通信なしで表示する', async () => {
	api.mockImplementation(async (_endpoint: string, params: { query: string }) => [`${params.query}1`, `${params.query}2`]);
	const q = ref('ha');
	const textarea = window.document.createElement('textarea');
	const app = createApp(defineComponent(() => () => h(MkAutocomplete, { type: 'hashtag', q: q.value, textarea, close: () => {}, x: 0, y: 0, onDone: () => {} } as never)));
	const root = window.document.body.appendChild(window.document.createElement('div'));
	app.mount(root);
	const shown = () => [...root.querySelectorAll('li')].map(item => item.textContent?.trim());
	try {
		await vi.waitFor(() => expect(shown()).toEqual(['ha1', 'ha2']));
		q.value = 'hat';
		await vi.waitFor(() => expect(shown()).toEqual(['hat1', 'hat2']));
		q.value = 'ha';
		await nextTick();
		await vi.waitFor(() => expect(shown()).toEqual(['ha1', 'ha2']));
		expect(api).toHaveBeenCalledTimes(2);
	} finally {
		app.unmount();
	}
});

test.each([
	{ type: 'hashtag', respond: (params: Record<string, string>) => [`${params.query}-result`] },
	{ type: 'user', respond: (params: Record<string, string>) => [{ id: params.username, username: `${params.username}-result`, host: null }] },
])('前の語の応答が後から届いても、いまの語の候補を置き換えない（$type）', async ({ type, respond }) => {
	const replies: (() => void)[] = [];
	api.mockReset().mockImplementation((_endpoint: string, params: Record<string, string>) => new Promise(resolve => { replies.push(() => resolve(respond(params))); }));
	const q = ref('ab');
	const textarea = window.document.createElement('textarea');
	const app = createApp(defineComponent(() => () => h(MkAutocomplete, { type, q: q.value, textarea, close: () => {}, x: 0, y: 0, onDone: () => {} } as never)));
	app.config.warnHandler = () => {};
	app.component('MkUserName', defineComponent({ props: ['user'], setup: props => () => h('span', props.user.username) }));
	const root = window.document.body.appendChild(window.document.createElement('div'));
	app.mount(root);
	try {
		await vi.waitFor(() => expect(replies).toHaveLength(1));
		q.value = 'abc';
		await vi.waitFor(() => expect(replies).toHaveLength(2));
		replies[1]();
		await vi.waitFor(() => expect(root.textContent).toContain('abc-result'));
		replies[0]();
		await new Promise(resolve => window.setTimeout(resolve, 20));
		expect(root.textContent).toContain('abc-result');
		expect(root.textContent).not.toContain('ab-result');
		// 遅れた応答も、次に同じ語を打ったときのために覚える
		expect(sessionStorage.getItem(`autocomplete:${type}:ab`)).toContain('ab-result');
	} finally {
		app.unmount();
	}
});
