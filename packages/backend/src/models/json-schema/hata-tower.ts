/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const text = { type: 'string', optional: false, nullable: false } as const;
const id = { ...text, format: 'id' } as const;
const nullableId = { ...id, nullable: true } as const;
const flag = { type: 'boolean', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;
const integer = { type: 'integer', optional: false, nullable: false } as const;

export const packedHataTowerRoomSchema = {
	type: 'object',
	properties: {
		code: text,
		isPublic: flag,
		mode: { ...text, enum: ['hatakyu', 'materials'] },
		phase: { ...text, enum: ['waiting', 'playing', 'ended'] },
		hostId: id,
		players: {
			type: 'array', optional: false, nullable: false,
			items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
					ready: flag,
					out: flag,
				},
			},
		},
		turnUserId: nullableId,
		remainingMs: { ...integer, nullable: true },
		tower: {
			type: 'object', optional: false, nullable: true,
			properties: {
				pieces: {
					type: 'array', optional: false, nullable: false,
					items: { type: 'object', optional: false, nullable: false, properties: { id: integer, shape: text, x: number, y: number, angle: number } },
				},
				queue: { type: 'array', optional: false, nullable: false, items: text },
				nextId: integer,
				height: number,
				best: number,
				placed: integer,
				fallen: integer,
			},
		},
		poolId: { ...text, nullable: true },
		winnerId: nullableId,
		revision: integer,
	},
} as const;

export const packedHataTowerRankingEntrySchema = {
	type: 'object',
	properties: {
		rank: integer,
		user: { type: 'object', optional: false, nullable: false, ref: 'UserLite' },
		height: integer,
		placed: integer,
	},
} as const;

export const packedHataTowerMaterialSchema = {
	type: 'object',
	properties: {
		id,
		createdAt: { ...text, format: 'date-time' },
		title: text,
		status: { ...text, enum: ['public', 'hidden', 'removed'] },
		imageUrl: { ...text, nullable: true },
	},
} as const;

const points = {
	type: 'array', optional: false, nullable: false,
	items: { type: 'object', optional: false, nullable: false, properties: { x: number, y: number } },
} as const;

/** 1 回に使う駒。images は素材の分だけ（ハタキュの駒は無い） */
export const packedHataTowerPoolSchema = {
	type: 'object',
	properties: {
		shapes: {
			type: 'array', optional: false, nullable: false,
			items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					name: text,
					card: flag,
					w: number,
					h: number,
					hasDeco: flag,
					outlines: { type: 'array', optional: false, nullable: false, items: points },
					parts: { type: 'array', optional: false, nullable: false, items: points },
				},
			},
		},
		images: {
			type: 'object', optional: false, nullable: false,
			// 書き出しは additionalProperties の中を見ないので、必須の項目をここに書く
			additionalProperties: {
				type: 'object', optional: false, nullable: false,
				required: ['url', 'title', 'author'],
				properties: {
					url: text,
					title: text,
					author: {
						type: 'object', optional: false, nullable: false,
						required: ['id', 'username', 'name'],
						properties: { id, username: text, name: { ...text, nullable: true } },
					},
				},
			},
		},
	},
} as const;
