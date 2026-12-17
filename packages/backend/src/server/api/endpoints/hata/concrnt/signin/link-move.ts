/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 別のアカウントか申請と連携しているコンカレントのアカウントを、自分の連携に変える。パスワードは link-start で確かめている。
 */

import { Injectable } from '@nestjs/common';
import { HataConcrntSigninNotificationService } from '@/core/HataConcrntSigninNotificationService.js';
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
			status: { type: 'string', optional: false, nullable: false, enum: ['linked'] },
		},
	},
	errors: {
		unavailable: concrntSigninErrors.unavailable,
		proofExpired: concrntSigninErrors.proofExpired,
		moveForbidden: concrntSigninErrors.moveForbidden,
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
	constructor(service: HataConcrntSigninService, notificationService: HataConcrntSigninNotificationService) {
		super(meta, paramDef, async (ps, me) => await runConcrntSigninApi(async () => {
			assertCanLink(service, me);
			// 使い終える前に持ち主を見る。ほかの人が試しても、本人の券は残る
			const found = await service.proofs.read('move', ps.proofToken);
			if (found?.userId !== me.id) throw new ApiError(concrntSigninErrors.proofExpired);
			// パスワードを聞かないので、券を受け取ったあとに連携を解除していたら使わせない
			if (await service.isInvalidatedByUnlink(me.id, found.startedAt)) throw new ApiError(concrntSigninErrors.proofExpired);
			const proof = await service.proofs.consume('move', ps.proofToken);
			if (proof?.userId !== me.id) throw new ApiError(concrntSigninErrors.proofExpired);
			const former = await service.move(me.id, { ccid: proof.ccid, name: proof.name, domain: proof.domain }, proof.startedAt);
			// 移し終えてから、連携を失った人に知らせる。投げない約束なので、終わるのも待たない
			if (former != null) void notificationService.notifyMoved(former);
			return { status: 'linked' };
		}));
	}
}
