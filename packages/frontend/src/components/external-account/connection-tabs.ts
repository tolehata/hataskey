/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 外部アカウント連携の設定のタブと連携先。URL の値をここで検めてから使う。
export type ConnectionTab = 'account' | 'login' | 'display' | 'notifications' | 'data';
export type ConnectionService = 'misskey' | 'concrnt';

export function resolveConnectionTab(value: string | undefined, available: readonly ConnectionTab[]): ConnectionTab {
	return available.find(tab => tab === value) ?? 'account';
}

export function resolveConnectionService(value: string | undefined): ConnectionService | null {
	return value === 'misskey' || value === 'concrnt' ? value : null;
}

/** 設定の検索の結果から開くタブ。そのタブにしか無いカードの項目だけ決める（ほかのカードは、どのタブでも残る根へ移る）。 */
export function connectionTabForSource(sourceFile: string | undefined): ConnectionTab | null {
	return sourceFile === 'src/components/external-account/SigninConnection.vue' ? 'login' : null;
}
