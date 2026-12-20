/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知のメール（未読のまとめ）で扱う種類と、送る回の時刻の計算。DB も Redis も使わない。

// メールで送れる通知の種類。並びはこの順で固定。お知らせは含めない。
export const NOTIFICATION_EMAIL_TYPES = ['mention', 'reply', 'quote', 'follow', 'receiveFollowRequest', 'groupInvited'] as const;

export type NotificationEmailType = typeof NOTIFICATION_EMAIL_TYPES[number];

// 種類ごとの、ロールのポリシー名
export const NOTIFICATION_EMAIL_POLICY: Record<NotificationEmailType, 'emailNotifyMention' | 'emailNotifyReply' | 'emailNotifyQuote' | 'emailNotifyFollow' | 'emailNotifyFollowRequest' | 'emailNotifyGroupInvited'> = {
	mention: 'emailNotifyMention',
	reply: 'emailNotifyReply',
	quote: 'emailNotifyQuote',
	follow: 'emailNotifyFollow',
	receiveFollowRequest: 'emailNotifyFollowRequest',
	groupInvited: 'emailNotifyGroupInvited',
};

/**
 * 送る種類を決める。本人がオンにした種類 ∩ ロールで使える種類を、固定の順で返す。
 * 知らない種類や、ポリシーが true（boolean）でないものは除く。
 */
export function allowedNotificationEmailTypes(selected: readonly string[], policies: Record<string, unknown>): NotificationEmailType[] {
	return NOTIFICATION_EMAIL_TYPES.filter(type => selected.includes(type) && policies[NOTIFICATION_EMAIL_POLICY[type]] === true);
}

// 日本時間は夏時間が無いので UTC+9 の固定で計算する
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SLOT_HOURS = [8, 12, 20] as const;

/**
 * now 以前で最も新しい、日本時間 8・12・20 時ちょうどのミリ秒。
 * 8 時より前なら前日の 20 時。
 */
export function notificationEmailSlot(now: number): number {
	// 日本時間の日付の 0 時（UTC のミリ秒）
	const dayStart = Math.floor((now + JST_OFFSET_MS) / DAY_MS) * DAY_MS - JST_OFFSET_MS;
	for (let i = SLOT_HOURS.length - 1; i >= 0; i--) {
		const slot = dayStart + SLOT_HOURS[i] * 60 * 60 * 1000;
		if (slot <= now) return slot;
	}
	return dayStart - DAY_MS + SLOT_HOURS[SLOT_HOURS.length - 1] * 60 * 60 * 1000;
}

// その 1 つ前の回
export function previousNotificationEmailSlot(slot: number): number {
	return notificationEmailSlot(slot - 1);
}
