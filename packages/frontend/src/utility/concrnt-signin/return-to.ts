/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: ログインのあとに移る場所。サーバーでも確かめているが、ほかのサイトや javascript: へ移らないよう画面の側でも確かめる。
/** 自分のサイトの中なら、そのパス（query と hash を含む）。ほかのサイト・開けない値・着地のページ自身は / */
export function safeReturnTo(value: unknown): string {
	if (typeof value !== 'string') return '/';
	let url: URL;
	try {
		url = new URL(value, window.location.origin);
	} catch {
		return '/';
	}
	// blob: は origin が自分と同じになるので、種類も見る
	if (url.origin !== window.location.origin || !['http:', 'https:'].includes(url.protocol)) return '/';
	// 「/.//ほかのサイト」は // で始まるパスになり、そのまま開くとほかのサイトへ移る。着地のページ自身へ戻しても何も無い
	if (url.pathname.startsWith('//') || url.pathname === '/signin/concrnt') return '/';
	return url.pathname + url.search + url.hash;
}
