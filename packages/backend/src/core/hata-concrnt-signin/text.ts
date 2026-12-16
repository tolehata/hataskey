/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントでのログインの文字の検査。相手（アプリ）が自己申告した値は、そのままは使わない。

const MAX_NAME = 128;
const MAX_DOMAIN = 256;
const MAX_RETURN_TO = 1024;

// C0・DEL・C1 と、文字方向の制御文字（U+061C・U+200E・U+200F・U+202A〜U+202E・U+2066〜U+2069）
// eslint-disable-next-line no-control-regex
const NAME_FORBIDDEN = /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/;
const HOST_LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const DOMAIN_PATTERN = new RegExp(`^${HOST_LABEL}(?:\\.${HOST_LABEL})*(?::([0-9]{1,5}))?$`);

/** 表示名。制御文字を除き、128 文字（コードポイント）までにする。空なら null */
export function sanitizeConcrntName(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const cleaned = value.replace(NAME_FORBIDDEN, '').trim();
	const cut = Array.from(cleaned).slice(0, MAX_NAME).join('').trim();
	return cut === '' ? null : cut;
}

/** サーバー名。小文字のホスト名（ポート可）で 256 文字まで。合わなければ null */
export function sanitizeConcrntDomain(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const lower = value.toLowerCase();
	if (lower.length === 0 || lower.length > MAX_DOMAIN) return null;
	const m = DOMAIN_PATTERN.exec(lower);
	if (m == null) return null;
	// ポートは 1〜65535
	if (m[1] != null && (Number(m[1]) < 1 || Number(m[1]) > 65535)) return null;
	return lower;
}

/** 戻り先。自分のサイトの中のパスだけを許し、合わなければ '/' にする */
export function sanitizeReturnTo(value: unknown): string {
	if (typeof value !== 'string') return '/';
	if (value.length === 0 || value.length > MAX_RETURN_TO) return '/';
	if (!value.startsWith('/') || value.startsWith('//')) return '/';
	if (value.includes('\\') || CONTROL.test(value)) return '/';
	// 解いたあとのパスが // で始まると、別のサイトへ飛ぶ（/.//evil.example など）
	try {
		if (new URL(value, 'http://localhost.invalid').pathname.startsWith('//')) return '/';
	} catch {
		return '/';
	}
	return value;
}

/** 公開 URL から、アプリに渡す origin を作る。https か、手元の http だけを許す */
export function concrntSigninOrigin(configUrl: string): string | null {
	let url: URL;
	try {
		url = new URL(configUrl);
	} catch {
		return null;
	}
	if (url.protocol === 'https:') return url.origin;
	if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return url.origin;
	return null;
}
