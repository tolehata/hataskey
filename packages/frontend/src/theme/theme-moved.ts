/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: テーマの引き継ぎの印（registry の ['client', 'hataskey'] themeMoved）を読む。
// 印があるアカウントは、テーマが Hataskey のテーマに一本化されている（Hatask の配色も適用中のテーマから描く）。
// 起動の最初の 1 枚から正しい配色にするため、端末にもアカウントの id 付きで控える。印を書く処理は段階 3 の②で足す。

import { ref } from 'vue';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';

export const THEME_MOVED_SCOPE = ['client', 'hataskey'] as const;
export const THEME_MOVED_KEY = 'themeMoved';

export type ThemeMoved = { version: 1; at: string; auto?: true };
type LocalCopy = ThemeMoved & { userId: string };

export function normalizeThemeMoved(v: unknown): ThemeMoved | null {
	if (v == null || typeof v !== 'object' || Array.isArray(v)) return null;
	const o = v as Record<string, unknown>;
	if (o.version !== 1 || typeof o.at !== 'string') return null;
	return o.auto === true ? { version: 1, at: o.at, auto: true } : { version: 1, at: o.at };
}

function readLocalCopy(): LocalCopy | null {
	try {
		const raw = miLocalStorage.getItem('themeMoved');
		if (raw == null) return null;
		const o = JSON.parse(raw) as Record<string, unknown> | null;
		const moved = normalizeThemeMoved(o);
		return moved && typeof o?.userId === 'string' ? { ...moved, userId: o.userId } : null;
	} catch {
		return null;
	}
}

function movedFromLocalCopy(): boolean {
	const copy = readLocalCopy();
	return $i != null && copy != null && copy.userId === $i.id;
}

/** 今のアカウントが引き継いだか。端末の控えから同期で決め、refreshThemeMoved で registry に合わせる */
export const themeMoved = ref<boolean>(movedFromLocalCopy());

/**
 * registry の印を読み、端末の控えと themeMoved を更新する。印が無い（NO_SUCH_KEY）・形が崩れていれば false。
 * 通信の失敗では控えを変えず、今の値を返す。ログインしていなければ false。
 */
export async function refreshThemeMoved(): Promise<boolean> {
	const me = $i;
	if (me == null) {
		themeMoved.value = false;
		return false;
	}
	let value: unknown;
	try {
		value = await misskeyApi('i/registry/get', { scope: [...THEME_MOVED_SCOPE], key: THEME_MOVED_KEY });
	} catch (err) {
		if ((err as { code?: string } | null)?.code !== 'NO_SUCH_KEY') return themeMoved.value;
		value = null;
	}
	const moved = normalizeThemeMoved(value);
	if (moved) {
		miLocalStorage.setItem('themeMoved', JSON.stringify({ userId: me.id, ...moved }));
	} else {
		miLocalStorage.removeItem('themeMoved');
	}
	themeMoved.value = moved != null;
	return themeMoved.value;
}
