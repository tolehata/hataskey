/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import type { HataFeedNotif } from '@/utility/hatafeed.js';

vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const shared = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const sharedx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { _hata: { _hatafeed: { _emojiChangeCommon: shared, _notificationGroup: shared } } },
		tsx: { _hata: { _hatafeed: { _shared: sharedx, _notificationGroup: sharedx } } },
	} };
})().i18n));

import { emojiNameInMessage, hataFeedActivity, hataFeedTodoIssues, statusInMessage } from '@/utility/hatafeed-activity.js';

const actor = (id: string, name: string) => ({ id, name, username: name });
let seq = 0;

function notif(type: string, extra: Partial<HataFeedNotif> = {}): HataFeedNotif {
	seq++;
	return { id: `n${seq}`, createdAt: new Date(2026, 10, 24, 12, 60 - seq).toISOString(), type, message: '', isRead: false, actor: null, feedbackId: null, emojiRequestId: null, ...extra };
}

const issue148 = { number: 148, title: '下書きが消えることがある' };

describe('hatafeed-activity', () => {
	test('コメントは「だれ が #番号 にコメント」と本文', () => {
		const [item] = hataFeedActivity([notif('newComment', { actor: actor('k', 'こまち'), feedbackId: 'i148', issue: issue148, commentText: 'わたしも iPhone で同じことがありました' })]);
		expect(item.user?.name).toBe('こまち');
		expect(item.verb).toBe(' が #148 にコメント');
		expect(item.what).toBe('わたしも iPhone で同じことがありました');
		expect(item.issueId).toBe('i148');
		expect(item.unread).toBe(true);
	});

	test('同じイシューへの複数のコメントは1行にまとめる', () => {
		const rows = hataFeedActivity([
			notif('newComment', { actor: actor('k', 'こまち'), feedbackId: 'i148', issue: issue148, commentText: '新しいほう' }),
			notif('newComment', { actor: actor('m', 'みなと'), feedbackId: 'i148', issue: issue148, commentText: '古いほう' }),
			notif('newComment', { actor: actor('k', 'こまち'), feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
		]);
		expect(rows).toHaveLength(2);
		expect(rows[0].verb).toBe(' ほか1人が #148 にコメント');
		expect(rows[0].what).toBe('新しいほう');
		expect(rows[1].verb).toBe(' が #147 にコメント');
	});

	test('質問・メンション・リアクションの文', () => {
		const [question, mention, reaction] = hataFeedActivity([
			notif('commentQuestion', { actor: actor('h', '旗茶'), feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' }, commentText: 'どの曜日から始まるとうれしいですか？' }),
			notif('commentMention', { actor: actor('s', 'しのぶ'), feedbackId: 'i144', issue: { number: 144, title: 'リアクション一覧' } }),
			notif('commentReaction', { actor: actor('h', '旗茶'), feedbackId: 'i148', issue: issue148 }),
		]);
		expect([question.verb, mention.verb, reaction.verb]).toEqual([' が #147 で質問', ' が #144 であなたをメンション', ' があなたのコメントにリアクション']);
		expect(question.what).toBe('どの曜日から始まるとうれしいですか？');
		expect(reaction.what).toBe('#148 下書きが消えることがある');
	});

	test('いいねは同じイシューの分を数える・状態の変更は変わった先を出す', () => {
		const rows = hataFeedActivity([
			notif('issueAgreed', { actor: actor('a', 'a'), feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
			notif('issueAgreed', { actor: actor('b', 'b'), feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
			notif('issueStatusChanged', { feedbackId: 'i145', issue: { number: 145, title: '通知の既読' }, message: 'イシュー「通知の既読」の状態が「対応中」に変更されました。' }),
		]);
		expect(rows[0]).toMatchObject({ lead: '#147', verb: ' にいいねが2件', what: 'カレンダーを週で見たい' });
		expect(rows[1]).toMatchObject({ lead: '#145', verb: ' の状態が「対応中」に変更', what: '通知の既読' });
	});

	test('絵文字の結果は名前と理由（理由は自分の申請から補う）', () => {
		const hints = new Map([['r1', { name: 'hmm', reason: '線の太さをそろえてほしい' }]]);
		const rows = hataFeedActivity([
			notif('emojiHeld', { emojiRequestId: 'r1', message: '絵文字「:hmm:」の申請が保留になりました。' }),
			notif('emojiApproved', { emojiRequestId: 'r2', message: '絵文字「:arigato:」の申請が承認されました。' }),
			notif('newEmojiRequest', { actor: actor('s', 'しのぶ'), emojiRequestId: 'r3', message: '新しい絵文字の申請が来ています。' }),
		], hints);
		expect(rows[0]).toMatchObject({ lead: ':hmm:', verb: ' が保留になりました', what: '線の太さをそろえてほしい' });
		expect(rows[1]).toMatchObject({ lead: ':arigato:', verb: ' が登録されました' });
		expect(rows[2].user?.name).toBe('しのぶ');
		expect(rows[2].verb).toBe(' が絵文字を申請');
	});

	test('見られないイシューは番号を出さない', () => {
		const [item] = hataFeedActivity([notif('newComment', { actor: actor('k', 'こまち'), feedbackId: 'x', issue: null, message: '「題」のイシューに…' })]);
		expect(item.verb).toBe(' がイシューにコメント');
	});

	test('対応が必要：未読の返信・質問をイシューごとにまとめ、読んだものと見られないものは出さない', () => {
		const list = [
			notif('newComment', { feedbackId: 'i148', issue: issue148 }),
			notif('newComment', { feedbackId: 'i148', issue: issue148 }),
			notif('newComment', { feedbackId: 'i140', issue: { number: 140, title: '読んだ' }, isRead: true }),
			notif('newComment', { feedbackId: 'i139', issue: null }),
			notif('commentQuestion', { feedbackId: 'i147', issue: { number: 147, title: 'カレンダーを週で見たい' } }),
		];
		expect(hataFeedTodoIssues(list, 'newComment')).toEqual([{ issueId: 'i148', number: 148, title: '下書きが消えることがある', count: 2 }]);
		expect(hataFeedTodoIssues(list, 'commentQuestion')).toEqual([{ issueId: 'i147', number: 147, title: 'カレンダーを週で見たい', count: 1 }]);
	});

	test('文から名前と状態を取り出す（無いときは null）', () => {
		expect(emojiNameInMessage('絵文字「:hata_ok:」の申請が承認されました。')).toBe('hata_ok');
		expect(emojiNameInMessage('絵文字の申請が承認されました。')).toBeNull();
		expect(statusInMessage('イシュー「a」の状態が「修正監視中」に変更されました。')).toBe('修正監視中');
		expect(statusInMessage('変更されました')).toBeNull();
	});
});
