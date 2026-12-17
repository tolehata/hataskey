/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//import bcrypt from 'bcryptjs';
import * as argon2 from 'argon2';
import { Inject, Injectable } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { PasswordResetRequestsRepository } from '@/models/_.js';
import { MiPasswordResetRequest } from '@/models/PasswordResetRequest.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import { HataConcrntSigninService } from '@/core/HataConcrntSigninService.js';

export const meta = {
	tags: ['reset password'],

	requireCredential: false,

	description: 'Complete the password reset that was previously requested.',

	// 旗鯖fork: コンカレントでのログインの連携も外したかを答える（画面で知らせるため。上流は 204 で、前からのアプリは本文を見ない）
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			concrntSigninUnlinked: { type: 'boolean', optional: false, nullable: false },
		},
	},

	errors: {

	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		token: { type: 'string' },
		password: { type: 'string' },
	},
	required: ['token', 'password'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.passwordResetRequestsRepository)
		private passwordResetRequestsRepository: PasswordResetRequestsRepository,

		@Inject(DI.db)
		private db: DataSource,

		private idService: IdService,
		private hataConcrntSigninService: HataConcrntSigninService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const req = await this.passwordResetRequestsRepository.findOneByOrFail({
				token: ps.token,
			});

			// 発行してから30分以上経過していたら無効
			if (Date.now() - this.idService.parse(req.id).date.getTime() > 1000 * 60 * 30) {
				throw new Error(); // TODO
			}

			// Generate hash of password
			//const salt = await bcrypt.genSalt(8);
			const hash = await argon2.hash(ps.password);

			// 旗鯖fork: アカウントを取り戻す操作なので、コンカレントでのログインの連携も外す。
			// 「パスワードは変わったのに、連携が残っている」が起きないよう 1 つの取引にし、どれかに失敗したら全部戻して、同じリンクでやり直せるようにする
			const concrntSigninUnlinked = await this.db.transaction(async manager => {
				await manager.getRepository(MiUserProfile).update(req.userId, {
					password: hash,
				});
				await manager.getRepository(MiPasswordResetRequest).delete(req.id);
				return await this.hataConcrntSigninService.unlinkInTransaction(manager, req.userId);
			});

			// 旗鯖fork: 取引が確定する直前に、前のパスワードで始められた連携の確認も無効にする。印は取引の中でも置いているので、失敗しても戻さない
			await this.hataConcrntSigninService.markUnlinked(req.userId).catch(() => {});

			return { concrntSigninUnlinked };
		});
	}
}
