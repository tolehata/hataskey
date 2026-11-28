/*
 * 旗鯖fork: 発表済みの地震情報(code 551)の直近履歴を返す。
 *   データ出典: 気象庁 / P2P地震情報(P2PQuake)。サーバーが代理取得＋短時間キャッシュして配る。
 */
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { EarthquakeService, EarthquakeSourceUnavailableError } from '@/core/EarthquakeService.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	res: {
		type: 'array',
		optional: false, nullable: false,
		items: { type: 'object', optional: false, nullable: false },
	},
	errors: {
		sourceUnavailable: {
			message: 'Could not fetch earthquake information from the source.',
			code: 'EARTHQUAKE_SOURCE_UNAVAILABLE',
			id: '752017fb-0cba-43b6-9acd-5739a2b13b71',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private earthquakeService: EarthquakeService,
	) {
		super(meta, paramDef, async (ps) => {
			try {
				return await this.earthquakeService.getRecent(ps.limit) as Record<string, unknown>[];
			} catch (err) {
				if (err instanceof EarthquakeSourceUnavailableError) throw new ApiError(meta.errors.sourceUnavailable);
				throw err;
			}
		});
	}
}
