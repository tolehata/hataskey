/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページを読み込み直す。窓の「読み込み直す」から呼ぶ（jsdom の location.reload は差し替えられないので、試しではこの口を差し替える）。
export function reloadPage(): void {
	window.location.reload();
}
