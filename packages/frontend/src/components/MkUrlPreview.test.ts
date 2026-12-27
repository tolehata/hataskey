/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Component } from 'vue';

vi.mock('@@/js/config.js', () => ({ url: 'https://local.test', host: 'local.test', lang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ popup: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { failedToPreviewUrl: 'no preview' } } }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { dataSaver: {} } } }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/url-preview.js', async () => ({ isEnabledUrlPreview: (await import('vue')).ref(true), transformPlayerUrl: (url: string) => url }));
vi.mock('@/utility/warning-external-website.js', () => ({ warningExternalWebsite: vi.fn() }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));

import MkUrl from './global/MkUrl.vue';
import MkUrlPreview from './MkUrlPreview.vue';

const BROKEN = 'http://localhost:3000.evil.example/c';
const fetcher = vi.fn();
let unmount = () => {};
beforeEach(() => {
	fetcher.mockReset().mockResolvedValue(new Response('{}', { status: 422 }));
	vi.spyOn(window, 'fetch').mockImplementation(fetcher);
});
afterEach(() => { unmount(); vi.restoreAllMocks(); });

async function mount(component: Component, props: object) {
	const errors: unknown[] = [];
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(component, props) });
	app.config.errorHandler = err => { errors.push(err); };
	app.component('MkA', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }));
	app.component('MkEllipsis', { render: () => null });
	app.mount(host);
	unmount = () => app.unmount();
	await vi.waitFor(() => nextTick());
	return { host, errors };
}

test('URL として読めない文字列は、リンクにせず字のまま出す', async () => {
	const { host, errors } = await mount(MkUrl, { url: BROKEN });
	expect(errors).toEqual([]);
	expect(host.textContent).toBe(BROKEN);
	expect(host.querySelector('a')).toBeNull();
});

test('URL として読めない文字列のプレビューは、例外を出さず、取りにも行かず、何も見せない', async () => {
	const { host, errors } = await mount(MkUrlPreview, { url: BROKEN, class: 'note-url-preview' });
	expect(errors).toEqual([]);
	expect(fetcher).not.toHaveBeenCalled();
	expect(host.textContent).toBe('');
	expect(host.querySelector<HTMLElement>('.note-url-preview')?.hidden).toBe(true);
});

test('プレビューの枠は、タイムラインがノートに当てる article・footer の余白を受けない', async () => {
	const { host } = await mount(MkUrlPreview, { url: 'https://example.com/a', compact: true });
	await vi.waitFor(() => expect(host.textContent).toContain('no preview'));
	expect(fetcher).toHaveBeenCalledTimes(1);
	expect(host.textContent).toContain('example.com');
	// MkStreamingNotesTimeline.vue と MkNote.vue は、要素の名前で余白とガラスの面を当てている
	expect(host.querySelector('article, header, footer')).toBeNull();
});
