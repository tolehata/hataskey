/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import type { MiMeta, UserProfilesRepository } from '@/models/_.js';
import { RoleService } from '@/core/RoleService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { EmailService } from '@/core/email/EmailService.js';
import { toUnreadDigestSections } from '@/core/email/unread-digest-items.js';
import {
	NOTIFICATION_EMAIL_TYPES,
	allowedNotificationEmailTypes,
	notificationEmailSlot,
	previousNotificationEmailSlot,
} from '@/misc/notification-email-digest.js';
import { bindThis } from '@/decorators.js';
import { QueueLoggerService } from '../QueueLoggerService.js';

const PAGE_SIZE = 100;
const SLOT_KEY_PREFIX = 'notificationEmailDigest:lastSlot:';
// 回の印は 7 日で消える
const SLOT_TTL_SECONDS = 604800;
// 失敗が続いて印の期限が延び続けても、さかのぼるのは 7 日まで
const MAX_LOOKBACK_MS = SLOT_TTL_SECONDS * 1000;
// ワーカーの時計が数秒遅れていると、回の始まりの直前に起きて前の回に解決され、全員が飛ばされる。
// 回の境目の少し先で数えて、始まったばかりの回として扱う
const CLOCK_SKEW_MS = 60_000;

// 回の印を原子的に取る。前の値を返し、前が無ければ空文字、もう slot 以上なら nil
const CLAIM_SLOT_SCRIPT = `
local prev = redis.call('GET', KEYS[1])
if prev and tonumber(prev) >= tonumber(ARGV[1]) then return nil end
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
return prev or ''
`;

// 送信に失敗したとき、印がまだ今回の slot なら、今回使った since に戻す。
// 前の印が無かった人も消さずに since を書くので、次の回はその since からまとめて送り直せる。
// ほかの処理が先に進めていたら触らない。
const RELEASE_SLOT_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
return 1
`;

type DigestTarget = { userId: string; email: string; lang: string | null; emailNotificationTypes: string[] | null };

/**
 * 旗鯖fork: 通知のメールのため。
 * 日本時間の 8・12・20 時に、前の回のあとに届いた未読の通知をまとめて 1 通のメールで送る。
 */
@Injectable()
export class SendNotificationEmailDigestProcessorService {
	constructor(
		@Inject(DI.meta)
		private meta: MiMeta,
		@Inject(DI.redis)
		private redisClient: Redis.Redis,
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,
		private roleService: RoleService,
		private notificationService: NotificationService,
		private emailService: EmailService,
		private queueLoggerService: QueueLoggerService,
	) { }

	@bindThis
	public async process(now: number = Date.now()): Promise<void> {
		if (!this.meta.enableEmail) return;
		// ジョブが遅れて起きても、その時点で最新の回として扱う
		const slot = notificationEmailSlot(now + CLOCK_SKEW_MS);
		let cursor = '';
		let failures = 0;
		while (true) {
			const targets = await this.userProfilesRepository.createQueryBuilder('profile')
				.innerJoin('profile.user', 'user')
				.select('profile.userId', 'userId')
				.addSelect('profile.email', 'email')
				.addSelect('profile.lang', 'lang')
				.addSelect('profile.emailNotificationTypes', 'emailNotificationTypes')
				.where('user.host IS NULL')
				.andWhere('user.isDeleted = false')
				.andWhere('user.isSuspended = false')
				.andWhere('profile.email IS NOT NULL')
				.andWhere('profile.emailVerified = true')
				// ?| は TypeORM の引数と紛れるので、関数の形で書く
				.andWhere('jsonb_exists_any(profile."emailNotificationTypes", CAST(:types AS text[]))', { types: [...NOTIFICATION_EMAIL_TYPES] })
				.andWhere('profile.userId > :cursor', { cursor })
				.orderBy('profile.userId', 'ASC')
				.limit(PAGE_SIZE)
				.getRawMany<DigestTarget>();
			if (targets.length === 0) break;
			for (const target of targets) {
				try {
					await this.sendDigest(target, slot);
				} catch (err) {
					failures++;
					// メールアドレスと投稿の本文はログに残さない。userId・SMTP の応答コード・誤りの名前だけ（文はアドレスを含みうるので残さない）
					this.queueLoggerService.logger.error('Notification email digest failed', { userId: target.userId, code: smtpResponseCode(err), error: errorName(err) });
				}
			}
			cursor = targets[targets.length - 1].userId;
			if (targets.length < PAGE_SIZE) break;
		}
		if (failures > 0) throw new Error(`Notification email digest failed for ${failures} users`);
	}

	private async sendDigest(target: DigestTarget, slot: number): Promise<void> {
		const { userId } = target;
		const types = allowedNotificationEmailTypes(target.emailNotificationTypes ?? [], await this.roleService.getUserPolicies(userId));
		// ロールで使える種類が無ければ何もしない（印も進めない）
		if (types.length === 0) return;

		const key = `${SLOT_KEY_PREFIX}${userId}`;
		// 二重に送らないことを優先し、送る前に印を進める
		const prev = await this.redisClient.eval(CLAIM_SLOT_SCRIPT, 1, key, String(slot), String(SLOT_TTL_SECONDS)) as string | null;
		// もうこの回は済み（やり直しのジョブなど）
		if (prev == null) return;

		// 前の回の送信が失敗して戻した場合は、前の印からまとめて送る（さかのぼるのは 7 日まで）
		const since = prev === '' ? previousNotificationEmailSlot(slot) : Math.max(Number(prev), slot - MAX_LOOKBACK_MS);
		try {
			const notifications = await this.notificationService.getUnreadNotificationsForEmail(userId, { since, until: slot, types });
			const sections = toUnreadDigestSections(notifications, types);
			// 未読が無ければ送らない（印は進めたまま）
			if (sections.length === 0) return;
			await this.emailService.sendTemplateEmailOrThrow(target.email, { kind: 'unread-digest', since, slot, sections }, target.lang);
		} catch (err) {
			// 送れなかったので印を今回の since に戻し、次の回でまとめて送り直す。
			// 戻すのに失敗しても、元の失敗を投げ返す（印が進んだままなら、二重には送らない）
			await this.redisClient.eval(RELEASE_SLOT_SCRIPT, 1, key, String(slot), String(since), String(SLOT_TTL_SECONDS)).catch(() => undefined);
			throw err;
		}
	}
}

/** 例外に SMTP の応答コード（数）があればそれ、無ければ null */
function smtpResponseCode(err: unknown): number | null {
	if (typeof err !== 'object' || err == null) return null;
	const code = (err as { responseCode?: unknown }).responseCode;
	return typeof code === 'number' ? code : null;
}

/** 例外の名前（TypeError など）。Error でなければ null。文（message）はアドレスを含みうるので使わない */
function errorName(err: unknown): string | null {
	return err instanceof Error ? err.name : null;
}
