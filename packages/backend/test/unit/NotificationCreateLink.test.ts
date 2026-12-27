/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import CreateNotificationEndpoint from '@/server/api/endpoints/notifications/create.js';

function setup() {
	const createNotification = vi.fn();
	const endpoint = new CreateNotificationEndpoint({ createNotification } as never, { url: 'https://local.test' } as never);
	return { createNotification, exec: (link: string | null) => endpoint.exec({ body: 'body', link }, { id: 'alice' } as never, { id: 'app' } as never, null) };
}

describe('アプリの通知の link', () => {
	test.each([
		['/hatask?tab=mood&notice=mood', '/hatask?tab=mood&notice=mood'],
		['/notes/abc#reply', '/notes/abc#reply'],
		['/@alice@remote.example', '/@alice@remote.example'],
		['/?next=https://other.example/', '/?next=https://other.example/'],
		['/tags/旗', '/tags/%E6%97%97'],
		['/a/../hatady', '/hatady'],
		['', null],
		[null, null],
	])('自サーバーの画面は保存する（%j）', async (link, saved) => {
		const { createNotification, exec } = setup();
		await exec(link);
		expect(createNotification).toHaveBeenCalledExactlyOnceWith('alice', 'app', expect.objectContaining({ customLink: saved }));
	});

	test.each([
		'//evil.example/x', '/\\evil.example/x', '/\t/evil.example/x', '/\n\\evil.example/x', '/.//evil.example/x', '/a/..//evil.example/x', '/%2e//evil.example/x',
		'//local.test:99999/', '//', 'https://evil.example/', 'https://local.test/hatask', 'javascript:alert(1)', 'hatask', ' /hatask',
	])('外のサイトになるもの・解釈できないものは断る（%j）', async link => {
		const { createNotification, exec } = setup();
		await expect(exec(link)).rejects.toMatchObject({ code: 'INVALID_LINK' });
		expect(createNotification).not.toHaveBeenCalled();
	});
});
