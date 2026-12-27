/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * ブラウザと同じ解釈で自サーバーの URL になるものはそのまま、それ以外は fallback を返す。
 * 「/\」やタブを挟んだ形は、頭が「/」でも外部サイトとして読まれるので、文字列の形では判断しない。
 */
export function ownUrlOr(url: string, fallback: string): string {
	try {
		return new URL(url, origin).origin === origin ? url : fallback;
	} catch {
		return fallback;
	}
}
