/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 連携先のアカウントの凍結を、通信の失敗と見分けることを固める

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: {} } }));

import { checkExternalAccount, clearExternalAccountSuspension, ExternalAccountSuspendedError, isExternalAccountSuspended, noteExternalFailure, noteExternalSuccess, probeExternalAccount } from './external-account-suspension.js';
import { callExternalApi, uploadFileToExternal } from './external-api.js';

const account = { host: 'mi.les-requin.net', token: 'token-a' };
const linked = { ...account, userId: 'u1', username: 'me', avatarUrl: null };
const suspendedBody = JSON.stringify({ error: { message: 'Your account has been suspended.', code: 'YOUR_ACCOUNT_SUSPENDED', id: 'a8c724b3-6e9c-4b46-b1a8-bc3ed6258370', kind: 'permission' } });
const suspended = () => new Response(suspendedBody, { status: 403 });
const isSuspended = () => isExternalAccountSuspended(account.host, account.token);
const request = vi.fn();

beforeEach(() => {
	vi.useFakeTimers();
	request.mockReset();
	vi.stubGlobal('fetch', request);
	clearExternalAccountSuspension();
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('凍結の見分け', () => {
	test('凍結の応答だけを凍結とする', () => {
		expect(noteExternalFailure(account, suspendedBody)).toBeInstanceOf(ExternalAccountSuspendedError);
		expect(isSuspended()).toBe(true);
	});

	test.each([
		JSON.stringify({ error: { code: 'PERMISSION_DENIED' } }),
		JSON.stringify({ error: { code: 'AUTHENTICATION_FAILED' } }),
		'<html>YOUR_ACCOUNT_SUSPENDED</html>', 'null', '',
	])('ほかの失敗は凍結にしない: %s', body => {
		expect(noteExternalFailure(account, body)).toBeNull();
		expect(isSuspended()).toBe(false);
	});

	test('別のアカウントで連携し直したら、前の凍結は引き継がない', () => {
		noteExternalFailure(account, suspendedBody);
		expect(isExternalAccountSuspended(account.host, 'token-b')).toBe(false);
		expect(isExternalAccountSuspended('ddoskey.com', account.token)).toBe(false);
	});

	test('ログインの要る API が通ったら解除とみなし、誰でも読める API では変えない', () => {
		noteExternalFailure(account, suspendedBody);
		noteExternalSuccess(account, 'notes/local-timeline');
		noteExternalSuccess(account, 'notes/reactions');
		expect(isSuspended()).toBe(true);
		noteExternalSuccess(account, 'notes/timeline');
		expect(isSuspended()).toBe(false);
	});
});

describe('外部 API の呼び出し', () => {
	test('凍結の応答は専用のエラーになり、次に通れば戻る', async () => {
		request.mockResolvedValueOnce(suspended());
		await expect(callExternalApi('notes/create', {}, linked)).rejects.toBeInstanceOf(ExternalAccountSuspendedError);
		expect(isSuspended()).toBe(true);
		request.mockResolvedValueOnce(new Response('[]', { status: 200 }));
		await callExternalApi('i/notifications', {}, linked);
		expect(isSuspended()).toBe(false);
	});

	test('ファイルのアップロードでも見分ける', async () => {
		request.mockResolvedValueOnce(suspended());
		await expect(uploadFileToExternal(new Blob(['a']), undefined, linked)).rejects.toBeInstanceOf(ExternalAccountSuspendedError);
		expect(isSuspended()).toBe(true);
	});

	test('ほかの失敗は、今までどおりのエラーのまま', async () => {
		request.mockResolvedValueOnce(new Response('busy', { status: 503 }));
		await expect(callExternalApi('notes/create', {}, linked)).rejects.toThrow('External API error: 503 - busy');
		expect(isSuspended()).toBe(false);
	});
});

describe('接続が切れたときの確かめ', () => {
	test('既読にせずに問い合わせ、凍結が分かる', async () => {
		request.mockResolvedValue(suspended());
		await expect(checkExternalAccount(account)).resolves.toBe('suspended');
		const [url, options] = request.mock.calls[0];
		expect(url).toBe('https://mi.les-requin.net/api/i/notifications');
		expect(JSON.parse(options.body)).toEqual({ i: 'token-a', limit: 1, markAsRead: false });
		expect(options.credentials).toBe('omit');
	});

	test('通信の失敗では凍結かどうかを変えない', async () => {
		noteExternalFailure(account, suspendedBody);
		request.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(checkExternalAccount(account)).resolves.toBe('unknown');
		expect(isSuspended()).toBe(true);
	});

	test('自動の確かめは、同じアカウントにつき 1 分に 1 回まで', async () => {
		request.mockImplementation(async () => new Response('', { status: 503 }));
		const target = { host: 'ddoskey.com', token: 'throttle' };
		for (let count = 0; count < 12; count++) {
			await probeExternalAccount(target);
			await vi.advanceTimersByTimeAsync(5000);
		}
		expect(request).toHaveBeenCalledOnce();
		await probeExternalAccount(target);
		expect(request).toHaveBeenCalledTimes(2);
	});
});
