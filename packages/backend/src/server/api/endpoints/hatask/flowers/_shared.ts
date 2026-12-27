/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const HATASK_FLOWER_RATE_LIMITS = {
	read: {
		duration: 60 * 1000,
		max: 120,
	},
	sync: {
		duration: 60 * 1000,
		max: 30,
	},
	visibility: {
		duration: 60 * 1000,
		max: 60,
	},
} as const;

/** 端末の時計のずれとして許す幅。これより先の日時の花は、受け取らず一覧にも出さない。 */
export const HATASK_FLOWER_CLOCK_SKEW_MS = 5 * 60 * 1000;
/** サーバーの収穫記録に無い花（花の育成がサーバーに移る前の花）を、1 人が同期できる数。 */
export const HATASK_LEGACY_FLOWER_MAX = 2000;

export const hataskFlowerSchema = {
	type: 'object',
	optional: false,
	nullable: false,
	properties: {
		id: { type: 'string', format: 'misskey:id', optional: false, nullable: false },
		clientFlowerId: { type: 'string', minLength: 1, maxLength: 64, optional: false, nullable: false },
		speciesId: { type: 'string', maxLength: 80, optional: true, nullable: false },
		speciesName: { type: 'string', maxLength: 80, optional: true, nullable: false },
		emoji: { type: 'string', minLength: 1, maxLength: 32, optional: false, nullable: false },
		name: { type: 'string', minLength: 1, maxLength: 80, optional: false, nullable: false },
		hanakotoba: { type: 'string', maxLength: 256, optional: false, nullable: false },
		harvestedAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
		isOwner: { type: 'boolean', optional: false, nullable: false },
		user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
	},
	required: ['id', 'clientFlowerId', 'emoji', 'name', 'hanakotoba', 'harvestedAt', 'isOwner', 'user'],
} as const;
