/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知のメールの種類と、ロールのポリシーの対応（画面で共用する）
export const EMAIL_NOTIFICATION_POLICY = {
	mention: 'emailNotifyMention',
	reply: 'emailNotifyReply',
	quote: 'emailNotifyQuote',
	follow: 'emailNotifyFollow',
	receiveFollowRequest: 'emailNotifyFollowRequest',
	groupInvited: 'emailNotifyGroupInvited',
} as const;

export type EmailNotificationType = keyof typeof EMAIL_NOTIFICATION_POLICY;

// ロールでその種類のメールが使えるか。ポリシーが厳密に true のときだけ使える
export function isEmailNotificationAllowed(policies: Partial<Record<string, unknown>> | null | undefined, type: EmailNotificationType): boolean {
	return policies?.[EMAIL_NOTIFICATION_POLICY[type]] === true;
}
