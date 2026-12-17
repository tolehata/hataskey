/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HataConcrntSigninNotificationService } from '@/core/HataConcrntSigninNotificationService.js';
import locales from '../../../../locales/index.js';

// 旗鯖fork: 連携先の変更で連携を失った人への知らせ。
const TITLE = 'コンカレントでのログインの連携が解除されました';
const BODY = 'このコンカレントのアカウントは、別のHataskeyアカウントに連携されました。心当たりがない場合は、コンカレントのアカウントが第三者に使用されていないか確認してください。';

function fixture({ lang = null as string | null, user = { id: 'bob', isDeleted: false } as object | null } = {}) {
	const logger = { warn: vi.fn() };
	const create = vi.fn().mockResolvedValue(null);
	const users = { findOne: vi.fn(async () => user) };
	const profiles = { findOne: vi.fn(async () => ({ lang })) };
	const service = new HataConcrntSigninNotificationService(users as never, profiles as never, { createNotificationAsync: create } as never, { getLogger: () => logger } as never);
	return { service, create, users, profiles, logger };
}

describe('HataConcrntSigninNotificationService', () => {
	test.each<[string | null, string, string]>([['ja-JP', TITLE, BODY], [null, TITLE, BODY], ['tlh', TITLE, BODY], ...['en-US', 'zh-CN', 'zh-TW'].map((lang): [string, string, string] => {
		const copy = locales[lang]._hata._concrnt._signin;
		return [lang, copy.movedNoticeTitle, copy.movedNoticeBody];
	})])('%s の人には、その言語の題と本文で、設定のタブへのリンクを付けて送る', async (lang, title, body) => {
		const f = fixture({ lang });
		await f.service.notifyMoved('bob');
		expect(title).toBeTruthy();
		expect(f.create).toHaveBeenCalledExactlyOnceWith('bob', 'app', {
			appAccessTokenId: null, customHeader: title, customBody: body, customIcon: null, customLink: '/settings/external-account?tab=login',
		});
	});

	test.each([[null], [{ id: 'bob', isDeleted: true }]])('いない人・削除した人（%j）には送らない', async user => {
		const f = fixture({ user });
		await f.service.notifyMoved('bob');
		expect(f.create).not.toHaveBeenCalled();
	});

	test.each(['users', 'profiles', 'create'] as const)('%s の失敗では投げず、値を含めずに記録する', async where => {
		const f = fixture();
		const error = new Error('con1secret bob');
		if (where === 'create') f.create.mockRejectedValue(error);
		else f[where].findOne.mockRejectedValue(error);
		await expect(f.service.notifyMoved('bob')).resolves.toBeUndefined();
		expect(f.logger.warn).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(f.logger.warn.mock.calls)).not.toMatch(/con1secret|bob/);
	});
});
