/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の「今日の窓」に出すスライド。下書き・期間外・見せる人の外はここで落とす。

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import type { UsersRepository } from '@/models/_.js';
import { MetaService } from '@/core/MetaService.js';
import { IdService } from '@/core/IdService.js';
import { hatagoesCarouselNeedsSupporter, normalizeHatagoesCarousel, visibleHatagoesCarousel } from '@/core/hatagoes-carousel.js';
import { hatagoesCarouselPublicSchema } from './_schema.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	res: hatagoesCarouselPublicSchema,
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private metaService: MetaService,
		private idService: IdService,
		@Inject(DI.usersRepository) private usersRepository: UsersRepository,
	) {
		super(meta, paramDef, async (_ps, me) => {
			const config = normalizeHatagoesCarousel((await this.metaService.fetch()).hatagoesCarousel);
			// 旗鯖fork(2026-11-29): 支援者かどうかで出し分けるスライドがあるときだけ、いまの登録を調べる
			// （ログイン中の利用者の情報は、支援者に登録・解除した直後は前のままのことがある）
			const isSupporter = hatagoesCarouselNeedsSupporter(config)
				? (await this.usersRepository.findOne({ where: { id: me.id }, select: { id: true, hataskSupporter: true } }))?.hataskSupporter === true
				: false;
			return visibleHatagoesCarousel(config, new Date(), this.idService.parse(me.id).date, { id: me.id, isSupporter });
		});
	}
}
