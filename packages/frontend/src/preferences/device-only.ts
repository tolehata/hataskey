/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PossiblyNonNormalizedPreferencesProfile, PreferencesProfile } from './manager.js';
import { miLocalStorage } from '@/local-storage.js';

/**
 * 端末の外（クラウドの控え・書き出したファイル・コピーしたテキスト）に出さない設定。
 * 外部アカウント（Misskey）のアクセストークンと、それと組でだけ意味を持つ物。
 * 接続先も組に入れる。接続先だけが控えの値に替わると、端末の token を別のサーバーに送ってしまう。
 */
export const DEVICE_ONLY_KEYS = ['external.token', 'external.host', 'external.userId', 'external.username', 'external.avatarUrl'] as const satisfies (keyof PreferencesProfile['preferences'])[];

/**
 * 保存済みバックアップから、端末の外に出さない 5 鍵だけを取り除いた写しを返す。
 * 形の壊れた物や、5 鍵を含まない物は変更せず changed: false を返す。
 */
export function stripDeviceOnlyKeysFromProfile(stored: unknown): { changed: boolean; profile: unknown } {
	if (stored == null || typeof stored !== 'object' || Array.isArray(stored)) {
		return { changed: false, profile: stored };
	}
	const record = stored as Record<string, unknown>;
	const rawPrefs = record.preferences;
	if (rawPrefs == null || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
		return { changed: false, profile: stored };
	}
	const prefs = rawPrefs as Record<string, unknown>;
	if (!DEVICE_ONLY_KEYS.some(key => Object.hasOwn(prefs, key))) {
		return { changed: false, profile: stored };
	}
	const nextPrefs: Record<string, unknown> = { ...prefs };
	for (const key of DEVICE_ONLY_KEYS) delete nextPrefs[key];
	return { changed: true, profile: { ...record, preferences: nextPrefs } };
}

/** 端末の外に出してよい形の写し。元のプロファイルは変えない */
export function toPortableProfile(profile: PreferencesProfile): PossiblyNonNormalizedPreferencesProfile {
	const preferences: Record<string, unknown> = { ...profile.preferences };
	for (const key of DEVICE_ONLY_KEYS) delete preferences[key];
	return { ...profile, preferences };
}

/**
 * 控えやファイルのプロファイルで、端末の設定を置き換える（反映には再読み込みが要る）。
 * 端末の外に出さない設定は、今の端末の値を残す。以前の版の控えに入っている値は使わない。
 */
export function replaceStoredProfile(profile: PossiblyNonNormalizedPreferencesProfile): void {
	const stored = miLocalStorage.getItem('preferences');
	// 保存されている形（難読化済み）のまま移すので、ここで token を平文に戻さない
	const current = stored == null ? {} : (JSON.parse(stored) as PossiblyNonNormalizedPreferencesProfile).preferences;
	const preferences = { ...profile.preferences };
	for (const key of DEVICE_ONLY_KEYS) {
		if (current[key] == null) delete preferences[key]; // 無い鍵は、読み込むときに初期値になる
		else preferences[key] = current[key];
	}
	miLocalStorage.setItem('preferences', JSON.stringify({ ...profile, preferences }));
}
