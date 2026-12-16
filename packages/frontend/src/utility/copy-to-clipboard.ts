/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { writeClipboardText } from './write-clipboard-text.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

/**
 * Clipboardに値をコピー(TODO: 文字列以外も対応)
 */
export function copyToClipboard(input: string | null, type?: string) {
	if (input) {
		void writeClipboardText(input).then(() => {
			os.toast(type === 'link' ? i18n.ts.copiedLink : type === 'content' ? i18n.ts.copiedContent : i18n.ts.copiedToClipboard, 'copied');
		}, () => os.toast(i18n.ts._hata._uiC.copyFailed));
	}
}
