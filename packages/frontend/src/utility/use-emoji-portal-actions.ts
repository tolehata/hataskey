/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-25): カスタム絵文字ポータルの、画像の差し替えと URL のコピー（PC とスマホで共通）。

import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';
import { i18n } from '@/i18n.js';
const emojiPortalCopy = i18n.ts._hata._emojiPortal;

export function useEmojiPortalActions(state: () => HataFeedEmojiPortalState) {
	const pickers = useHataGoesPickers();

	async function swap(id: string): Promise<void> {
		const [file] = await pickers.selectDriveFiles({ multiple: false }).catch(() => []);
		if (file) await state().swapImage(id, file);
	}

	function copyUrl(url: string): void {
		copyToClipboard(url);
		hataFeedNotify(emojiPortalCopy.imageUrlCopied);
	}

	return { swap, copyUrl };
}
