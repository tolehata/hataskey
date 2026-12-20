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
export type ThemeMovedFetchResult =
	| { status: 'moved'; moved: ThemeMoved }
	| { status: 'missing' }
	| { status: 'invalid' }
	| { status: 'error' }
	| { status: 'signedOut' };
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
	try {
		if (Object.keys(copies).length === 0) miLocalStorage.removeItem('themeMoved');
		else miLocalStorage.setItem('themeMoved', JSON.stringify(copies));
	} catch (error) {
		console.warn('Could not cache theme marker', error);
	}
}

function movedMetaFromLocalCopy(): ThemeMoved | null {
	return $i != null ? (readLocalCopies()[$i.id] ?? null) : null;
}

/** 今のアカウントの引き継ぎの印（auto を含む）。唯一の真実源として、ここから themeMoved・isAutoMoved を導く */
export const themeMovedMeta = ref<ThemeMoved | null>(movedMetaFromLocalCopy());

/** 今のアカウントが引き継いだか（themeMovedMeta と原子に同期する） */
export const themeMoved = computed<boolean>(() => themeMovedMeta.value != null);

/** 今のアカウントが自動統合（auto: true）で引き継がれたか */
export const isAutoMoved = computed<boolean>(() => themeMovedMeta.value?.auto === true);

/**
 * 引き継ぐ前に、引き継いだあとの見た目を画面全体で試す間だけ、試すライトとダークのテーマ（ウィザードの「画面全体で確認」）。
 * 起動の処理（boot/common.ts）がこれを保存せずに当て、描き方（--hl-* と Hatask などの配色）も引き継いだ人と同じにする。
 */
export const themeMovedTrial = ref<{ light: HataTheme; dark: HataTheme } | null>(null);

/** 引き継いだ人と同じ描き方をするか（引き継いだ、または試している） */
export const themeMovedView = computed(() => themeMoved.value || themeMovedTrial.value != null);

/**
 * 印を registry に書き、書けたら端末の控えと themeMovedMeta を更新する。書けなければ投げ、何も変えない。
 * 印は引き継ぎの最後に書く（theme-move.ts / theme-auto-move.ts）。
 */
export async function writeThemeMoved(value: ThemeMoved, themeClaim?: string): Promise<void> {
	const me = $i;
	if (me == null) throw new Error('signin required');
	try {
		await misskeyApi('i/registry/set', { scope: [...THEME_MOVED_SCOPE], key: THEME_MOVED_KEY, value, themeClaim });
	} catch (error) {
		// サーバーで確定後に応答だけ失われた場合は、保存したテーマを巻き戻さない。
		if (!themeClaim || me.id !== $i?.id) throw error;
		const result = await fetchThemeMovedStatus();
		if (result.status === 'moved' && result.moved.at === value.at && result.moved.auto === value.auto) return;
		throw error;
	}
	writeLocalCopy(me.id, value);
	themeMovedMeta.value = normalizeThemeMoved(value);
}

/**
 * registry の印を読み、結果を区別して返す（自動統合は status === 'missing' のときだけ始める）。
 * - 'moved'：有効な印。端末の控えと themeMovedMeta を更新する
 * - 'missing'：NO_SUCH_KEY。端末の控えを消し themeMovedMeta を null にする
 * - 'invalid'：形が壊れた値。控えも状態も変えない
 * - 'error'：通信失敗など。控えも状態も変えない
 * - 'signedOut'：非ログイン。themeMovedMeta を null にする
 */
export async function fetchThemeMovedStatus(): Promise<ThemeMovedFetchResult> {
	const me = $i;
	if (me == null) {
		themeMovedMeta.value = null;
		return { status: 'signedOut' };
	}
	let value: unknown;
	try {
		value = await misskeyApi('i/registry/get', { scope: [...THEME_MOVED_SCOPE], key: THEME_MOVED_KEY });
	} catch (err) {
		if ((err as { code?: string } | null)?.code !== 'NO_SUCH_KEY') return { status: 'error' };
		writeLocalCopy(me.id, null);
		themeMovedMeta.value = null;
		return { status: 'missing' };
	}
	const moved = normalizeThemeMoved(value);
	if (moved == null) return { status: 'invalid' };
	writeLocalCopy(me.id, moved);
	themeMovedMeta.value = moved;
	return { status: 'moved', moved };
}

/**
 * registry の印を読み、端末の控えと themeMovedMeta を更新する。印が無い（NO_SUCH_KEY）なら false。
 * 通信の失敗・壊れた値では控えを変えず、今の値を返す。ログインしていなければ false。
 */
export async function refreshThemeMoved(): Promise<boolean> {
	await fetchThemeMovedStatus();
	return themeMoved.value;
}

/** 起動の main の stream の registryUpdated を受ける。ほかの端末で引き継いだら、開いている画面もすぐ合わせる */
export function onThemeRegistryUpdated(ev: { scope?: string[]; key: string; value: unknown }): void {
	const scope = ev.scope ?? [];
	if (ev.key !== THEME_MOVED_KEY || scope.length !== THEME_MOVED_SCOPE.length || scope.some((s, i) => s !== THEME_MOVED_SCOPE[i])) return;
	void refreshThemeMoved();
}
