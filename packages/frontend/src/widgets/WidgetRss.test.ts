/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Component } from 'vue';

vi.mock('@@/js/config.js', () => ({ url: 'https://local.test', host: 'local.test' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { cannotLoad: 'cannot load' } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {} } }));
vi.mock('@/components/MkContainer.vue', () => ({ default: { render(this: { $slots: any }) { return this.$slots.default(); } } }));
vi.mock('@/components/MkMarqueeText.vue', () => ({ default: { render(this: { $slots: any }) { return this.$slots.default(); } } }));

import WidgetRss from './WidgetRss.vue';
import WidgetRssTicker from './WidgetRssTicker.vue';
import StatusbarRss from '@/ui/_common_/statusbar-rss.vue';

const fetcher = vi.fn();
let unmount = () => {};
beforeEach(() => {
	vi.useFakeTimers();
	fetcher.mockReset();
	vi.spyOn(window, 'fetch').mockImplementation(fetcher);
});
afterEach(() => {
	unmount();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const failure = () => new Response(JSON.stringify({ error: {} }), { status: 422 });
const success = () => new Response(JSON.stringify({ items: [{ title: 'article', link: 'https://example.com/1' }] }));

async function mount(widget: Component) {
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(widget, { widget: { id: 'w', data: {} } }) });
	app.component('MkLoading', { render: () => h('i', 'loading') });
	app.component('MkEllipsis', { render: () => h('i', 'loading') });
	app.component('MkResult', defineComponent({ props: ['type', 'text'], setup: props => () => h('p', props.text ?? props.type) }));
	app.mount(host);
	unmount = () => app.unmount();
	await vi.advanceTimersByTimeAsync(0);
	await nextTick();
	return host;
}

test.each([{ name: 'RSS', widget: WidgetRss }, { name: 'RSS ティッカー', widget: WidgetRssTicker }])('$name は、取得に失敗しても読み込み中のままにならず、前の記事を残す', async ({ widget }) => {
	fetcher.mockResolvedValueOnce(failure());
	const host = await mount(widget);
	expect(host.textContent).not.toContain('loading');
	expect(host.textContent).toContain('cannot load');

	fetcher.mockResolvedValueOnce(success());
	await vi.advanceTimersByTimeAsync(60_000);
	expect(host.textContent).toContain('article');
	expect(host.textContent).not.toContain('cannot load');

	fetcher.mockRejectedValueOnce(new TypeError('offline'));
	await vi.advanceTimersByTimeAsync(60_000);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(host.textContent).toContain('article');
	expect(host.textContent).not.toContain('cannot load');
});

test('ステータスバーの RSS は、取得に失敗しても例外を出さず、前の記事を残す', async () => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const failures = () => warn.mock.calls.filter(([message]) => message === 'Failed to fetch RSS:').length;
	const statusbar = { render: () => h(StatusbarRss, { url: 'https://example.com/feed', display: 'marquee', refreshIntervalSec: 60 }) };
	fetcher.mockResolvedValueOnce(failure());
	const host = await mount(statusbar);
	expect(failures()).toBe(1);

	fetcher.mockResolvedValueOnce(success());
	await vi.advanceTimersByTimeAsync(60_000);
	expect(host.textContent).toContain('article');

	fetcher.mockResolvedValueOnce(failure());
	await vi.advanceTimersByTimeAsync(60_000);
	expect(failures()).toBe(2);
	expect(host.textContent).toContain('article');
});
