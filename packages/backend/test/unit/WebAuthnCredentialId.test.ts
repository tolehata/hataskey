/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { WebAuthnService } from '@/core/WebAuthnService.js';

const lib = vi.hoisted(() => ({ verifyAuthenticationResponse: vi.fn() }));
vi.mock('@simplewebauthn/server', async importOriginal => ({ ...await importOriginal<object>(), ...lib }));

// 前の実装が保存していた形の公開鍵（0x04 で始まる 65 バイト。base64url で 87 文字）
const LEGACY_KEY = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 7)]).toString('base64url');

function setup() {
	const keys = { findOneBy: vi.fn(async () => ({ id: 'first', userId: 'alice', publicKey: LEGACY_KEY, counter: 0, transports: null })), update: vi.fn() };
	const service = new WebAuthnService({ url: 'https://hata.example', hostname: 'hata.example' } as never, {} as never, { getdel: async () => 'challenge' } as never, keys as never);
	return { service, keys };
}

beforeEach(() => {
	lib.verifyAuthenticationResponse.mockReset().mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 1, credentialDeviceType: 'singleDevice', credentialBackedUp: false } });
});

describe('WebAuthn の鍵の id', () => {
	test.each([undefined, null, {}, { id: undefined }, { id: null }, { id: '' }, { id: 1 }, { id: ['first'] }])('id が空でない文字列でなければ、DB を引かずに断る（%j）', async response => {
		const { service, keys } = setup();
		const unknownKey = expect.objectContaining({ id: '36b96a7d-b547-412d-aeed-2d611cdc8cdc' });
		await expect(service.verifyAuthentication('alice', response as never)).rejects.toEqual(unknownKey);
		await expect(service.verifySignInWithPasskeyAuthentication('context', response as never)).rejects.toEqual(unknownKey);
		expect(keys.findOneBy).not.toHaveBeenCalled();
		expect(keys.update).not.toHaveBeenCalled();
	});

	test('検証に失敗したら、古い形の公開鍵も書き換えない', async () => {
		const { service, keys } = setup();
		lib.verifyAuthenticationResponse.mockRejectedValue(new Error('bad signature'));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(service.verifyAuthentication('alice', { id: 'first' } as never)).rejects.toBeDefined();
		lib.verifyAuthenticationResponse.mockResolvedValue({ verified: false, authenticationInfo: {} });
		await expect(service.verifyAuthentication('alice', { id: 'first' } as never)).resolves.toBe(false);
		expect(keys.update).not.toHaveBeenCalled();
	});

	test('検証に成功したら、その鍵だけに、新しい形の公開鍵をまとめて保存する', async () => {
		const { service, keys } = setup();
		await expect(service.verifyAuthentication('alice', { id: 'first' } as never)).resolves.toBe(true);
		expect(keys.update).toHaveBeenCalledOnce();
		const [where, values] = keys.update.mock.lastCall!;
		expect(where).toEqual({ id: 'first', userId: 'alice' });
		expect(values).toMatchObject({ counter: 1, publicKey: expect.any(String) });
		expect(values.publicKey).not.toBe(LEGACY_KEY);
		// 検証にも新しい形を渡している
		expect(Buffer.from(lib.verifyAuthenticationResponse.mock.lastCall![0].credential.publicKey).toString('base64url')).toBe(values.publicKey);
	});
});
