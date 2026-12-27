/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//import bcrypt from 'bcryptjs';
import * as argon2 from 'argon2';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { UsersRepository, UserProfilesRepository } from '@/models/_.js';
import { generateNativeUserToken } from '@/misc/token.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { DI } from '@/di-symbols.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { accountRecoveryLimit } from '@/server/api/identity-check-limit.js';
import { ApiError } from '../../error.js';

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
			id: 'ab2afd5f-9cde-4cb1-af12-47b659cae950',
		},

		incorrectTotp: {
			message: 'Incorrect two-factor authentication code.',
			code: 'INCORRECT_TOTP',
			id: '81441492-1025-4a71-a15b-21652ca76ba1',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		password: { type: 'string' },
		token: { type: 'string', nullable: true },
	},
	required: ['password'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private userAuthService: UserAuthService,
		private globalEventService: GlobalEventService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const token = ps.token;
			const freshUser = await this.usersRepository.findOneByOrFail({ id: me.id });
			const oldToken = freshUser.token!;

			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: me.id });

			// 旗鯖fork: 二段階認証が有効なら、確認コードも求める(i/change-password・i/delete-account と同じ)。
			// 照合の途中の Redis・DB の失敗は、コード違いにせず、内部のエラーとして外へ出す
			if (profile.twoFactorEnabled) {
				if (token == null || !await verifyTotp(this.userAuthService, profile, token)) {
					throw new ApiError(meta.errors.incorrectTotp);
				}
			}

			// Compare password
			const same = await argon2.verify(profile.password!, ps.password);

			if (!same) {
				throw new ApiError(meta.errors.incorrectPassword);
			}

			const newToken = generateNativeUserToken();

			await this.usersRepository.update(me.id, {
				token: newToken,
			});

			// Publish event
			// 旗鯖fork: 内部の知らせで古いトークンのストリームが止まるので、画面への知らせを先に送る
			this.globalEventService.publishMainStream(me.id, 'myTokenRegenerated');
			this.globalEventService.publishInternalEvent('userTokenRegenerated', { id: me.id, oldToken, newToken });
		});
	}
}
