/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { RoleEntityService } from '@/core/entities/RoleEntityService.js';
import { RoleService } from '@/core/RoleService.js';

export const meta = {
	tags: ['admin', 'role'],

	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:roles',

	res: {
		type: 'object',
		optional: false, nullable: false,
		ref: 'Role',
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		name: { type: 'string' },
		description: { type: 'string' },
		color: { type: 'string', nullable: true },
		iconUrl: { type: 'string', nullable: true },
		target: { type: 'string', enum: ['manual', 'conditional'] },
		condFormula: { type: 'object' },
		isPublic: { type: 'boolean' },
		isModerator: { type: 'boolean' },
		isAdministrator: { type: 'boolean' },
		isExplorable: { type: 'boolean', default: false }, // optional for backward compatibility
		asBadge: { type: 'boolean' },
		preserveAssignmentOnMoveAccount: { type: 'boolean' },
		canEditMembersByModerator: { type: 'boolean' },
		displayOrder: { type: 'number' },
		policies: {
			type: 'object',
			properties: {
				favoriteFolderLimit: { type: 'object', properties: { value: { type: 'integer', minimum: 0, maximum: 5 }, priority: { type: 'number', default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canCreateFavoriteSubfolders: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'number', default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canUseAiUsage: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'number', default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canUseNoteCharm: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'number', default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canAutoRenote: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				// 旗鯖fork: 通知のメールのため
				emailNotifyMention: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				emailNotifyReply: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				emailNotifyQuote: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				emailNotifyFollow: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				emailNotifyFollowRequest: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				emailNotifyGroupInvited: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canUseUiC: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				canUseHatabo: { type: 'object', properties: { value: { type: 'boolean' }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				hataboLimit: { type: 'object', properties: { value: { type: 'integer', minimum: 0, maximum: 9999 }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				hataboWindow: { type: 'object', properties: { value: { type: 'integer', anyOf: [{ type: 'integer', minimum: 60, maximum: 60 }, { type: 'integer', minimum: 3600, maximum: 3600 }, { type: 'integer', minimum: 86400, maximum: 86400 }] }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
				autoRenoteMonthlyLimit: { type: 'object', properties: { value: { type: 'integer', minimum: 0, maximum: 2147483647 }, priority: { type: 'integer', minimum: 0, maximum: 2, default: 0 }, useDefault: { type: 'boolean', default: false } }, required: ['value'], additionalProperties: true },
			},
			additionalProperties: true,
		},
	},
	required: [
		'name',
		'description',
		'color',
		'iconUrl',
		'target',
		'condFormula',
		'isPublic',
		'isModerator',
		'isAdministrator',
		'asBadge',
		'canEditMembersByModerator',
		'displayOrder',
		'policies',
	],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private roleEntityService: RoleEntityService,
		private roleService: RoleService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const created = await this.roleService.create(ps, me);

			return await this.roleEntityService.pack(created, me);
		});
	}
}
