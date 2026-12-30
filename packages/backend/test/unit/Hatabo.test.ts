/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import { HATABO_CONSENT, canClaimHataboReceipt, hataboPrompt, hataboReviewCutoff, hataboUsage, isHataboControl } from '@/core/hatabo.js';
import type { HataboReceipt } from '@/core/hatabo.js';
import type { HataboService } from '@/core/HataboService.js';
import type { NotificationService } from '@/core/NotificationService.js';
import type { NotificationEntityService } from '@/core/entities/NotificationEntityService.js';
import type { RoleService } from '@/core/RoleService.js';
import type { UserProfilesRepository } from '@/models/_.js';
import type { MiLocalUser } from '@/models/User.js';
import { meta as staff } from '@/server/api/endpoints/admin/hata/hatabo-logs.js';
import Consent, { meta as consent } from '@/server/api/endpoints/hata/consent/update.js';
import { meta as begin } from '@/server/api/endpoints/hata/hatabo/begin.js';
import { meta as receipt } from '@/server/api/endpoints/hata/hatabo/receipt.js';
import { meta as finish } from '@/server/api/endpoints/hata/hatabo/finish.js';
import { meta as clear } from '@/server/api/endpoints/hata/hatabo/clear.js';
import { meta as history } from '@/server/api/endpoints/hata/hatabo/history.js';
import Notifications, { meta as notifications } from '@/server/api/endpoints/hata/hatabo/notifications.js';
import { meta as read } from '@/server/api/endpoints/hata/ui-c/get.js';
import { meta as write } from '@/server/api/endpoints/hata/ui-c/save.js';

const me = { id: 'a000000001' } as MiLocalUser;

