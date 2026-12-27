/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { meta as changePassword } from '@/server/api/endpoints/i/change-password.js';
import { meta as deleteAccount } from '@/server/api/endpoints/i/delete-account.js';
import { meta as regenerateToken } from '@/server/api/endpoints/i/regenerate-token.js';
import { meta as truncateAccount } from '@/server/api/endpoints/i/truncate-account.js';
import { meta as keyDone } from '@/server/api/endpoints/i/2fa/key-done.js';
import { meta as register } from '@/server/api/endpoints/i/2fa/register.js';
import { meta as registerKey } from '@/server/api/endpoints/i/2fa/register-key.js';
import { meta as removeKey } from '@/server/api/endpoints/i/2fa/remove-key.js';
import { meta as unregister } from '@/server/api/endpoints/i/2fa/unregister.js';
import type { IEndpointMeta } from '@/server/api/endpoints.js';

const HOUR = 1000 * 60 * 60;

test('パスワードと確認コードを照合する API は、1 つの枠で回数を数える', () => {
	const metas: IEndpointMeta[] = [changePassword, deleteAccount, regenerateToken, truncateAccount, keyDone, register, registerKey, removeKey, unregister];
	for (const meta of metas) expect(meta.limit).toEqual({ key: 'i/identity-check', duration: HOUR, max: 60 });
});
