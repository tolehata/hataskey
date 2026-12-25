/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	allowedNotificationEmailTypes,
	notificationEmailSlot,
	previousNotificationEmailSlot,
} from '@/misc/notification-email-digest.js';

const jst = (s: string) => Date.parse(`${s}+09:00`);

describe('notification email digest', () => {
	test.each([
		['2026-12-18T08:00:00.000', '2026-12-18T08:00:00'],
		['2026-12-18T11:59:59.999', '2026-12-18T08:00:00'],
		['2026-12-18T12:00:00.000', '2026-12-18T12:00:00'],
		['2026-12-18T23:10:00.000', '2026-12-18T20:00:00'],
		['2026-12-18T07:59:59.999', '2026-12-17T20:00:00'], // 8 時より前は前日の 20 時
		['2027-01-01T00:30:00.000', '2026-12-31T20:00:00'], // 年をまたぐ
	])('notificationEmailSlot(%s) is %s', (now, slot) => expect(notificationEmailSlot(jst(now))).toBe(jst(slot)));

	test.each([
		['2026-12-18T08:00:00', '2026-12-17T20:00:00'],
		['2026-12-18T12:00:00', '2026-12-18T08:00:00'],
		['2026-12-18T20:00:00', '2026-12-18T12:00:00'],
	])('previousNotificationEmailSlot(%s) is %s', (slot, prev) => expect(previousNotificationEmailSlot(jst(slot))).toBe(jst(prev)));

	test('sends only kinds both selected and allowed, in the fixed order, ignoring unknown and announcement', () => {
		expect(allowedNotificationEmailTypes(
			['groupInvited', 'receiveFollowRequest', 'mention', 'follow', 'announcement', 'pollEnded'],
			{ emailNotifyMention: true, emailNotifyFollow: false, emailNotifyFollowRequest: true, emailNotifyGroupInvited: true, emailNotifyReply: true },
		)).toEqual(['mention', 'receiveFollowRequest']);
		expect(allowedNotificationEmailTypes(['mention'], { emailNotifyMention: 'true' })).toEqual([]);
		expect(allowedNotificationEmailTypes([], { emailNotifyMention: true })).toEqual([]);
	});
});
