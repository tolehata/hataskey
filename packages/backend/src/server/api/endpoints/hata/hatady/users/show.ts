/*
 * 旗鯖fork(1c): Hatady のユーザープロフィールを取得する。
 *   対象ユーザーの packed user + 学習統計 + 得意/苦手/興味 + 本棚 + フォロー状態。
 *   userId 省略時は自分のプロフィール。
 */
import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { HATADY_RATE_LIMITS } from '@/misc/hatady-rate-limit.js';
import { ApiError } from '@/server/api/error.js';
import type { UsersRepository } from '@/models/_.js';
import { HatadyService } from '@/core/HatadyService.js';
import { HatadyActivityService } from '@/core/HatadyActivityService.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import { HatadyEntityService } from '@/core/entities/HatadyEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DI } from '@/di-symbols.js';

export const meta = {
	tags: ['hata'],
	requireCredential: true,
	kind: 'read:account',
	limit: HATADY_RATE_LIMITS.heavyRead,
	res: { type: 'object', optional: false, nullable: false },
	errors: {
		noSuchUser: {
			message: 'No such user.',
			code: 'NO_SUCH_USER',
			id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		userId: { type: 'string', format: 'misskey:id', nullable: true },
		// 旗鯖fork: 連続日数をユーザーのローカル日付で数えるためのオフセット(分。JST は -540)。
		tzOffset: { type: 'integer', minimum: -840, maximum: 840, default: 0 },
	},
	required: [],
} as const;

// 旗鯖fork: 最近の記録（ユーザーのローカルで今日までの 7 日分）を 1 回の応答に入れる上限。続きは hata/hatady/activities で取れる。
const RECENT_ACTIVITIES_LIMIT = 300;
const RECENT_ACTIVITIES_PAGE = 100;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private hatadyService: HatadyService,
		private hatadyEntityService: HatadyEntityService,
		private userEntityService: UserEntityService,
		private activities: HatadyActivityService,
		private media: HatadyMediaService,
	) {
		super(meta, paramDef, async (ps, me, token, flashToken) => {
			const targetId = ps.userId ?? me.id;
			// 旗鯖fork: スタッフの確認として見せるのは本人のログインだけ。アプリと Play のトークンでは、ふつうの利用者と同じ範囲にする
			const staffAccess = token == null && flashToken == null && await this.hatadyService.canModerate(me.id);
			const user = await this.usersRepository.findOneBy({ id: targetId });
			if (user == null) throw new ApiError(meta.errors.noSuchUser);
			// 旗鯖fork: ブロックの関係にある相手と、凍結・削除した利用者のプロフィールは、本人とスタッフのほかには見せない
			if (targetId !== me.id && !staffAccess && (user.isSuspended || user.isDeleted || await this.hatadyService.isBlockedEitherDirection(me.id, targetId))) throw new ApiError(meta.errors.noSuchUser);

			const [packedUser, aggregates, books, logs] = await Promise.all([
				this.userEntityService.pack(user, me, { schema: 'UserDetailed' }),
				this.hatadyService.getProfileAggregates(targetId, me.id, ps.tzOffset, staffAccess),
				this.hatadyService.getUserBooks(targetId, 60, me.id, staffAccess),
				this.hatadyService.getUserLogs(targetId, me.id, 30, staffAccess),
			]);

			const recentActivities: Record<string, unknown>[] = [];
			const localNow = new Date(Date.now() - ps.tzOffset * 60000);
			const sinceDate = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate() - 6) + ps.tzOffset * 60000;
			const untilDate = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate() + 1) + ps.tzOffset * 60000 - 1;
			const scope = staffAccess ? 'all' : targetId === me.id ? 'mine' : aggregates.isFollowing ? 'following' : 'recent';
			let cursor: string | undefined;
			do {
				const page = await this.activities.list(me, { scope, userId: targetId, sinceDate, untilDate, cursor, limit: Math.min(RECENT_ACTIVITIES_PAGE, RECENT_ACTIVITIES_LIMIT - recentActivities.length) });
				recentActivities.push(...page.items); cursor = page.nextCursor ?? undefined;
			} while (cursor && recentActivities.length < RECENT_ACTIVITIES_LIMIT);
			const mediaWorks = await this.media.listWorks(me.id, targetId, { limit: 60, staffAccess });
			return {
				user: packedUser,
				...aggregates,
				activities: recentActivities,
				mediaWorks: await this.media.packWorks(mediaWorks, me.id, staffAccess),
				// 旗鯖fork(セキュリティ): しおりの自由記述メモが他人のプロフィールから漏れないよう、
				//   自分が所有する本にだけしおりを付ける(自分のプロフィールでは従来どおり全冊に付く)。
				books: await this.hatadyEntityService.packBooks(books, staffAccess ? null : me.id),
				logs: await this.hatadyEntityService.packLogs(logs, me, staffAccess),
			};
		});
	}
}
