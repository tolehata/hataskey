/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: ログインに使うコンカレントの連携を解除する。許可が切のときも動く。
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { UserProfilesRepository } from '@/models/_.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { UserAuthService } from '@/core/UserAuthService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { assertOwner, concrntSigninErrors, concrntSigninWriteLimit, runConcrntSigninApi } from './_shared.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない
	secure: true,
	kind: 'write:account',
	limit: concrntSigninWriteLimit,
	errors: {
		incorrectPassword: concrntSigninErrors.incorrectPassword,
		incorrectTotp: concrntSigninErrors.incorrectTotp,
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
			await assertOwner(userProfilesRepository, userAuthService, me.id, ps);
			await service.unlink(me.id);
		}));
	}
}
