/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork: HataGoes の通知ページの「すべて既読」。選んだアプリ（または3アプリぜんぶ）の未読だけを既読にする。
// notifications/mark-all-as-read はふつうの通知まで既読にするので使わない。
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { NotificationService } from '@/core/NotificationService.js';

const HATAGOES_NOTIFICATION_BRANDS = ['hatask', 'hatady', 'hataFeed'] as const;

export const meta = {
	tags: ['hata', 'notifications'],
	requireCredential: true,
	kind: 'write:notifications',
	limit: { duration: 30000, max: 30 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			count: { type: 'integer', minimum: 0, optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		brand: { type: 'string', enum: ['all', ...HATAGOES_NOTIFICATION_BRANDS], default: 'all' },
	},
	required: [],
	additionalProperties: false,
} as const;

const CHUNK = 100;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private notificationService: NotificationService) {
		super(meta, paramDef, async (ps, me) => {
			const brand = ps.brand ?? 'all';
			const unread = await this.notificationService.getUnreadNotificationBrands(me.id);
			const ids = [...unread].filter(([, value]) => brand === 'all' ? (HATAGOES_NOTIFICATION_BRANDS as readonly string[]).includes(value) : value === brand).map(([id]) => id);
			let count = 0;
			for (let index = 0; index < ids.length; index += CHUNK) {
				count += (await this.notificationService.markNotificationsRead(me.id, ids.slice(index, index + CHUNK))).length;
			}
			return { count };
		});
	}
}
