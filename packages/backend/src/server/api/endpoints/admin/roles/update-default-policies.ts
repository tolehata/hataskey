/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { MetaService } from '@/core/MetaService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';

export const meta = {
	tags: ['admin', 'role'],

	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:roles',
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		policies: {
			type: 'object',
			properties: {
				favoriteFolderLimit: { type: 'integer', minimum: 0, maximum: 5 },
				canCreateFavoriteSubfolders: { type: 'boolean' },
				canUseAiUsage: { type: 'boolean' },
				canUseNoteCharm: { type: 'boolean' },
				canAutoRenote: { type: 'boolean' },
				// 旗鯖fork: 通知のメールのため
				emailNotifyMention: { type: 'boolean' },
				emailNotifyReply: { type: 'boolean' },
				emailNotifyQuote: { type: 'boolean' },
				emailNotifyFollow: { type: 'boolean' },
				emailNotifyFollowRequest: { type: 'boolean' },
				emailNotifyGroupInvited: { type: 'boolean' },
				canUseUiC: { type: 'boolean' },
				canUseHatabo: { type: 'boolean' },
				hataboLimit: { type: 'integer', minimum: 0, maximum: 9999 },
				hataboWindow: { type: 'integer', anyOf: [{ type: 'integer', minimum: 60, maximum: 60 }, { type: 'integer', minimum: 3600, maximum: 3600 }, { type: 'integer', minimum: 86400, maximum: 86400 }] },
				autoRenoteMonthlyLimit: { type: 'integer', minimum: 0, maximum: 2147483647 },
			},
			additionalProperties: true,
		},
	},
	required: [
		'policies',
	],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private metaService: MetaService,
		private globalEventService: GlobalEventService,
		private moderationLogService: ModerationLogService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const before = await this.metaService.fetch(true);

			await this.metaService.update({
				policies: ps.policies,
			});

			const after = await this.metaService.fetch(true);

			this.globalEventService.publishInternalEvent('policiesUpdated', after.policies);
			this.moderationLogService.log(me, 'updateServerSettings', {
				before: before.policies,
				after: after.policies,
			});
		});
	}
}
