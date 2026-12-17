/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: ログインに使うコンカレントの連携を始める。パスワードと二要素認証を確かめてから、アプリへの要求を作る。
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
			postUri: { type: 'string', optional: false, nullable: false },
			displayCode: { type: 'string', optional: false, nullable: false },
			exp: { type: 'number', optional: false, nullable: false, description: 'UNIX time in seconds.' },
			pollToken: { type: 'string', optional: false, nullable: false },
		},
	},
	errors: {
		unavailable: concrntSigninErrors.unavailable,
		incorrectPassword: concrntSigninErrors.incorrectPassword,
		incorrectTotp: concrntSigninErrors.incorrectTotp,
		alreadyHasLink: concrntSigninErrors.alreadyHasLink,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		password: { type: 'string' },
		token: { type: 'string', nullable: true },
	},
	required: ['password'],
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
			// 別のアカウントへ変えるには、先に解除する
			if (await service.show(me.id) != null) throw new ApiError(concrntSigninErrors.alreadyHasLink);
			const { postUri, displayCode, exp, pollToken } = await service.start({ purpose: 'link', userId: me.id, startedAt });
			return { postUri, displayCode, exp, pollToken };
		}));
	}
}
