/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as argon2 from 'argon2';
import bcrypt from 'bcryptjs';
import type { MiUserProfile } from '@/models/UserProfile.js';

async function matches(stored: string | null, password: string): Promise<boolean> {
	if (!stored) return false;
	try {
		return stored.startsWith('$2') ? await bcrypt.compare(password, stored) : await argon2.verify(stored, password);
	} catch {
		// 読めないハッシュ
		return false;
	}
}

/**
 * 本人のパスワードかを確かめる（SigninApiService と同じく、argon2 と、申請から来た人の bcrypt の両方を見る）。
 * bcrypt で合ったときは、置き換える argon2 のハッシュを rehash に返す。書き込むのは呼び出し側
 */
export async function verifyUserPassword(profile: Pick<MiUserProfile, 'password'>, password: string): Promise<{ ok: boolean; rehash: string | null }> {
	const ok = await matches(profile.password, password);
	return { ok, rehash: ok && profile.password!.startsWith('$2') ? await argon2.hash(password) : null };
}
