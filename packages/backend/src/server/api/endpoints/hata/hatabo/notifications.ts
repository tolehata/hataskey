/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { HataboService } from '@/core/HataboService.js';
import { hataboErrors } from '@/core/hatabo.js';
import { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['hata', 'notifications'],
	requireCredential: true,
	secure: true,
	requiredRolePolicy: 'canUseHatabo',
	kind: 'read:notifications',
	limit: { duration: 30000, max: 30 },
	errors: hataboErrors,
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
				type: { type: 'string', optional: false, nullable: false },
				account: { type: 'string', optional: false, nullable: true },
				isRead: { type: 'boolean', optional: false, nullable: false },
				reaction: { type: 'string', optional: true, nullable: false },
				headline: { type: 'string', optional: true, nullable: false },
				body: { type: 'string', optional: true, nullable: false },
				noteId: { type: 'string', format: 'id', optional: true, nullable: false },
				userId: { type: 'string', format: 'id', optional: true, nullable: false },
				cw: { type: 'string', optional: true, nullable: false },
				fileCount: { type: 'integer', optional: true, nullable: false },
				link: { type: 'string', optional: true, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		id: { type: 'string', format: 'misskey:id' },
		type: { type: 'string', enum: ['reaction', 'reply'] },
	},
	required: ['id'],
	additionalProperties: false,
} as const;

// packMany で閲覧権限を確認済みの通知から、表示に必要な項目だけを取り出す。
// 添付の実体・指定ユーザー宛ての投稿・非表示の内容・ログイン元などは会話に持ち込まない。
function preview(n: Record<string, unknown>) {
	const text = (value: unknown) => typeof value === 'string' && value ? value.slice(0, 2000) : undefined;
	const record = (value: unknown) => value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
	const note = record(n.note);
	const actor = record(n.user);
	const reaction = text(n.reaction);
	const data: { body?: string; headline?: string; cw?: string; fileCount?: number; link?: string; noteId?: string; reaction?: string; userId?: string } = {};
	if (typeof actor.id === 'string') data.userId = actor.id;
	if (reaction) data.reaction = reaction;
	if (typeof note.id === 'string' && note.isHidden !== true && ['public', 'home', 'followers'].includes(String(note.visibility))) {
		data.noteId = note.id;
		if (typeof note.cw === 'string') {
			data.cw = note.cw;
		} else {
			data.body = text(note.text);
			if (Array.isArray(note.files) && note.files.length > 0) data.fileCount = note.files.length;
		}
	} else if (n.type === 'hatady') {
		data.headline = 'Hatady';
		data.body = text(n.title);
		data.link = '/hatady';
	} else if (n.type === 'roleAssigned') {
		data.body = text(record(n.role).name);
	} else if (n.type === 'achievementEarned') {
		data.body = text(n.achievement);
	} else if (n.type === 'exportCompleted') {
		data.body = text(n.exportedEntity);
	} else if (['app', 'hataFeed', 'hataskFlowerReady', 'hataskFlowerBloomed', 'hataskZukanUpdated', 'hataskFestivalBloomed',
		'hataskDecorationUnlocked', 'earthquake', 'addedToPrivateChannel', 'removedFromPrivateChannel'].includes(String(n.type))) {
		data.headline = text(n.header);
		data.body = text(n.body);
		if (typeof n.link === 'string' && /^\/(?:hatask|hatady|hatafeed|channels|announcements)(?:[/?#]|$)/.test(n.link) && !/[\\\s]/.test(n.link)) data.link = n.link;
	}
	return data;
}

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(hatabo: HataboService, notifications: NotificationService, entities: NotificationEntityService) {
		super(meta, paramDef, async (ps, me) => {
			await hatabo.checkTurn(me.id, ps.id);
			const rows = await notifications.getNotifications(me.id, {
				limit: 100, includeHataskApp: true, includeTypes: ps.type ? [ps.type] : undefined,
			});
			// 通知画面と同じ閲覧条件を使い、開いたことにはしない。
			const [packed, unread] = await Promise.all([
				entities.packMany(rows, me.id),
				notifications.getUnreadNotificationBrands(me.id),
			]);
			return packed.filter(n => !ps.type || n.type === ps.type).map(n => {
				const actor = 'user' in n && n.user && typeof n.user === 'object' && 'username' in n.user && typeof n.user.username === 'string' ? n.user : null;
				const host = actor && 'host' in actor && typeof actor.host === 'string' ? actor.host : '';
				return {
					...preview(n),
					createdAt: n.createdAt, type: n.type, isRead: !unread.has(n.id),
					account: actor ? '@' + actor.username + (host ? '@' + host : '') : null,
				};
			});
		});
	}
}
