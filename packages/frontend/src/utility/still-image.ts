/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';

/** コマを持てない形式。png・webp・gif・avif・svg は動くことがあるので入れない */
const STILL_TYPES = new Set(['image/jpeg', 'image/bmp']);

/** サーバーが静止版として返した、メディアプロキシの URL か */
function isStaticProxyUrl(value: string): boolean {
	if (!URL.canParse(value, window.location.origin)) return false;
	const { pathname, searchParams } = new URL(value, window.location.origin);
	return pathname.endsWith('/static.webp') && searchParams.get('static') === '1';
}

/** 縮小版が動かないと分かっているか。分からないときは false */
export function hasStillThumbnail(file: Pick<Misskey.entities.DriveFile, 'type' | 'thumbnailUrl'>): boolean {
	return file.thumbnailUrl != null && (STILL_TYPES.has(file.type) || isStaticProxyUrl(file.thumbnailUrl));
}

/** アイコンが動かないと分かっているか（このサーバーが作る模様のアイコン）。分からないときは false */
export function isStillAvatarUrl(value: string | null | undefined): boolean {
	return value?.startsWith(`${window.location.origin}/identicon/`) ?? false;
}
