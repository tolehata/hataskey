/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: fragment で戻ったとき「開始したのと同じブラウザか」を確かめるための browserToken の置き場。
// 値は要求の nonce（URI の n）を鍵にして期限まで置き、読んだら消す。値はログにも出さない。
import { effectiveDeadlineMs } from './lifetime.js';

const PREFIX = 'hata:concrnt-signin:';

function nonceOf(uri: string): string | null {
	try {
		const n = new URL(uri).searchParams.get('n');
		return n != null && n !== '' ? n : null;
	} catch {
		return null;
	}
}

function sweep(nowSec: number): void {
	for (let i = localStorage.length - 1; i >= 0; i--) {
		const key = localStorage.key(i);
		if (key == null || !key.startsWith(PREFIX)) continue;
		let expired = true;
		try {
			const v = JSON.parse(localStorage.getItem(key) ?? 'null') as { e?: unknown } | null;
			expired = typeof v?.e !== 'number' || v.e <= nowSec;
		} catch {
			// 読めない値は消す
		}
		if (expired) localStorage.removeItem(key);
	}
}

export function rememberBrowserToken(fragmentUri: string, browserToken: string, exp: number): void {
	try {
		const n = nonceOf(fragmentUri);
		if (n == null) return;
		const now = Date.now();
		sweep(Math.floor(now / 1000));
		// 端末の時計がずれていても、置いた時刻から 300 秒までにする
		localStorage.setItem(PREFIX + n, JSON.stringify({ t: browserToken, e: Math.ceil(effectiveDeadlineMs(exp, now) / 1000) }));
	} catch {
		// localStorage が使えないときは何もしない（着地のページは「開始したブラウザか確かめられない」扱いになる）
	}
}

export function takeBrowserToken(nonce: string): string | null {
	try {
		const key = PREFIX + nonce;
		const raw = localStorage.getItem(key);
		if (raw == null) return null;
		localStorage.removeItem(key);
		const v = JSON.parse(raw) as { t?: unknown; e?: unknown } | null;
		if (typeof v?.t !== 'string' || typeof v.e !== 'number' || v.e <= Math.floor(Date.now() / 1000)) return null;
		return v.t;
	} catch {
		return null;
	}
}

/** 戻る・窓を閉じたとき。このあとにアプリで承認されても、自動ではログインさせない（着地のページで本人に確かめる）。 */
export function forgetBrowserToken(fragmentUri: string): void {
	const n = nonceOf(fragmentUri);
	if (n != null) takeBrowserToken(n);
}
