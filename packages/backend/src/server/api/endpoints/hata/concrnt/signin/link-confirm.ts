/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: link-status が返した ID を本人が見て「連携する」を押したときに連携する。パスワードは link-start で確かめている。
 * 待つ間にほかの人か申請と連携されていたら taken と答えるだけで、移さない。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { assertCanLink, concrntSigninErrors, concrntSigninWriteLimit, runConcrntSigninApi } from './_shared.js';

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
		proofExpired: concrntSigninErrors.proofExpired,
		alreadyHasLink: concrntSigninErrors.alreadyHasLink,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { proofToken: { type: 'string' } },
	required: ['proofToken'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntSigninService) {
		super(meta, paramDef, async (ps, me) => await runConcrntSigninApi(async () => {
			assertCanLink(service, me);
			// 使い終える前に持ち主を見る。ほかの人が試しても、本人の券は残る
			const found = await service.proofs.read('link', ps.proofToken);
			if (found?.userId !== me.id) throw new ApiError(concrntSigninErrors.proofExpired);
			// パスワードを聞かないので、券を受け取ったあとに連携を解除していたら使わせない
			if (await service.isInvalidatedByUnlink(me.id, found.startedAt)) throw new ApiError(concrntSigninErrors.proofExpired);
			const proof = await service.proofs.consume('link', ps.proofToken);
			if (proof?.userId !== me.id) throw new ApiError(concrntSigninErrors.proofExpired);
			return { status: await service.link(me.id, { ccid: proof.ccid, name: proof.name, domain: proof.domain }, proof.startedAt) };
		}));
	}
}
