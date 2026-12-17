/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレントのアプリでの承認の見せ方。端末と目的で決める（設計書 8.1）。
export type ApprovalView = 'qr' | 'app' | 'app-emoji';

export function approvalView(o: { purpose: 'signin' | 'apply' | 'link'; mobile: boolean; standalone: boolean }): ApprovalView {
	if (!o.mobile) return 'qr';
	// ログインのスマホは fragment でそのまま戻る。ホーム画面のアプリで fragment を使うとブラウザのほうに戻るので、post と絵文字にする。
	if (o.purpose === 'signin' && !o.standalone) return 'app';
	return 'app-emoji';
}
