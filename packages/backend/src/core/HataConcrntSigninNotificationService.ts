/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 連携先の変更（hata/concrnt/signin/link-move）で、コンカレントでのログインの連携を失った人に知らせる。
 * 種類は app にする。画面・プッシュ通知・前からのアプリのどれも、もう見出しと本文とリンクを出せる。
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import type { UserProfilesRepository, UsersRepository } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import type Logger from '@/logger.js';
import { LoggerService } from '@/core/LoggerService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { describeErrorSafely } from '@/core/hata-concrnt-signin/safe-error.js';
import locales from '../../../../locales/index.js';

/** frontend-shared の concrnt-signin-notification.ts が、この値でこの通知を見分ける */
const LINK = '/settings/external-account?tab=login';

@Injectable()
export class HataConcrntSigninNotificationService {
	private logger: Logger;

	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private notificationService: NotificationService,
		private loggerService: LoggerService,
	) {
		this.logger = this.loggerService.getLogger('concrnt-signin-notification');
	}

	/** 連携が移り終わってから呼ぶ。だれに移ったかと ID は渡さない。失敗しても投げない（移したことを失敗に見せない） */
	@bindThis
	public async notifyMoved(formerUserId: MiUser['id']): Promise<void> {
		try {
			const user = await this.usersRepository.findOne({ where: { id: formerUserId }, select: { id: true, isDeleted: true } });
			if (user == null || user.isDeleted) return;
			const profile = await this.userProfilesRepository.findOne({ where: { userId: formerUserId }, select: { lang: true } });
			const lang = profile?.lang ?? 'ja-JP';
			const copy = (Object.hasOwn(locales, lang) ? locales[lang] : locales['ja-JP'])._hata._concrnt._signin;
			await this.notificationService.createNotificationAsync(formerUserId, 'app', {
				appAccessTokenId: null,
				customHeader: copy.movedNoticeTitle,
				customBody: copy.movedNoticeBody,
				customIcon: null,
				customLink: LINK,
			});
		} catch (error) {
			this.logger.warn('Failed to notify the former owner of a moved Concrnt account.', describeErrorSafely(error));
		}
	}
}