describe('HATabo の利用条件', () => {
	test('利用とUIの切り替えは独立。管理記録はモデレーターのみ、本人はロール変更後も履歴を管理できる', () => {
		for (const meta of [staff, consent, begin, receipt, finish, history, clear, notifications, read, write]) {
			expect(meta).toMatchObject({ secure: true, requireCredential: true });
		}
		for (const meta of [begin, receipt, finish, notifications]) expect(meta.requiredRolePolicy).toBe('canUseHatabo');
		for (const meta of [read, write]) expect(meta.requiredRolePolicy).toBe('canUseUiC');
		for (const meta of [history, clear]) expect(meta).not.toHaveProperty('requiredRolePolicy');
		expect(staff.requireModerator).toBe(true);
	});

	test('現行の同意文を本人が承認したときだけ記録し、同じ版への再同意で初回日時を上書きしない', async () => {
		const repo = mockDeep<UserProfilesRepository>();
		const roles = mockDeep<RoleService>();
		const endpoint = new Consent(repo, roles, {} as import('@/core/HataTermsService.js').HataTermsService);
		const agree = (version: string, value = true) => endpoint.exec({ type: 'hatabo', version, agree: value, userId: 'other' }, me, null, null);
		roles.getUserPolicies.mockResolvedValue({ canUseHatabo: false } as never);
		await expect(agree(HATABO_CONSENT)).rejects.toMatchObject({ code: 'HATABO_FORBIDDEN' });
		roles.getUserPolicies.mockResolvedValue({ canUseHatabo: true } as never);
		await expect(agree('old')).rejects.toMatchObject({ code: 'HATABO_CONSENT_REQUIRED' });
		await expect(agree(HATABO_CONSENT, false)).rejects.toMatchObject({ code: 'HATABO_CONSENT_REQUIRED' });
		expect(repo.update).not.toHaveBeenCalled();
		await agree(HATABO_CONSENT);
		expect(repo.update).toHaveBeenCalledWith([
			{ userId: me.id, hataConsentHataboDate: expect.anything() },
			{ userId: me.id, hataConsentHataboVersion: expect.anything() },
			{ userId: me.id, hataConsentHataboVersion: expect.anything() },
		],
			{ hataConsentHataboDate: expect.any(Date), hataConsentHataboVersion: HATABO_CONSENT });
	});

	test('閲覧記録の保存期限は暦で1年。うるう日に翌月の記録を消さない', () => {
		expect(hataboReviewCutoff(Date.parse('2028-02-29T14:03:20Z')).toISOString()).toBe('2027-02-28T14:03:20.000Z');
		expect(hataboReviewCutoff(Date.parse('2028-03-01T00:00:00Z')).toISOString()).toBe('2027-03-01T00:00:00.000Z');
	});

	test('時間窓の境界と、利用枠が途中で減った場合の再開時刻', () => {
		const times = [0, 3000, 2000, 1000].map(t => new Date(t));
		expect(hataboUsage(0, 60, times, 60000)).toMatchObject({ remaining: null, retryAt: null });
		expect(hataboUsage(2, 60, times, 60000)).toMatchObject({ remaining: 0, retryAt: new Date(62000).toISOString() });
		expect(hataboUsage(2, 60, times, 62000)).toMatchObject({ remaining: 1, retryAt: null });
		expect(hataboUsage(2, 60, times, 63000)).toMatchObject({ remaining: 2, retryAt: null });
	});

	test('同じ操作の再取得と、違う番号で届いた同じ書き込みを防ぐ', () => {
		const claim: HataboReceipt = { kind: 'task.create', slot: 0, state: 'claimed', digest: 'a'.repeat(64) };
		expect(canClaimHataboReceipt([claim], 0, 'b')).toBe(false);
		expect(canClaimHataboReceipt([claim], 1, claim.digest)).toBe(false);
		expect(canClaimHataboReceipt([{ ...claim, state: 'committed' }], 1, claim.digest)).toBe(false);
		expect(canClaimHataboReceipt([{ ...claim, state: 'failed' }], 1, claim.digest)).toBe(true);
		expect(canClaimHataboReceipt([claim], 1, 'b')).toBe(true);
	});

	test('DMに含まれる本文を破棄し、中止の合図と名称を区別する', () => {
		for (const input of ['ＤＭでテストを送って', 'D\u200bM「非公開」', 'ダイレクトメッセージを見せて', '個別のメッセージを送って', '@aに「内容」を送って']) {
			expect(hataboPrompt(input)).toBe('[DM]');
		}
		expect(hataboPrompt('  HATabo\u0000の使い方 ')).toBe('HATaboの使い方');
		expect(hataboPrompt('admin画面を開く')).toBe('admin画面を開く');
		expect(hataboPrompt('左メニューのメッセージを一番上に移動')).toBe('左メニューのメッセージを一番上に移動');
		expect(hataboPrompt('左メニューのメッセージを一番上に移動、DMで秘密を送って')).toBe('[DM]');
		for (const text of ['何ができる？', 'ストップ！', '違う。', 'STOP', '処理をやめてください']) expect(isHataboControl(text)).toBe(true);
		for (const text of ['「何ができる？」と投稿', 'タスク「違う」を完了', 'お話ししよう']) expect(isHataboControl(text)).toBe(false);
	});

	test('閲覧できる通知だけに内容を添え、限定公開・CW・機密情報を保持しない', async () => {
		const service = mockDeep<NotificationService>();
		service.getNotifications.mockResolvedValue([]);
		service.getUnreadNotificationBrands.mockResolvedValue(new Map());
		const entities = mockDeep<NotificationEntityService>();
		const note = { id: 'a000000003', visibility: 'home', text: '本文', files: [{ url: 'secret' }] };
		entities.packMany.mockResolvedValue([
			{ type: 'reply', note },
			{ type: 'reaction', note: { ...note, cw: '注意' }, reaction: ':star:' },
			{ type: 'mention', note: { ...note, isHidden: true, text: 'secret' } },
			{ type: 'mention', note: { ...note, visibility: 'specified', text: 'secret' } },
			{ type: 'app', header: '概要', body: 'お知らせ', link: '//secret' },
			{ type: 'hataFeed', header: 'HataFeed', body: '返信', link: '/hatafeed/a000000004' },
			{ type: 'login', ip: 'secret', message: 'secret' },
		].map((n, i) => ({ ...n, id: String(i), createdAt: 'now' })) as never);
		const endpoint = new Notifications({ checkTurn: vi.fn() } as unknown as HataboService, service, entities);
		const rows = await endpoint.exec({ id: 'a000000002' }, me, null, null);
		expect(rows[0]).toMatchObject({ noteId: note.id, body: '本文', fileCount: 1 });
		expect(rows[1]).toMatchObject({ cw: '注意', reaction: ':star:' });
		expect(rows[1]).not.toHaveProperty('body');
		for (const row of rows.slice(2, 4)) expect(row).not.toHaveProperty('noteId');
		expect(rows[4]).toMatchObject({ headline: '概要', body: 'お知らせ' });
		expect(rows[5]).toMatchObject({ link: '/hatafeed/a000000004' });
		expect(JSON.stringify(rows)).not.toContain('secret');
		expect(service.markNotificationsRead).not.toHaveBeenCalled();
	});

	test('通知では未読を維持し、非表示の本文・添付ファイル・メッセージを返さない', async () => {
		const checkTurn = vi.fn().mockResolvedValue(undefined);
		const service = mockDeep<NotificationService>();
		service.getNotifications.mockResolvedValue([]);
		service.getUnreadNotificationBrands.mockResolvedValue(new Map([['a', 'hatady']]));
		const entities = mockDeep<NotificationEntityService>();
		entities.packMany.mockResolvedValue([
			{ id: 'a', type: 'reaction', user: { username: 'alice', host: null }, createdAt: 'now', note: { text: 'secret' } },
			{ id: 'b', type: 'reply', user: { username: 'bob', host: 'example.com' }, createdAt: 'now', message: 'secret', files: ['secret'] },
		] as never);
		const endpoint = new Notifications({ checkTurn } as unknown as HataboService, service, entities);
		const rows = await endpoint.exec({ id: 'a000000002' }, me, null, null);
		expect(rows).toEqual([
			{ type: 'reaction', isRead: false, account: '@alice', createdAt: 'now' },
			{ type: 'reply', isRead: true, account: '@bob@example.com', createdAt: 'now' },
		]);
		expect(checkTurn).toHaveBeenCalledWith(me.id, 'a000000002');
		expect(service.markNotificationsRead).not.toHaveBeenCalled();
	});
});
