/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { RegistryApiService } from '@/core/RegistryApiService.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';
import { ApiError } from '../../../error.js';
import { assertHataskNativeRegistryAccess } from './_hatask-planner-access.js';
import { hataskModeratedRecordError, rethrowHataskModerationError } from '@/misc/hatask-moderated-record.js';

export const meta = {
	requireCredential: true,
	kind: 'write:account',
	errors: {
		settingsConflict: {
			message: 'Settings changed or another device is updating them.',
			code: 'SETTINGS_CONFLICT',
			id: '83b97e5e-d48c-4608-92da-78ba28370be6',
		},
		journalConflict: {
			message: 'The journal changed after reading.',
			code: 'HATASK_JOURNAL_CONFLICT',
			id: '294b0b42-2204-44cb-ae07-b44f69af6165',
		},
		hataskRecordModerated: hataskModeratedRecordError,
		hataskPlannerStaleClient: {
			message: 'Hatask planner data changed or migration is complete. Refresh the client.',
			code: 'HATASK_PLANNER_STALE_CLIENT',
			id: 'a21e311f-bf6c-4fa4-93cd-39fb28783fe7',
		},
		hataskPlannerInvalidData: {
			message: 'Hatask planner data could not be verified.',
			code: 'HATASK_PLANNER_INVALID_DATA',
			id: '8960de54-ea52-4ea4-b1f3-18477f35cc69',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		key: { type: 'string', minLength: 1 },
		value: {},
		// 旗鯖fork: 保存済み設定の掃除とテーマ移行の条件付き更新
		expectedBackupUpdatedAt: { type: 'string', maxLength: 40 },
		themeClaim: { type: 'string', minLength: 1, maxLength: 64 },
		expectedJournalRevision: { type: 'string', nullable: true, maxLength: 40 },
		scope: { type: 'array', default: [], items: {
			type: 'string', pattern: /^[a-zA-Z0-9_]+$/.toString().slice(1, -1),
		} },
		domain: { type: 'string', nullable: true },
	},
	required: ['key', 'value', 'scope'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private registryApiService: RegistryApiService,
	) {
		super(meta, paramDef, async (ps, me, accessToken, flashToken) => {
			assertHataskNativeRegistryAccess(ps.scope, flashToken);
			const domain = accessToken ? accessToken.id : (ps.domain ?? null);
			const isHataskPlannerTarget = domain == null && ps.scope.join('/') === 'client/hatask' && [
				'todos', 'folders', 'events', 'templates', 'plannerMigrationShadowV2',
				'__planner_backup_v1_todos', '__planner_backup_v1_folders', '__planner_backup_v1_events', '__planner_backup_v1_templates',
			].includes(ps.key);
			try {
				if (ps.expectedBackupUpdatedAt != null || ps.themeClaim != null) {
					if (domain != null || ps.expectedJournalRevision !== undefined) throw new ApiError(meta.errors.settingsConflict);
					await this.registryApiService.setSettingsItem(me.id, ps.scope, ps.key, ps.value, ps.expectedBackupUpdatedAt, ps.themeClaim);
				} else if (ps.expectedJournalRevision !== undefined) {
					if (domain != null || ps.scope.join('/') !== 'client/hatask' || !['meals', 'moods'].includes(ps.key)) throw new ApiError(meta.errors.journalConflict);
					await this.registryApiService.set(me.id, domain, ps.scope, ps.key, ps.value, ps.expectedJournalRevision);
				} else {
					await this.registryApiService.set(me.id, domain, ps.scope, ps.key, ps.value);
				}
			} catch (error) {
				if (error instanceof IdentifiableError && error.id === meta.errors.settingsConflict.id) throw new ApiError(meta.errors.settingsConflict);
				if (error instanceof IdentifiableError && error.id === meta.errors.journalConflict.id) throw new ApiError(meta.errors.journalConflict);
				if ((error as { driverError?: { constraint?: string } })?.driverError?.constraint === 'hatask_record_moderated') rethrowHataskModerationError(error);
				if (!isHataskPlannerTarget) throw error;
				if (error instanceof IdentifiableError) throw new ApiError(meta.errors.hataskPlannerStaleClient);
				throw new ApiError(meta.errors.hataskPlannerInvalidData);
			}
		});
	}
}
