// SPDX-License-Identifier: AGPL-3.0-only

const scope = { type: 'string', enum: ['partial', 'full'] } as const;
export const aiUsageParam = {
	type: 'object', nullable: true, additionalProperties: false,
	properties: {
		text: scope,
		offset: { type: 'integer', minimum: 0 },
		append: { type: 'boolean' },
		images: {
			type: 'array', maxItems: 16,
			items: {
				type: 'object', additionalProperties: false,
				properties: { fileId: { type: 'string', format: 'misskey:id' }, scope },
				required: ['fileId', 'scope'],
			},
		},
	},
} as const;

export const packedAiUsage = {
	type: 'object', optional: true, nullable: false,
	properties: {
		text: { ...scope, optional: true, nullable: false },
		offset: { type: 'number', optional: true, nullable: false },
		append: { type: 'boolean', optional: true, nullable: false },
		images: {
			type: 'array', optional: true, nullable: false,
			items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					fileId: { type: 'string', format: 'id', optional: false, nullable: false },
					scope: { ...scope, optional: false, nullable: false },
				},
			},
		},
	},
} as const;
