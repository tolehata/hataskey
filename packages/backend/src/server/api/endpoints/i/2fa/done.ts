/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as OTPAuth from 'otpauth';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	requireCredential: true,

	secure: true,

	// 旗鯖fork: 利用者の誤りを、サーバー内部のエラーではなく理由の分かる形で返す
	errors: {
		setupNotInProgress: {
			message: 'Two-factor authentication setup is not in progress. Please start over.',
			code: 'TWO_FACTOR_SETUP_NOT_IN_PROGRESS',
			id: '9600923c-40cf-42f1-bf89-8865db385656',
		},

		incorrectTotp: {
			message: 'Incorrect two-factor authentication code.',
			code: 'INCORRECT_TOTP',
			id: '5997d16b-e5a4-43cb-96cd-7eb63dab740b',
		},
	},

	res: {
		type: 'object',
		properties: {
			backupCodes: {
				type: 'array',
				optional: false,
				items: {
					type: 'string',
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		token: { type: 'string' },
	},
	required: ['token'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private userEntityService: UserEntityService,
		private globalEventService: GlobalEventService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const token = ps.token.replace(/\s/g, '');

			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			if (profile.twoFactorTempSecret == null) {
				throw new ApiError(meta.errors.setupNotInProgress);
			}

			const delta = OTPAuth.TOTP.validate({
				secret: OTPAuth.Secret.fromBase32(profile.twoFactorTempSecret),
				digits: 6,
				token,
				window: 5,
			});

			if (delta === null) {
				throw new ApiError(meta.errors.incorrectTotp);
			}

			const backupCodes = Array.from({ length: 5 }, () => new OTPAuth.Secret().base32);

			// 旗鯖fork: 一時の秘密は 1 回で使い切る。照合したものが残っているときだけ書き、同時の実行も 1 件だけ通す
			const result = await this.userProfilesRepository.update({
				userId: me.id,
				twoFactorTempSecret: profile.twoFactorTempSecret,
			}, {
				twoFactorSecret: profile.twoFactorTempSecret,
				twoFactorTempSecret: null,
				twoFactorBackupSecret: backupCodes,
				twoFactorEnabled: true,
			});

			if (result.affected !== 1) {
				throw new ApiError(meta.errors.setupNotInProgress);
			}

			// Publish meUpdated event
			this.globalEventService.publishMainStream(me.id, 'meUpdated', await this.userEntityService.pack(me.id, me, {
				schema: 'MeDetailed',
				includeSecrets: true,
			}));

			return {
				backupCodes: backupCodes,
			};
		});
	}
}
