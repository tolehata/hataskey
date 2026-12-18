/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HataEmailNotificationTypesOff1797500000000 } from '../../migration/1797500000000-hata-email-notification-types-off.js';

describe('HataEmailNotificationTypesOff1797500000000', () => {
	test('up sets the column default to an empty array and clears every saved value once', async () => {
		const query = vi.fn();
		const migration = new HataEmailNotificationTypesOff1797500000000();

		await migration.up({ query });

		const sql = query.mock.calls.map(c => String(c[0]));
		expect(sql).toContainEqual(expect.stringMatching(/ALTER TABLE "user_profile" ALTER COLUMN "emailNotificationTypes" SET DEFAULT '\[\]'/));
		expect(sql).toContainEqual(expect.stringMatching(/UPDATE "user_profile" SET "emailNotificationTypes" = '\[\]'/));
	});

	test('down restores only the old default, not the values', async () => {
		const query = vi.fn();
		const migration = new HataEmailNotificationTypesOff1797500000000();

		await migration.down({ query });

		expect(query).toHaveBeenCalledOnce();
		expect(String(query.mock.calls[0][0])).toContain(`SET DEFAULT '["follow","receiveFollowRequest","groupInvited"]'`);
	});
});
