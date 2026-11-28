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
import { hatagoesCarouselConfigResSchema, hatagoesCarouselConfigSchema } from '@/server/api/endpoints/hata/hatagoes/carousel/_schema.js';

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
	res: hatagoesCarouselConfigResSchema,
} as const;

export const paramDef = { type: 'object', properties: { config: hatagoesCarouselConfigSchema }, required: ['config'], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private metaService: MetaService) {
		super(meta, paramDef, async (ps) => {
			// 旗鯖fork: 段階④。Apps のカルーセルと支援の欄は省略でき、省略したときは今の値を残す。
			const current = normalizeHatagoesCarousel((await this.metaService.fetch(true)).hatagoesCarousel);
			// 旗鯖fork(2026-11-29): 選んだ人たち（userIds）も省略でき、省略したときは「誰も選んでいない」
			const merged = { ...ps.config, slides: ps.config.slides.map(slide => ({ ...slide, userIds: slide.userIds ?? [] })), apps: ps.config.apps ?? current.apps, support: ps.config.support ?? current.support };
			if (hatagoesCarouselProblem(merged)) throw new ApiError(meta.errors.invalidCarousel);
			const config = normalizeHatagoesCarousel(merged);
			await this.metaService.update({ hatagoesCarousel: config });
			return config;
		});
	}
}
