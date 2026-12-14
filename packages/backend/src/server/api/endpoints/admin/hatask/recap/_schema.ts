/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の期間の設定。設定が無いときは 3 つとも null。
 */

export const hataskRecapSettingsResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		startsAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
		endsAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
		year: { type: 'integer', optional: false, nullable: true },
	},
} as const;

export const emptyHataskRecapSettings = { startsAt: null, endsAt: null, year: null };
