/* SPDX-License-Identifier: AGPL-3.0-only */

export const festivalBoostParam = {
	type: 'object', nullable: true,
	properties: {
		multiplier: { type: 'integer', minimum: 2, maximum: 100000 },
		startsAt: { type: 'string', maxLength: 35 },
		endsAt: { type: 'string', maxLength: 35 },
	},
	required: ['multiplier', 'startsAt', 'endsAt'],
	additionalProperties: false,
} as const;

export const festivalResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: { type: 'string' },
		season: { type: 'string', enum: ['spring', 'summer', 'autumn', 'winter'] },
		goal: { type: 'integer' },
		total: { type: 'integer' },
		startsAt: { type: 'string', format: 'date-time' },
		endsAt: { type: 'string', format: 'date-time' },
		bloomedAt: { type: 'string', format: 'date-time', nullable: true },
		boost: festivalBoostParam,
	},
	required: ['id', 'season', 'goal', 'total', 'startsAt', 'endsAt', 'bloomedAt', 'boost'],
} as const;
