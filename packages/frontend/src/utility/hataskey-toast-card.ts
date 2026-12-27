/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI の通知トーストの札。通知の中身の部品（MkNotification など）を連れてきて大きいので、起動の JS に入れず、
// 置き場（MkHataskeyNotificationToasts.vue）が出た直後に読む。1 回読めば、どの置き場でもすぐ描ける。

import { markRaw, shallowReadonly, shallowRef } from 'vue';
import type MkHataskeyNotificationToast from '@/components/MkHataskeyNotificationToast.vue';

const card = shallowRef<typeof MkHataskeyNotificationToast | null>(null);

/** 読み終えるまでは null */
export const hataskeyToastCard = shallowReadonly(card);

/** 失敗したら投げる。次に呼んだとき、もう一度読む */
export async function loadHataskeyToastCard(): Promise<void> {
	if (card.value != null) return;
	card.value = markRaw((await import('@/components/MkHataskeyNotificationToast.vue')).default);
}
