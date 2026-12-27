/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//import bcrypt from 'bcryptjs';
import * as argon2 from 'argon2';
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DI } from '@/di-symbols.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import type { UserProfilesRepository, UserSecurityKeysRepository } from '@/models/_.js';
import { WebAuthnService } from '@/core/WebAuthnService.js';
import { ApiError } from '@/server/api/error.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { verifyTotp } from '@/core/hata-concrnt-signin/second-factor.js';
import { identityCheckLimit } from '@/server/api/identity-check-limit.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';

/** 旗鯖fork: WebAuthnService.verifyRegistration が、登録を確かめられないときに投げる id */
const REGISTRATION_FAILURE_IDS = [
	'7dbfb66c-9216-4e2b-9c27-cef2ac8efb84', // チャレンジが無い（期限切れ・使用済み）
	'5c1446f8-8ca7-4d31-9f39-656afe9c5d87', // 検証の失敗
	'bb333667-3832-4a80-8bb5-c505be7d710d', // 検証の失敗
];

export const meta = {
	requireCredential: true,

	secure: true,

	// 旗鯖fork: パスワードと確認コードの照合を続けて試せないようにする
	limit: identityCheckLimit,

	errors: {
		incorrectPassword: {
			message: 'Incorrect password.',
			code: 'INCORRECT_PASSWORD',
			id: '0d7ec6d2-e652-443e-a7bf-9ee9a0cd77b0',
		},

		// 旗鯖fork: 確認コードの誤りを、サーバー内部のエラーではなく理由の分かる形で返す
		incorrectTotp: {
			message: 'Incorrect two-factor authentication code.',
			code: 'INCORRECT_TOTP',
			id: '0ed1641a-e649-49ce-b2a6-23218d5eec5d',
		},

		twoFactorNotEnabled: {
			message: '2fa not enabled.',
			code: 'TWO_FACTOR_NOT_ENABLED',
			id: '798d6847-b1ed-4f9c-b1f9-163c42655995',
		},

		// 旗鯖fork: 登録の期限切れ・やり直し・検証の失敗も、サーバー内部のエラーにしない
		registrationFailed: {
			message: 'Failed to register the security key. Please start over.',
			code: 'SECURITY_KEY_REGISTRATION_FAILED',
			id: '83fcecda-b708-426d-b365-910e5f4332cb',
		},
	},

	res: {
		type: 'object',
		nullable: false,
		optional: false,
		properties: {
			id: { type: 'string' },
			name: { type: 'string' },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		password: { type: 'string' },
		token: { type: 'string', nullable: true },
		name: { type: 'string', minLength: 1, maxLength: 30 },
		credential: { type: 'object' },
	},
	required: ['password', 'name', 'credential'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> {
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.userSecurityKeysRepository)
		private userSecurityKeysRepository: UserSecurityKeysRepository,

		private webAuthnService: WebAuthnService,
		private userAuthService: UserAuthService,
		private userEntityService: UserEntityService,
		private globalEventService: GlobalEventService,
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

			const passwordMatched = await argon2.verify(profile.password ?? '', ps.password);
			if (!passwordMatched) {
				throw new ApiError(meta.errors.incorrectPassword);
			}

			if (!profile.twoFactorEnabled) {
				throw new ApiError(meta.errors.twoFactorNotEnabled);
			}

			const keyInfo = await this.webAuthnService.verifyRegistration(me.id, ps.credential).catch((e: unknown) => {
				// 旗鯖fork: Redis の失敗などは、登録の誤りにせず、内部のエラーとして外へ出す
				if (e instanceof IdentifiableError && REGISTRATION_FAILURE_IDS.includes(e.id)) throw new ApiError(meta.errors.registrationFailed);
				throw e;
			});
			const keyId = keyInfo.credentialID;

			await this.userSecurityKeysRepository.insert({
				id: keyId,
				userId: me.id,
				name: ps.name,
				publicKey: Buffer.from(keyInfo.credentialPublicKey).toString('base64url'),
				counter: keyInfo.counter,
				credentialDeviceType: keyInfo.credentialDeviceType,
				credentialBackedUp: keyInfo.credentialBackedUp,
				transports: keyInfo.transports,
			});

			// Publish meUpdated event
			this.globalEventService.publishMainStream(me.id, 'meUpdated', await this.userEntityService.pack(me.id, me, {
				schema: 'MeDetailed',
				includeSecrets: true,
			}));

			return {
				id: keyId,
				name: ps.name,
			};
		});
	}
}
