/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 保存した既定の UI と、URL 指定やロール判定後に実際に表示している UI を区別する。
export let activeUi: string | null | undefined;
export function setActiveUi(ui: string | null | undefined) {
	activeUi = ui;
}

// ?ui=code は今のタブの履歴にだけ引き継ぐ。別のアカウントや UI 切り替え後の設定を上書きしない。
export function uiHistoryState(saved: string | null, userId?: string) {
	return activeUi === 'code' && saved !== 'code' && userId
		? { hataskeyUiC: { saved, userId } }
		: {};
}

export function restoreUiC(state: unknown, saved: string | null, userId?: string): boolean {
	const entry = (state as { hataskeyUiC?: { saved: string | null; userId: string } } | null)?.hataskeyUiC;
	return !!userId && entry?.userId === userId && entry.saved === saved;
}
