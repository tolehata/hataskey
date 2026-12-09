/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階を移る間（扉が動いている間）のキーの扱い（フロアの設計 5.3）。
// アプリの受け手には渡さないが、ブラウザのショートカット（Cmd/Ctrl/Alt との組み合わせと F キー）はブラウザに任せる。
// 起動が遅いときや読み込みが返らないときも、キーで読み込み直せるように。

/**
 * ブラウザに任せるキーか（既定の動きを止めない）
 * @param {{ key?: string, metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean } | null | undefined} e
 * @returns {boolean}
 */
export function isBrowserKey(e) {
	if (!e) return false;
	if (e.metaKey || e.ctrlKey || e.altKey) return true;
	return typeof e.key === 'string' && /^F([1-9]|1[0-9]|2[0-4])$/.test(e.key);
}
