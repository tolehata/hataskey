/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: テーマの引き継ぎの印（registry の ['client', 'hataskey'] themeMoved）を読む。
// 印があるアカウントは、テーマが Hataskey のテーマに一本化されている（Hatask の配色も適用中のテーマから描く）。
// 起動の最初の 1 枚から正しい配色にするため、端末にもアカウントごとに控える（localStorage の themeMoved に { [userId]: 印 }）。

import { computed, ref } from 'vue';
import type { HataTheme } from '@/theme/hata-theme.js';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';

export const THEME_MOVED_SCOPE = ['client', 'hataskey'] as const;
export const THEME_MOVED_KEY = 'themeMoved';

export type ThemeMoved = { version: 1; at: string; auto?: true };
type LocalCopies = Record<string, ThemeMoved>;

export function normalizeThemeMoved(v: unknown): ThemeMoved | null {
	if (v == null || typeof v !== 'object' || Array.isArray(v)) return null;
	const o = v as Record<string, unknown>;
	if (o.version !== 1 || typeof o.at !== 'string') return null;
	return o.auto === true ? { version: 1, at: o.at, auto: true } : { version: 1, at: o.at };
}

/** 端末の控え。前の形（{ userId, version, at }。1 人分だけ）も、その人の控えとして読む */
function readLocalCopies(): LocalCopies {
	try {
		const raw = miLocalStorage.getItem('themeMoved');
		if (raw == null) return {};
		const o = JSON.parse(raw) as unknown;
		if (o == null || typeof o !== 'object' || Array.isArray(o)) return {};
		const r = o as Record<string, unknown>;
		if (typeof r.userId === 'string') {
			const moved = normalizeThemeMoved(r);
			return moved ? { [r.userId]: moved } : {};
		}
		const copies: LocalCopies = {};
		for (const [userId, v] of Object.entries(r)) {
			const moved = normalizeThemeMoved(v);
			if (moved) copies[userId] = moved;
		}
		return copies;
	} catch {
		return {};
	}
}

function writeLocalCopy(userId: string, moved: ThemeMoved | null) {
	const copies = readLocalCopies();
	if (moved) copies[userId] = moved;
	else delete copies[userId];
	if (Object.keys(copies).length === 0) miLocalStorage.removeItem('themeMoved');
	else miLocalStorage.setItem('themeMoved', JSON.stringify(copies));
}

function movedFromLocalCopy(): boolean {
	return $i != null && readLocalCopies()[$i.id] != null;
}

/** 今のアカウントが引き継いだか。端末の控えから同期で決め、refreshThemeMoved で registry に合わせる */
export const themeMoved = ref<boolean>(movedFromLocalCopy());

/**
 * 引き継ぐ前に、引き継いだあとの見た目を画面全体で試す間だけ、試すライトとダークのテーマ（ウィザードの「画面全体で確認」）。
 * 起動の処理（boot/common.ts）がこれを保存せずに当て、描き方（--hl-* と Hatask などの配色）も引き継いだ人と同じにする。
 */
export const themeMovedTrial = ref<{ light: HataTheme; dark: HataTheme } | null>(null);

/** 引き継いだ人と同じ描き方をするか（引き継いだ、または試している） */
export const themeMovedView = computed(() => themeMoved.value || themeMovedTrial.value != null);

/**
 * 印を registry に書き、書けたら端末の控えと themeMoved を更新する。書けなければ投げ、何も変えない。
 * 印は引き継ぎの最後に書く（theme-move.ts）。
 */
export async function writeThemeMoved(value: ThemeMoved): Promise<void> {
	const me = $i;
	if (me == null) throw new Error('signin required');
	await misskeyApi('i/registry/set', { scope: [...THEME_MOVED_SCOPE], key: THEME_MOVED_KEY, value });
	writeLocalCopy(me.id, value);
	themeMoved.value = true;
}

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
	writeLocalCopy(me.id, moved);
	themeMoved.value = moved != null;
	return themeMoved.value;
}

/** 起動の main の stream の registryUpdated を受ける。ほかの端末で引き継いだら、開いている画面もすぐ合わせる */
export function onThemeRegistryUpdated(ev: { scope?: string[]; key: string; value: unknown }): void {
	const scope = ev.scope ?? [];
	if (ev.key !== THEME_MOVED_KEY || scope.length !== THEME_MOVED_SCOPE.length || scope.some((s, i) => s !== THEME_MOVED_SCOPE[i])) return;
	void refreshThemeMoved();
}
