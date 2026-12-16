/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HATABO_RESULTS } from '@/core/hatabo.js';

export const turnSchema = {
	type: 'object',
	properties: {
		id: { type: 'string', format: 'misskey:id' },
		createdAt: { type: 'string', format: 'date-time' },
		message: { type: 'string' },
		answer: { type: 'string' },
		elapsedMs: { type: 'integer' },
		status: { type: 'string', enum: ['pending', ...HATABO_RESULTS] },
	},
	required: ['id', 'createdAt', 'message', 'answer', 'elapsedMs', 'status'],
} as const;

export const pageProperties = {
	limit: { type: 'integer', minimum: 1, maximum: 100, default: 40 },
	untilId: { type: 'string', format: 'misskey:id' },
} as const;

export const receiptProperties = {
	slot: { type: 'integer', minimum: 0, maximum: 31 },
	kind: { type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9.-]{0,63}$' },
	digest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
	state: { type: 'string', enum: ['claimed', 'committed', 'failed'] },
	target: { type: 'string', pattern: '^[a-zA-Z0-9_:.-]{1,128}$' },
	version: { type: 'string', pattern: '^[a-f0-9]{64}$' },
} as const;

export const receiptSchema = {
	type: 'object',
	properties: receiptProperties,
	required: ['slot', 'kind', 'digest', 'state'],
} as const;

export const beginSchema = {
	type: 'object',
	properties: {
		...turnSchema.properties,
		replay: { type: 'boolean' },
		resumable: { type: 'boolean' },
		previous: { type: 'array', items: receiptSchema },
		usage: {
			type: 'object',
			properties: {
				limit: { type: 'integer' },
				seconds: { type: 'integer' },
				remaining: { type: 'integer', nullable: true },
				retryAt: { type: 'string', format: 'date-time', nullable: true },
			},
			required: ['limit', 'seconds', 'remaining', 'retryAt'],
		},
	},
	required: [...turnSchema.required, 'replay', 'resumable', 'previous', 'usage'],
} as const;
