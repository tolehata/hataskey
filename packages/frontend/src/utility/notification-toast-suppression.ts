/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画面単位で標準通知トーストを抑止するための参照カウント。
// 永続設定は変更せず、取得した解除関数を呼ぶと必ず元の挙動へ戻る。

import { createRefCountedFlag } from './ref-counted-flag.js';

const flag = createRefCountedFlag('notification-toast-suppression');

/**
 * 既に描画済みのトーストも画面切替と同時に消せるようにする反応値。
 * 永続設定ではなく、Hataskey UI 3 のタイムラインが表示されている間だけtrueになる。
 */
export const notificationToastsSuppressed = flag.active;

export function acquireNotificationToastSuppression(): () => void {
	return flag.acquire();
}

export function shouldSuppressNotificationToasts(): boolean {
	return flag.isActive();
}

/** テストで状態を隔離するためだけに使用する。 */
export function resetNotificationToastSuppressionForTest(): void {
	flag.reset();
}
