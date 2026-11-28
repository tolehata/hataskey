/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コントロールパネル「HataGoesのカルーセル」。下書きも含めた設定をそのまま返す。

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MetaService } from '@/core/MetaService.js';
import { normalizeHatagoesCarousel } from '@/core/hatagoes-carousel.js';
import { hatagoesCarouselConfigResSchema } from '@/server/api/endpoints/hata/hatagoes/carousel/_schema.js';

export const meta = {
	tags: ['admin', 'hata'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'read:admin:meta',
	res: hatagoesCarouselConfigResSchema,
} as const;

export const paramDef = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private metaService: MetaService) {
		super(meta, paramDef, async () => normalizeHatagoesCarousel((await this.metaService.fetch(true)).hatagoesCarousel));
	}
}
