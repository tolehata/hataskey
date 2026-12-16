/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MiHataUiCLayout } from '@/models/Hatabo.js';
import { ApiError } from '@/server/api/error.js';
import type { RoleService } from '@/core/RoleService.js';
import type { EntityManager } from 'typeorm';

const item = {
	type: 'object',
	properties: {
		id: { type: 'string', pattern: '^[a-zA-Z0-9._:-]{1,100}$' },
		visible: { type: 'boolean' },
		pinned: { type: 'boolean' },
		name: { type: 'string', maxLength: 80 },
		withRenotes: { type: 'boolean' },
		withReplies: { type: 'boolean' },
		onlyFiles: { type: 'boolean' },
		withSensitive: { type: 'boolean' },
		formTop: { type: 'boolean' },
		hideBots: { type: 'boolean' },
		localOnly: { type: 'boolean' },
	},
	required: ['id', 'visible', 'pinned'],
	additionalProperties: false,
} as const;

export const layoutSchema = {
	type: 'object',
	properties: {
		menu: { type: 'array', maxItems: 256, items: item },
		timelines: { type: 'array', minItems: 1, maxItems: 128, items: item },
		threads: { type: 'array', maxItems: 500, items: item },
		showWidgets: { type: 'boolean' },
		showProgress: { type: 'boolean' },
		showExamples: { type: 'boolean' },
		motion: { type: 'boolean' },
	},
	required: ['menu', 'timelines', 'threads', 'showWidgets', 'showProgress', 'showExamples', 'motion'],
	additionalProperties: false,
} as const;

export const layoutErrors = {
	forbidden: { id: 'e6216413-e821-45ea-b3bc-cf7ed93f52fb', code: 'UI_C_FORBIDDEN', message: 'This role cannot use UI C.', kind: 'permission' },
	conflict: { id: '83957edb-b7ab-40bd-847d-80d59db61836', code: 'UI_C_CONFLICT', message: 'The layout has changed.' },
	invalid: { id: '891e9778-ce8b-4694-b9a1-857576aea224', code: 'UI_C_LAYOUT_INVALID', message: 'The layout is invalid.' },
} as const;

export async function loadLayout(roles: RoleService, manager: EntityManager, userId: string) {
	if (!(await roles.getUserPolicies(userId)).canUseUiC) throw new ApiError(layoutErrors.forbidden);
	return manager.findOneBy(MiHataUiCLayout, { userId });
}
