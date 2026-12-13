/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: よその書き手・サーバーのアイコンをメディアプロキシ経由で読む。MkAvatar と同じく、動く画像を止める設定のときは静止画にする。

import { concrntProxiedMediaUrl } from './content.js';
import { prefer } from '@/preferences.js';

export function concrntAvatarUrl(url: string | null | undefined): string | undefined {
	return concrntProxiedMediaUrl(url, prefer.s.disableShowingAnimatedImages || prefer.s.dataSaver?.avatar ? 'static' : 'avatar');
}

/** 絵文字。動く画像を止める設定（MkCustomEmoji と同じ disableShowingAnimatedImages）のときは静止画にする。 */
export function concrntEmojiUrl(url: string | null | undefined): string | undefined {
	return concrntProxiedMediaUrl(url, prefer.s.disableShowingAnimatedImages ? 'static' : 'emoji');
}

/** プロフィールのバナー。MkUserPopup と同じく、動く画像を止める設定のときは静止画にする。 */
export function concrntBannerUrl(url: string | null | undefined): string | undefined {
	return concrntProxiedMediaUrl(url, prefer.s.disableShowingAnimatedImages ? 'static' : 'original');
}
