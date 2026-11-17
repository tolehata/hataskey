/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataGoes の「今日の窓」に出すスライド。下書き・期間外・見せる人の外はここで落とす。

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MetaService } from '@/core/MetaService.js';
import { IdService } from '@/core/IdService.js';
import { normalizeHatagoesCarousel, visibleHatagoesCarousel } from '@/core/hatagoes-carousel.js';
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
	) {
		super(meta, paramDef, async (_ps, me) => {
			const config = normalizeHatagoesCarousel((await this.metaService.fetch()).hatagoesCarousel);
			return visibleHatagoesCarousel(config, new Date(), this.idService.parse(me.id).date);
		});
	}
}
