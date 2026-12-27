/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { tryParseUrl } from '@@/js/url.js';

/** よそのサーバーから届いた値が、http(s) の絶対 URL か */
export function isHttpUrl(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const protocol = tryParseUrl(value)?.protocol;
	return protocol === 'https:' || protocol === 'http:';
}

/**
 * 添付ファイルのリンク先にしてよい URL だけを返す。相対 URL と、画面で作った blob: も許す。
 * それ以外の種類なら undefined を返す（リンクにしない）。
 */
export function safeMediaHref(url: string): string | undefined {
	const protocol = tryParseUrl(url, window.location.href)?.protocol;
	return protocol != null && ['https:', 'http:', 'blob:'].includes(protocol) ? url : undefined;
}
