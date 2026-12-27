/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//import bcrypt from 'bcryptjs';
import * as argon2 from 'argon2';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { accountRecoveryLimit } from '@/server/api/identity-check-limit.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	requireCredential: true,

	secure: true,

	// 旗鯖fork: パスワードと確認コードの照合を続けて試せないようにする。ほかの本人確認とは枠を分ける
	limit: accountRecoveryLimit,

	// 旗鯖fork: 本人確認の誤りを、サーバー内部のエラーではなく理由の分かる形で返す
	errors: {
		incorrectPassword: {
			message: 'Incorrect password.',
			code: 'INCORRECT_PASSWORD',
			id: 'daa9a83a-5a57-4e57-bf4e-e1908a25623c',
		},

		incorrectTotp: {
			message: 'Incorrect two-factor authentication code.',
			code: 'INCORRECT_TOTP',
			id: '2579db8d-b139-463b-9bc9-a426af0ab4df',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		currentPassword: { type: 'string' },
		newPassword: { type: 'string', minLength: 1 },
		token: { type: 'string', nullable: true },
	},
	required: ['currentPassword', 'newPassword'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private userAuthService: UserAuthService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const token = ps.token;
			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			if (profile.twoFactorEnabled) {
				// 旗鯖fork: 照合の途中の Redis・DB の失敗は、コード違いにせず、内部のエラーとして外へ出す
				if (token == null || !await verifyTotp(this.userAuthService, profile, token)) {
					throw new ApiError(meta.errors.incorrectTotp);
				}
			}

			const passwordMatched = await argon2.verify(profile.password!, ps.currentPassword);

			if (!passwordMatched) {
				throw new ApiError(meta.errors.incorrectPassword);
			}

			// Generate hash of password
			//const salt = await bcrypt.genSalt(8);
			const hash = await argon2.hash(ps.newPassword);

			await this.userProfilesRepository.update(me.id, {
				password: hash,
			});
		});
	}
}
