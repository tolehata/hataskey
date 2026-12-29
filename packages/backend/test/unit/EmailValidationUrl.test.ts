/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { EmailService } from '@/core/email/EmailService.js';

function setup(meta: object, json: object) {
	const send = vi.fn(async (_url: string, _options: object) => ({ json: async () => json }));
	const service = new EmailService({} as never, { enableActiveEmailValidation: true, bannedEmailDomains: [], ...meta } as never, { countBy: async () => 0 } as never,
		{ getLogger: () => ({}) } as never, { validateEmailFormat: () => true, isBlockedHost: () => false } as never, { send } as never);
	return { service, send };
}

const ADDRESSES = ['user@mail.example', 'user+tag@mail.example', 'a&email=b%40c.example&x=@mail.example', 'a?key=other&x=@mail.example', 'a/b#c=@mail.example', '日本@mail.example'];

describe('メールの検証サービスに渡す URL', () => {
	test.each(ADDRESSES)('verifymail：アドレスは 1 つの区切りの中に収まる（%s）', async address => {
		const { service, send } = setup({ enableVerifymailApi: true, verifymailAuthKey: 'my key&1' }, { email_address: address });
		await expect(service.validateEmailForAccount(address)).resolves.toEqual({ available: true, reason: null });
		const url = new URL(send.mock.lastCall![0]);
		expect(url.origin).toBe('https://verifymail.io');
		expect(decodeURIComponent(url.pathname)).toBe(`/api/${address}`);
		expect(url.pathname.split('/')).toHaveLength(3);
		expect([...url.searchParams]).toEqual([['key', 'my key&1']]);
		expect(url.hash).toBe('');
	});

	test.each(ADDRESSES)('truemail：email は 1 つだけ（%s）', async address => {
		const { service, send } = setup({ enableTruemailApi: true, truemailInstance: 'http://truemail.example:9292/', truemailAuthKey: 'key' }, { email: address, success: true });
		await expect(service.validateEmailForAccount(address)).resolves.toEqual({ available: true, reason: null });
		const url = new URL(send.mock.lastCall![0]);
		expect(url.origin + url.pathname).toBe('http://truemail.example:9292/');
		expect([...url.searchParams]).toEqual([['email', address]]);
	});

	test('truemail：設定の URL が壊れていたら、これまでどおり network の失敗にする', async () => {
		const { service, send } = setup({ enableTruemailApi: true, truemailInstance: 'not a url', truemailAuthKey: 'key' }, {});
		await expect(service.validateEmailForAccount('user@mail.example')).resolves.toEqual({ available: false, reason: 'network' });
		expect(send).not.toHaveBeenCalled();
	});
});
