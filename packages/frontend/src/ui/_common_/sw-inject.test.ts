/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ push: vi.fn(), login: vi.fn() }));
vi.mock('@/os.js', () => ({ post: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/utility/get-account-from-id.js', () => ({ getAccountFromId: async () => ({ token: 'test-fixture' }) }));
vi.mock('@/router.js', () => ({ mainRouter: { currentRoute: { value: { path: '/' } }, pushByPath: mocks.push } }));
vi.mock('@/accounts.js', () => ({ login: mocks.login }));

import { swInject } from './sw-inject.js';

afterEach(() => { vi.unstubAllGlobals(); });

test('プッシュ通知の行き先が、道筋に見せかけた外部サイトの URL なら移らない', async () => {
	let receive: ((ev: unknown) => Promise<unknown>) | undefined;
	vi.stubGlobal('navigator', { serviceWorker: { addEventListener: (_type: string, handler: typeof receive) => { receive = handler; } } });
	swInject();
	const send = (url: string, loginId: string) => receive!({ data: { type: 'order', order: 'push', url, loginId } });

	for (const url of ['/\\other.test/x', '/\t/other.test/x']) {
		await send(url, 'me');
		await send(url, 'other');
	}
	expect(mocks.push).not.toHaveBeenCalled();
	expect(mocks.login).not.toHaveBeenCalled();

	await send('/hatask?tab=todo', 'me');
	expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/hatask?tab=todo');
	await send('/hatask?tab=todo', 'other');
	expect(mocks.login).toHaveBeenCalledExactlyOnceWith('test-fixture', '/hatask?tab=todo');
});
