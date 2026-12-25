/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// LINE Seed JP に無い字（ハングルなど）とコードに使う書体。
// style.scss の @import で読むと、外の CDN の返事が来るまで最初の描画が止まるので、画面を出したあとに足す。
export const FALLBACK_FONT_STYLESHEETS = [
	'https://cdn.jsdelivr.net/npm/jetbrains-mono@1.0.6/css/jetbrains-mono.min.css',
	'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
	'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard-jp.min.css',
] as const;

export function loadFallbackFonts(doc: Document = window.document): void {
	for (const href of FALLBACK_FONT_STYLESHEETS) {
		if (doc.head.querySelector(`link[href="${href}"]`) != null) continue;
		const link = doc.createElement('link');
		link.rel = 'stylesheet';
		link.href = href;
		doc.head.appendChild(link);
	}
}
