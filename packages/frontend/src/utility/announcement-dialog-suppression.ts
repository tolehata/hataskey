/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物の共通のお知らせダイアログ（boot/main-boot.ts が出す）を止める札。
// UI V は自分のバナーでお知らせを見せるので、札を取っている間は共通のダイアログを出さない。

import { createRefCountedFlag } from './ref-counted-flag.js';

const flag = createRefCountedFlag('announcement-dialog-suppression');

export const announcementDialogsSuppressed = flag.active;

/** 呼んでいる間、共通のお知らせダイアログを出さない。返り値で元へ戻す。 */
export function suppressCommonAnnouncements(): () => void {
	return flag.acquire();
}

export function shouldSuppressAnnouncementDialogs(): boolean {
	return flag.isActive();
}

/** テストで状態を隔離するためだけに使用する。 */
export function resetAnnouncementDialogSuppressionForTest(): void {
	flag.reset();
}

/** 共通のお知らせダイアログを出してよいか。dialog 以外・UI V・札を取っている間は出さない。 */
export function shouldPopCommonAnnouncementDialog(announcement: { display: string }, uiStyle: string | null | undefined): boolean {
	if (announcement.display !== 'dialog') return false;
	if (uiStyle === 'virtual') return false;
	if (flag.isActive()) return false;
	return true;
}
