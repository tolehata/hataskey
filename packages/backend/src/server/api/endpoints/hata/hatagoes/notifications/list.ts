/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork: HataGoes の新しい通知ページ用の一覧。Hatask・Hatady・HataFeed の通知を、既読かどうかを付けて返す。
// 既読の判定は未読件数（unread-count）と同じもの。i/notifications と違って、読み込んだだけでは既読にしない。
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import { NotificationService } from '@/core/NotificationService.js';

const HATAGOES_NOTIFICATION_BRANDS = ['hatask', 'hatady', 'hataFeed'] as const;

export const meta = {
	tags: ['hata', 'notifications'],
	requireCredential: true,
	kind: 'read:notifications',
	limit: { duration: 30000, max: 60 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				notification: { type: 'object', optional: false, nullable: false, ref: 'Notification' },
				isRead: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
		untilId: { type: 'string', format: 'misskey:id' },
		brand: { type: 'string', enum: ['all', ...HATAGOES_NOTIFICATION_BRANDS], default: 'all' },
	},
	required: [],
	additionalProperties: false,
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private notificationEntityService: NotificationEntityService,
		private notificationService: NotificationService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const brand = ps.brand ?? 'all';
			const notifications = await this.notificationService.getNotifications(me.id, {
				untilId: ps.untilId,
				limit: ps.limit ?? 30,
				includeBrands: brand === 'all' ? [...HATAGOES_NOTIFICATION_BRANDS] : [brand],
				includeHataskApp: true,
			});
			const [packed, unread] = await Promise.all([
				this.notificationEntityService.packMany(notifications, me.id),
				this.notificationService.getUnreadNotificationBrands(me.id),
			]);
			return packed.map(notification => ({ notification, isRead: !unread.has(notification.id) }));
		});
	}
}
