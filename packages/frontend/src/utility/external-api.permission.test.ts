/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 以前の権限のまま連携している人の添付が断られたとき、ほかの失敗と見分けられることを固める

import { afterEach, describe, expect, test, vi } from 'vitest';
import { ExternalPermissionError, uploadFileToExternal } from './external-api.js';

vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: {} } }));

const account = { host: 'mi.les-requin.net', token: 'token-a', userId: 'u1', username: 'me', avatarUrl: null };

async function failWith(status: number, body: string): Promise<unknown> {
	vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
	return uploadFileToExternal(new Blob(['x']), { name: 'a.png' }, account).then(() => null, (err: unknown) => err);
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('uploadFileToExternal', () => {
	test('連携の権限が足りなければ、専用のエラーにする', async () => {
		expect(await failWith(403, JSON.stringify({ error: { code: 'PERMISSION_DENIED' } }))).toBeInstanceOf(ExternalPermissionError);
	});

	test.each([
		['ロールで禁止されている', 403, JSON.stringify({ error: { code: 'ROLE_PERMISSION_DENIED' } })],
		['容量が足りない', 400, JSON.stringify({ error: { code: 'NO_FREE_SPACE' } })],
		['JSON ではない応答', 502, '<html></html>'],
	])('%sときは、ふつうの失敗のままにする', async (_, status, body) => {
		const err = await failWith(status, body);
		expect(err).toBeInstanceOf(Error);
		expect(err).not.toBeInstanceOf(ExternalPermissionError);
	});
});
