/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: よその書き手・サーバーのアイコンをメディアプロキシ経由で読む。MkAvatar と同じく、動く画像を止める設定のときは静止画にする。

import { concrntProxiedMediaUrl } from './content.js';
import { getStaticImageUrl } from '@/utility/media-proxy.js';
import { prefer } from '@/preferences.js';

/** 静止画にするときは、Hataskey と同じく、emoji=1・avatar=1 の大きさの手がかりを付けたプロキシの URL に static を足す。 */
function stillOr(proxied: string | undefined, still: boolean | undefined): string | undefined {
	return proxied && still ? getStaticImageUrl(proxied) : proxied;
}

export function concrntAvatarUrl(url: string | null | undefined): string | undefined {
	return stillOr(concrntProxiedMediaUrl(url, 'avatar'), prefer.s.disableShowingAnimatedImages || prefer.s.dataSaver?.avatar);
}

/** 絵文字。動く画像を止める設定（MkCustomEmoji と同じ disableShowingAnimatedImages）のときは静止画にする。 */
export function concrntEmojiUrl(url: string | null | undefined): string | undefined {
	return stillOr(concrntProxiedMediaUrl(url, 'emoji'), prefer.s.disableShowingAnimatedImages);
}

/** 本文の画像（CFM の ![]()）。動く画像を止める設定・データセーバー（MkMediaImage と同じ dataSaver.media）のときは静止画にする。 */
export function concrntImageUrl(url: string | null | undefined): string | undefined {
	return stillOr(concrntProxiedMediaUrl(url, 'original'), prefer.s.disableShowingAnimatedImages || prefer.s.dataSaver?.media);
}

/** プロフィールのバナー。MkUserPopup と同じく、動く画像を止める設定のときは静止画にする。 */
export function concrntBannerUrl(url: string | null | undefined): string | undefined {
	return concrntProxiedMediaUrl(url, prefer.s.disableShowingAnimatedImages ? 'static' : 'original');
}
