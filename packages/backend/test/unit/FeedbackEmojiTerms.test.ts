/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { emojiRequestTermsSnapshot } from '@/misc/feedback-emoji-terms.js';
import { FeedbackService } from '@/core/FeedbackService.js';
import { AchievementService } from '@/core/AchievementService.js';
import { MiFeedbackEmojiRequest } from '@/models/FeedbackEmojiRequest.js';
import { MiUser } from '@/models/User.js';
import { CLIENT_CLAIMABLE_ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';
import ClaimAchievement from '@/server/api/endpoints/i/claim-achievement.js';
import UpdateMeta from '@/server/api/endpoints/admin/update-meta.js';

const termsUrl = 'https://example.test/emoji-terms';

describe('絵文字申請ごとの規約同意', () => {
	test('未設定では同意を要求せず、偽の同意日時も保存しない', () => {
		expect(emojiRequestTermsSnapshot(null, true, termsUrl)).toEqual({ termsRequired: false, termsUrl: null, termsAcceptedAt: null });
	});

	test.each([[false, termsUrl], [true, null], [true, 'https://example.test/old-terms']])('未同意または別の版への同意は拒否する (%s, %s)', (accepted, url) => {
		expect(() => emojiRequestTermsSnapshot(termsUrl, accepted as boolean, url as string | null)).toThrow();
	});

	test('設定URLと同意URLの一致を保存し、日時はサーバーが付ける', () => {
		const before = Date.now();
		const snapshot = emojiRequestTermsSnapshot(termsUrl, true, termsUrl);
		expect(snapshot).toMatchObject({ termsRequired: true, termsUrl });
		expect(snapshot.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(before);
	});

	test('設定APIはHTTP(S) URLか未設定のみ受け付ける', async () => {
		const update = vi.fn(async () => {});
		const endpoint = new UpdateMeta({ resolve: async () => ({ dispose: vi.fn() }) } as never, { fetch: async () => ({}), update } as never, { log: vi.fn() } as never);
		for (const url of ['javascript:alert(1)', 'data:text/html,test', 'https://', 'https://bad url']) {
			await expect(endpoint.exec({ emojiRequestTermsUrl: url }, { id: 'admin' } as never, null, null)).rejects.toMatchObject({ code: 'INVALID_EMOJI_REQUEST_TERMS_URL' });
		}
		expect(update).not.toHaveBeenCalled();
		await endpoint.exec({ emojiRequestTermsUrl: termsUrl }, { id: 'admin' } as never, null, null);
		expect(update).toHaveBeenLastCalledWith({ emojiRequestTermsUrl: termsUrl });
		await endpoint.exec({ emojiRequestTermsUrl: null }, { id: 'admin' } as never, null, null);
		expect(update).toHaveBeenLastCalledWith({ emojiRequestTermsUrl: null });
	});

	test('申請保存の前に規約を照合し、保存した各申請に同意証跡を持たせる', async () => {
		const insert = vi.fn(async () => {});
		const create = vi.fn(async () => {});
		const service: FeedbackService = Object.assign(Object.create(FeedbackService.prototype), {
			metaService: { fetch: vi.fn(async () => ({ emojiRequestTermsUrl: termsUrl })) },
			feedbackEmojiRequestsRepository: { insert },
			idService: { gen: () => 'new-id' },
			achievementService: { create },
		});
		Object.defineProperty(service, 'notifyStaff', { value: vi.fn(async () => {}) });
		const user = { id: 'author' } as MiUser;
		const params = { name: 'flower', sourceType: 'remote' as const, originalUrl: 'https://example.test/image.png' };
		await expect(service.createEmojiRequest(user, params)).rejects.toMatchObject({ code: 'EMOJI_REQUEST_TERMS_REQUIRED' });
		expect(insert).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
		await service.createEmojiRequest(user, { ...params, termsAccepted: true, termsUrl });
		expect(insert).toHaveBeenCalledWith(expect.objectContaining({ requestedById: 'author', termsRequired: true, termsUrl, termsAcceptedAt: expect.any(Date) }));
		expect(create).toHaveBeenCalledWith('author', 'emojiRequested');
	});
});

describe('サーバーが確定する利用実績', () => {
	test.each(['emojiRequested', 'noteCharmSet'])('自己申告で %s を解除できない', async name => {
		expect(CLIENT_CLAIMABLE_ACHIEVEMENT_TYPES).not.toContain(name);
		const create = vi.fn();
		const endpoint = new ClaimAchievement({ create } as never);
		await expect(endpoint.exec({ name }, { id: 'author' } as never, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(create).not.toHaveBeenCalled();
	});

	test('保存済み申請・既存の無効化中チャームを遡及し、二度目は付与と通知を繰り返さない', async () => {
		const profile = { achievements: [] as { name: string; unlockedAt: number }[] };
		const profiles = { findOneOrFail: vi.fn(async () => profile), update: vi.fn(async (_id, value) => { profile.achievements = value.achievements; }) };
		const existsBy = vi.fn(async () => true);
		const findOneBy = vi.fn(async () => ({ noteCharm: { enabled: false, fileId: 'charm' } }));
		const repository = {
			findOneByOrFail: vi.fn(async () => profile),
			manager: {
				getRepository: (entity: unknown) => entity === MiFeedbackEmojiRequest ? { existsBy } : entity === MiUser ? { findOneBy } : profiles,
				transaction: async (fn: (manager: { getRepository: () => typeof profiles }) => unknown) => fn({ getRepository: () => profiles }),
			},
		};
		const createNotification = vi.fn();
		const service = new AchievementService(repository as never, {} as never, { createNotification } as never);
		await service.reconcileHataAchievements('author');
		await service.reconcileHataAchievements('author');
		expect(profile.achievements.map(item => item.name)).toEqual(['emojiRequested', 'noteCharmSet']);
		expect(createNotification).toHaveBeenCalledTimes(2);
		expect(existsBy).toHaveBeenCalledOnce();
		expect(findOneBy).toHaveBeenCalledOnce();
	});
});
