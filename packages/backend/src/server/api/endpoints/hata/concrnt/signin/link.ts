/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: ログインの画面などで確認を済ませた引換券（identity）で連携する。
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { assertCanLink, assertOwner, concrntSigninErrors, concrntSigninWriteLimit, runConcrntSigninApi } from './_shared.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない
	secure: true,
	kind: 'write:account',
	limit: concrntSigninWriteLimit,
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			status: { type: 'string', optional: false, nullable: false, enum: ['linked', 'taken'] },
		},
	},
	errors: {
		unavailable: concrntSigninErrors.unavailable,
		incorrectPassword: concrntSigninErrors.incorrectPassword,
		incorrectTotp: concrntSigninErrors.incorrectTotp,
		proofExpired: concrntSigninErrors.proofExpired,
		alreadyHasLink: concrntSigninErrors.alreadyHasLink,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		password: { type: 'string' },
		token: { type: 'string', nullable: true },
		proofToken: { type: 'string' },
	},
	required: ['password', 'proofToken'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.userProfilesRepository)
		userProfilesRepository: UserProfilesRepository,

		userAuthService: UserAuthService,
		service: HataConcrntSigninService,
	) {
		super(meta, paramDef, async (ps, me) => await runConcrntSigninApi(async () => {
			assertCanLink(service, me);
			const startedAt = Date.now();
			await assertOwner(userProfilesRepository, userAuthService, me.id, ps);
			const identity = await service.proofs.read('identity', ps.proofToken);
			if (identity == null) throw new ApiError(concrntSigninErrors.proofExpired);
			const status = await service.link(me.id, identity, startedAt);
			// 連携はもう書けているので、券を消せなくても失敗にしない。残った券は期限で消え、二重の使用は一意制約が止める
			if (status === 'linked') await service.proofs.consume('identity', ps.proofToken).catch(() => {});
			return { status };
		}));
	}
}
