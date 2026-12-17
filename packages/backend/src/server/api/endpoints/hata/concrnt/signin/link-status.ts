/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: link-start の結果を受け取り、承認した ID を返す。ここでは何も書かない。
 * QR と絵文字は、のぞき見たほかの人も先に承認できる。だれの ID かを本人が見て link-confirm を呼ぶまで、連携しない。
 * 2 分の間は、呼び直しても同じ答えになる。
 */

import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { assertCanLink, concrntSigninErrors, runConcrntSigninApi } from './_shared.js';

const verified = {
	proofToken: { type: 'string', optional: false, nullable: false },
	proofExpiresAt: { type: 'number', optional: false, nullable: false, description: 'UNIX time in seconds.' },
	ccid: { type: 'string', optional: false, nullable: false },
	name: { type: 'string', optional: false, nullable: true },
	domain: { type: 'string', optional: false, nullable: true },
} as const;

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	// 外のアプリのトークンからは呼べない
	secure: true,
	kind: 'write:account',
	limit: { duration: 60000, max: 240 },
	res: {
		optional: false, nullable: false,
		oneOf: [{
			type: 'object', optional: false, nullable: false,
			properties: {
				status: { type: 'string', optional: false, nullable: false, enum: ['pending', 'denied', 'linked'] },
			},
		}, {
			type: 'object', optional: false, nullable: false,
			properties: {
				status: { type: 'string', optional: false, nullable: false, enum: ['taken'] },
				movable: { type: 'boolean', optional: false, nullable: false, enum: [false] },
			},
		}, {
			type: 'object', optional: false, nullable: false,
			properties: {
				status: { type: 'string', optional: false, nullable: false, enum: ['taken'] },
				movable: { type: 'boolean', optional: false, nullable: false, enum: [true] },
				...verified,
			},
		}, {
			type: 'object', optional: false, nullable: false,
			properties: {
				status: { type: 'string', optional: false, nullable: false, enum: ['confirm'] },
				...verified,
			},
		}],
	},
	errors: {
		unavailable: concrntSigninErrors.unavailable,
		requestExpired: concrntSigninErrors.requestExpired,
		alreadyHasLink: concrntSigninErrors.alreadyHasLink,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { pollToken: { type: 'string' } },
	required: ['pollToken'],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(service: HataConcrntSigninService) {
		super(meta, paramDef, async (ps, me) => await runConcrntSigninApi(async () => {
			assertCanLink(service, me);
			// 始めた人でないとき、始めたあとに連携を解除していたときは、ここで断られる
			const delivery = await service.poll(ps.pollToken, { purpose: 'link', userId: me.id });
			if (delivery == null) return { status: 'pending' };
			if (delivery.status === 'denied') return { status: 'denied' };
			const { context, identity: { ccid, name, domain } } = delivery;
			if (context.purpose !== 'link') throw new ApiError(concrntSigninErrors.requestExpired);

			const proof = { ccid, name, domain, userId: me.id, startedAt: context.startedAt };
			const found = await service.checkLink(me.id, ccid);
			if (found === 'linked') return { status: 'linked' };
			if (found === 'free') {
				// move の引換券とは違う値にする。待つ間に連携済みになっても、この値で move を呼べないように
				const token = createHash('sha256').update('hata-concrnt-link:' + delivery.proofToken).digest('base64url');
				const { proofToken, expiresAt } = await service.proofs.issue('link', proof, token);
				return { status: 'confirm', proofToken, proofExpiresAt: expiresAt, ccid, name, domain };
			}

			// 連携先が凍結中なら、ID も引換券も返さない
			if (!await service.canMove(ccid, me.id)) return { status: 'taken', movable: false };
			const { proofToken, expiresAt } = await service.proofs.issue('move', proof, delivery.proofToken);
			return { status: 'taken', movable: true, proofToken, proofExpiresAt: expiresAt, ccid, name, domain };
		}));
	}
}
