/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { App } from 'vue';
import MkChatHistories from '@/components/MkChatHistories.vue';

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/i.js', () => ({ ensureSignin: () => ({ id: 'me' }) }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { you: 'you', _chat: { noHistory: 'no history' } } } }));

let app: App | undefined;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
	app?.unmount();
	window.document.body.innerHTML = '';
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const message = (text: string) => ({ id: text, text, createdAt: '2026-12-01T00:00:00Z', fromUserId: 'other', fromUser: { id: 'other' }, isRead: true });
const respond = (text: string) => api.call.mockImplementation(async (_endpoint: string, params: { room: boolean }) => params.room ? [] : [message(text)]);

test('取得に失敗しても一覧を残し、次の回で取り直す', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	respond('first');
	const target = window.document.body.appendChild(window.document.createElement('div'));
	app = createApp(MkChatHistories);
	for (const name of ['MkAvatar', 'MkUserName', 'MkAcct', 'MkTime', 'MkLoading', 'MkResult']) app.component(name, { render: () => null });
	app.component('MkA', { template: '<a><slot></slot></a>' });
	app.mount(target);
	await vi.advanceTimersByTimeAsync(0);
	expect(target.textContent).toContain('first');

	api.call.mockRejectedValue(new Error('offline'));
	await vi.advanceTimersByTimeAsync(10_000);
	expect(target.textContent).toContain('first');

	respond('second');
	await vi.advanceTimersByTimeAsync(10_000);
	await nextTick();
	expect(target.textContent).toContain('second');
});
