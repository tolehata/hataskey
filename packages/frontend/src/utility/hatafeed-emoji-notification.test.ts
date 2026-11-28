/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/utility/hatafeed.js', () => ({ emojiStatusLabel: { approved: '承認済み', rejected: 'リジェクト' } }));
import { openHataFeedEmojiNotification } from './hatafeed-emoji-notification.js';

const alert = vi.fn(async () => {});
beforeEach(() => { fixture.api.mockReset(); alert.mockClear(); });

describe('画面を開かない絵文字の申請の知らせ', () => {
	test.each([
		{ request: { id: 'r1', name: 'hata', status: 'rejected', resolvedComment: '理由' }, title: ':hata: · リジェクト', text: '理由' },
		{ request: { id: 'r1', name: 'hata', status: 'approved', resolvedComment: null }, title: ':hata: · 承認済み', text: '' },
	])('ほかの人の処理済みの申請は、結果と理由（$title）', async ({ request, title, text }) => {
		fixture.api.mockResolvedValue([request]);
		await openHataFeedEmojiNotification({ emojiRequestId: 'r1' }, alert);
		expect(fixture.api.mock.calls).toEqual([['hata/feedback/emoji-requests', { id: 'r1', limit: 1 }]]);
		expect(alert.mock.calls).toEqual([[{ type: 'info', title, text }]]);
	});

	test.each([
		{ refs: { emojiRequestId: 'r1' }, reads: 1 },
		{ refs: { emojiChangeRequestId: 'c1' }, reads: 0 },
		{ refs: { emojiRequestId: 'r1', emojiChangeRequestId: 'c1' }, reads: 0 },
		{ refs: {}, reads: 0 },
	])('見つからないときは、見つからないことを投げる（$refs）', async ({ refs, reads }) => {
		fixture.api.mockResolvedValue([]);
		await expect(openHataFeedEmojiNotification(refs, alert)).rejects.toMatchObject({ code: 'NO_SUCH_EMOJI_REQUEST' });
		expect([fixture.api.mock.calls.length, alert.mock.calls.length]).toEqual([reads, 0]);
	});
});
