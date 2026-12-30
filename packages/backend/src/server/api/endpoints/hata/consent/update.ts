/*
 * SPDX-FileCopyrightText: Tolehata
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { RoleService } from '@/core/RoleService.js';
import { HataTermsError, HataTermsService } from '@/core/HataTermsService.js';
import { HATABO_CONSENT, hataboErrors } from '@/core/hatabo.js';
import ms from 'ms';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import type { UserProfilesRepository } from '@/models/_.js';

export const meta = {
	tags: ['hata'],

	requireCredential: true,

	// 旗鯖fork: 法的同意フラグの改ざん防止のため secure: true を必須化
	// (3rd party トークン経由での書き換えを拒否し、Web セッション本人のみ通過)
	secure: true,

	kind: 'write:account',

	limit: {
		duration: ms('1hour'),
		max: 60,
		minInterval: ms('1sec'),
	},

	errors: {
		hataboForbidden: hataboErrors.forbidden,
		hataboConsentRequired: hataboErrors.consent,
		termsChanged: {
			message: 'The terms have been updated.',
			code: 'TERMS_CHANGED',
			id: 'e35e29f5-df13-405c-8527-a8e7def056ab',
		},
	},

	res: {
		type: 'object',
		nullable: false, optional: false,
		properties: {
			ok: { type: 'boolean', nullable: false, optional: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		type: {
			type: 'string',
			enum: ['externalTl', 'customFont', 'mascot', 'noteCharm', 'towerMaterial', 'hatabo'],
		},
		version: { type: 'string', maxLength: 32 },
		agree: { type: 'boolean' },
	},
	required: ['type', 'agree'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,
		private roleService: RoleService,
		private hataTermsService: HataTermsService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const now = new Date();

			if (ps.type === 'hatabo') {
				if (!(await this.roleService.getUserPolicies(me.id)).canUseHatabo) throw new ApiError(hataboErrors.forbidden);
				if (!ps.agree || ps.version !== HATABO_CONSENT) throw new ApiError(hataboErrors.consent);
				// 同意済みの同じ版は二重送信でも更新しない。旧版・版未記録は本人の同意時に更新する。
				await this.userProfilesRepository.update([
					{ userId: me.id, hataConsentHataboDate: IsNull() },
					{ userId: me.id, hataConsentHataboVersion: IsNull() },
					{ userId: me.id, hataConsentHataboVersion: Not(HATABO_CONSENT) },
				], {
					hataConsentHataboDate: now,
					hataConsentHataboVersion: HATABO_CONSENT,
				});
			} else if (ps.type === 'externalTl') {
				await this.userProfilesRepository.update(me.id, {
					hataConsentExternalTl: ps.agree,
					hataConsentExternalTlDate: ps.agree ? now : null,
				});
			} else if (ps.type === 'customFont') {
				await this.userProfilesRepository.update(me.id, {
					hataConsentCustomFont: ps.agree,
					hataConsentCustomFontDate: ps.agree ? now : null,
				});
			} else if (ps.type === 'mascot') {
				await this.userProfilesRepository.update(me.id, {
					hataConsentMascot: ps.agree,
					hataConsentMascotDate: ps.agree ? now : null,
				});
			} else {
				// ここに来るのは、管理者が文章を編集できる noteCharm と towerMaterial（type は paramDef の enum で確かめ済み）
				if (!ps.agree) {
					await this.hataTermsService.revoke(me.id, ps.type);
				} else {
					// 版を送らないのは、文章を編集できるようになる前の画面。初期の文章（版 0）への同意として扱う
					const version = ps.version ?? '0';
					try {
						await this.hataTermsService.agree(me.id, ps.type, /^\d{1,9}$/.test(version) ? Number(version) : -1);
					} catch (err) {
						if (err instanceof HataTermsError && err.reason === 'changed') throw new ApiError(meta.errors.termsChanged);
						throw err;
					}
				}
			}

			return { ok: true };
		});
	}
}
