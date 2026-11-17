/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コントロールパネル「HataGoesのカルーセル」の保存。全体をまるごと置き換える。

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MetaService } from '@/core/MetaService.js';
import { ApiError } from '@/server/api/error.js';
import { hatagoesCarouselProblem, normalizeHatagoesCarousel } from '@/core/hatagoes-carousel.js';
import { hatagoesCarouselConfigSchema } from '@/server/api/endpoints/hata/hatagoes/carousel/_schema.js';

export const meta = {
	tags: ['admin', 'hata'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'write:admin:meta',
	limit: { duration: 60 * 1000, max: 30 },
	errors: {
		invalidCarousel: { message: 'Invalid carousel settings.', code: 'INVALID_HATAGOES_CAROUSEL', id: '6f0c1b7e-3b52-4f4e-9d0a-2c8e5a7d41b3' },
	},
	res: hatagoesCarouselConfigSchema,
} as const;

export const paramDef = { type: 'object', properties: { config: hatagoesCarouselConfigSchema }, required: ['config'], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private metaService: MetaService) {
		super(meta, paramDef, async (ps) => {
			if (hatagoesCarouselProblem(ps.config)) throw new ApiError(meta.errors.invalidCarousel);
			const config = normalizeHatagoesCarousel(ps.config);
			await this.metaService.update({ hatagoesCarousel: config });
			return config;
		});
	}
}
