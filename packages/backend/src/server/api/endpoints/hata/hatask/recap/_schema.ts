/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap の API が返す形（HataskRecapStatus・HataskRecapResult と同じ中身）と、エラー。
 */

import { HATASK_RECAP_FEATURE_KEYS, HATASK_RECAP_TITLE_IDS } from '@/misc/hatask-recap.js';

const int = { type: 'integer', optional: false, nullable: false } as const;
const ints = { type: 'array', optional: false, nullable: false, items: int } as const;
const bool = { type: 'boolean', optional: false, nullable: false } as const;
const date = { type: 'string', format: 'date-time', optional: false, nullable: false } as const;
const nullableDate = { type: 'string', format: 'date-time', optional: false, nullable: true } as const;
const nullableInt = { type: 'integer', optional: false, nullable: true } as const;

const reactionProperties = {
	reaction: { type: 'string', optional: false, nullable: false },
	count: int,
} as const;
const reaction = { type: 'object', optional: false, nullable: false, properties: reactionProperties } as const;

const globalResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		version: int,
		year: int,
		computedAt: date,
		until: date,
		notes: { type: 'object', optional: false, nullable: false, properties: { total: int, months: ints, hours: ints } },
		activePeak: { type: 'object', optional: false, nullable: false, properties: { count: int, at: nullableDate, hours: ints } },
		reactions: { type: 'array', optional: false, nullable: false, items: reaction },
		utage: { type: 'object', optional: false, nullable: false, properties: { succeeded: int, failed: int } },
		flowers: { type: 'object', optional: false, nullable: false, properties: { harvested: int, drops: int, festivalsBloomed: int } },
		newcomers: int,
	},
} as const;

const personalResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		version: int,
		year: int,
		until: date,
		registeredAt: date,
		registeredThisYear: bool,
		notes: { type: 'object', optional: false, nullable: false, properties: { total: int, renotes: int, replies: int, months: ints, hours: ints, weekend: int } },
		reactions: {
			type: 'object', optional: false, nullable: false,
			properties: { given: int, top: { type: 'object', optional: false, nullable: true, properties: reactionProperties }, received: int },
		},
		utage: { type: 'object', optional: false, nullable: false, properties: { succeeded: int, failed: int, blocked: int } },
		features: {
			type: 'array', optional: false, nullable: false,
			items: {
				type: 'object', optional: false, nullable: false,
				properties: { key: { type: 'string', optional: false, nullable: false, enum: HATASK_RECAP_FEATURE_KEYS }, days: int },
			},
		},
		todosDone: int,
		flowers: { type: 'object', optional: false, nullable: false, properties: { harvested: int, species: int, drops: int, dropsFestival: int } },
		login: { type: 'object', optional: false, nullable: false, properties: { days: int, longestStreak: int, countedDays: int } },
		hatady: { type: 'object', optional: false, nullable: false, properties: { minutes: int, booksFinished: int } },
		together: { type: 'object', optional: false, nullable: false, properties: { issues: int, issuesSolved: int, emojiRequests: int, emojiApproved: int } },
		title: {
			type: 'object', optional: false, nullable: false,
			properties: { id: { type: 'string', optional: false, nullable: false, enum: HATASK_RECAP_TITLE_IDS }, value: nullableInt },
		},
	},
} as const;

export const hataskRecapStatusResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		active: bool,
		year: nullableInt,
		startsAt: nullableDate,
		endsAt: nullableDate,
		limit: int,
		used: int,
		remaining: int,
		createdAt: nullableDate,
	},
} as const;

export const hataskRecapResponse = {
	type: 'object', optional: false, nullable: false,
	properties: {
		year: int,
		createdAt: date,
		used: int,
		personal: personalResponse,
		global: globalResponse,
	},
} as const;

export const hataskRecapErrors = {
	notActive: { message: 'Hatask Recap is not open now.', code: 'HATASK_RECAP_NOT_ACTIVE', id: '09ce648f-447c-45a7-8031-d0e93728f298', httpStatusCode: 403 },
	limitReached: { message: 'You have already made Hatask Recap as many times as you can this year.', code: 'HATASK_RECAP_LIMIT_REACHED', id: '4bfe16e9-5657-4dac-bedf-b0b84a590f97', httpStatusCode: 409 },
	notFound: { message: 'You have not made Hatask Recap this year.', code: 'HATASK_RECAP_NOT_FOUND', id: '1fdd9809-bf33-4156-a76e-a9a3ae587658', httpStatusCode: 404 },
} as const;
