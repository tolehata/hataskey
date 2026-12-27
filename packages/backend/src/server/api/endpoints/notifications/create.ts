/*
 * SPDX-FileCopyrightText: syuilo and misskey-project / hatacha
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { NotificationService } from '@/core/NotificationService.js';
import type { Config } from '@/config.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '../../error.js';

export const meta = {
	tags: ['notifications'],

	requireCredential: true,

	kind: 'write:notifications',

	limit: {
		duration: 1000 * 60,
		max: 10,
	},

	errors: {
		invalidLink: {
			message: 'link must be a relative path starting with "/". Absolute URLs and javascript: schemes are not allowed.',
			code: 'INVALID_LINK',
			id: 'a8c8d7e0-1234-4abc-9def-0123456789ab',
		},
	},
} as const;

/**
 * 旗鯖fork: 通知の link を、自サーバーの画面を指す道筋にそろえる。自サーバーの外を指すものと、解釈できないものは null。
 * 「/\evil.example」や「/（タブ）/evil.example」も外のサイトになるので、文字ではなくブラウザと同じ URL の解釈で見る
 */
function normalizeLink(link: string, serverUrl: string): string | null {
	if (!link.startsWith('/') || !URL.canParse(link, serverUrl)) return null;
	const url = new URL(link, serverUrl);
	if (url.origin !== new URL(serverUrl).origin) return null;
	const path = url.pathname + url.search + url.hash;
	// 「/.//evil.example」は、そろえると「//evil.example」になる
	return path.startsWith('//') ? null : path;
}

export const paramDef = {
	type: 'object',
	properties: {
		body: { type: 'string' },
		header: { type: 'string', nullable: true },
		icon: { type: 'string', nullable: true },
		// 旗鯖fork: クリック時の遷移先パス (相対パスのみ、'/' 始まり必須)
		link: { type: 'string', nullable: true },
	},
	required: ['body'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private notificationService: NotificationService,
		@Inject(DI.config)
		private config: Config,
	) {
		super(meta, paramDef, async (ps, user, token) => {
			// 旗鯖fork: link の validation
			// '/' で始まる相対パスのみ許可。絶対URL (http/https) や javascript: スキーマは拒否。
			// 外部アプリが悪意あるリンク (フィッシング先) を通知に仕込むのを防ぐため。
			let validLink: string | null = null;
			if (ps.link != null && ps.link !== '') {
				validLink = normalizeLink(ps.link, this.config.url);
				if (validLink == null) throw new ApiError(meta.errors.invalidLink);
			}

			// Old native Hatask tabs can retain their browser timers after an upgrade.
			// Mood, calendar and todo reminders now belong to the server jobs, including
			// their record/mute checks and deduplication. Other apps are unchanged.
			if (token == null && validLink != null) {
				const link = new URL(validLink, 'https://local.invalid');
				if (link.pathname === '/hatask' && ['mood', 'calendar', 'todo'].includes(link.searchParams.get('notice') ?? '')) return;
			}

			this.notificationService.createNotification(user.id, 'app', {
				appAccessTokenId: token ? token.id : null,
				customBody: ps.body,
				customHeader: ps.header ?? token?.name ?? null,
				customIcon: ps.icon ?? token?.iconUrl ?? null,
				customLink: validLink,
			});
		});
	}
}
