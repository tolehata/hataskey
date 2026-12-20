/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { SPONGE_ACCESS, SPONGE_EVENTS, SPONGE_STATUSES } from '@/core/hata-sponge.js';

const text = { type: 'string' } as const;
const integer = { type: 'integer' } as const;
const createdAt = { ...text, format: 'date-time' } as const;
export const id = { ...text, format: 'misskey:id', minLength: 1, maxLength: 32 } as const;
export const reason = { ...text, minLength: 1, maxLength: 400 } as const;
export const target = { type: 'object', properties: { id }, required: ['id'], additionalProperties: false } as const;
export const page = {
	type: 'object',
	properties: {
		limit: { ...integer, minimum: 1, maximum: 30, default: 12 },
		untilId: id,
	},
	required: [],
	additionalProperties: false,
} as const;

export const mold = {
	type: 'object',
	properties: {
		width: { ...integer, minimum: 4, maximum: 384 },
		height: { ...integer, minimum: 4, maximum: 384 },
		data: { ...text, minLength: 88, maxLength: 786432 },
	},
	required: ['width', 'height', 'data'],
	additionalProperties: false,
} as const;

const person = {
	type: 'object',
	properties: { id, username: text, name: { ...text, nullable: true } },
	required: ['id', 'username', 'name'],
} as const;

const image = {
	type: 'object',
	properties: { width: integer, height: integer, rgba: text },
	required: ['width', 'height', 'rgba'],
} as const;

export const frame = {
	type: 'object',
	properties: { ...image.properties, vertices: text, indices: text },
	required: [...image.required, 'vertices', 'indices'],
} as const;

export const summary = {
	type: 'object',
	properties: {
		id, title: text, access: { ...text, enum: SPONGE_ACCESS }, isSensitive: { type: 'boolean' },
		createdAt, author: person,
	},
	required: ['id', 'title', 'access', 'isSensitive', 'createdAt', 'author'],
} as const;

export const preview = {
	type: 'object',
	properties: { ...summary.properties, thumbnail: image },
	required: [...summary.required, 'thumbnail'],
} as const;

// 通報と運営記録は運営専用の応答だけに含める。
export const review = {
	type: 'object',
	properties: {
		...summary.properties,
		status: { ...text, enum: SPONGE_STATUSES },
		revision: integer,
		pendingReports: integer,
	},
	required: [...summary.required, 'status', 'revision', 'pendingReports'],
} as const;

const event = {
	type: 'object',
	properties: {
		revision: integer, createdAt,
		action: { ...text, enum: SPONGE_EVENTS },
		reason: { ...text, nullable: true },
		actor: { ...person, nullable: true },
		pending: { type: 'boolean' },
	},
	required: ['revision', 'createdAt', 'action', 'reason', 'actor', 'pending'],
} as const;

export const detail = {
	type: 'object',
	properties: {
		...review.properties,
		frame: { ...frame, nullable: true },
		events: { type: 'array', items: event },
		nextUntilRevision: { ...integer, nullable: true },
	},
	required: [...review.required, 'frame', 'events', 'nextUntilRevision'],
} as const;
