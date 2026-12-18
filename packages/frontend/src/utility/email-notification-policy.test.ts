/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { EMAIL_NOTIFICATION_POLICY, isEmailNotificationAllowed } from './email-notification-policy.js';
import type { EmailNotificationType } from './email-notification-policy.js';

describe('email notification policy', () => {
	test.each(Object.entries(EMAIL_NOTIFICATION_POLICY))('%s is allowed only when %s is exactly true', (type, key) => {
		expect(isEmailNotificationAllowed({ [key]: true }, type as EmailNotificationType)).toBe(true);
		expect(isEmailNotificationAllowed({ [key]: false }, type as EmailNotificationType)).toBe(false);
		expect(isEmailNotificationAllowed({ [key]: 'true' }, type as EmailNotificationType)).toBe(false);
		expect(isEmailNotificationAllowed({}, type as EmailNotificationType)).toBe(false);
		expect(isEmailNotificationAllowed(null, type as EmailNotificationType)).toBe(false);
		expect(isEmailNotificationAllowed(undefined, type as EmailNotificationType)).toBe(false);
	});

	test('covers exactly the six kinds the backend sends, in order', () => {
		expect(Object.keys(EMAIL_NOTIFICATION_POLICY)).toEqual(['mention', 'reply', 'quote', 'follow', 'receiveFollowRequest', 'groupInvited']);
	});
});
