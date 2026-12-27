/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザイン用に足した通知（質問・メンション・いいね）と、通知に添えるイシューの番号・題名。

import { describe, expect, test, vi } from 'vitest';
import { FeedbackService } from '@/core/FeedbackService.js';
import type { MiFeedbackIssue } from '@/models/FeedbackIssue.js';
import { applyFeedbackIssueListFilter } from '@/misc/feedback-issue-list-filter.js';

type Options = { agreed?: boolean; staffIds?: string[]; issues?: Partial<MiFeedbackIssue>[]; existing?: boolean; users?: { id: string; usernameLower: string }[]; before?: Record<string, unknown> | null };

function createService(options: Options = {}) {
	const issue = { id: 'issue1', number: 148, title: '下書きが消えることがある', category: 'bug', createdById: 'author', projectId: null, ...options.issues?.[0] } as MiFeedbackIssue;
	const notified: { userId: string; type: string; refs: unknown }[] = [];
	const service = Object.create(FeedbackService.prototype) as FeedbackService;
	Object.assign(service, {
		feedbackIssuesRepository: {
			manager: { transaction: async (run: (manager: unknown) => unknown) => run({ getRepository: () => ({ findOneOrFail: async () => issue, findOneBy: async () => options.agreed === false ? { id: 'existing' } : null, delete: async () => ({ affected: 1 }), insert: async () => {}, increment: async () => {}, decrement: async () => {}, update: async () => {} }) }) },
			findOneBy: async () => issue,
			findBy: async () => (options.issues ?? [issue]).map(item => ({ ...issue, ...item })),
		},
		feedbackCommentsRepository: {
			findOneBy: async () => options.before === undefined ? { id: 'c1', userId: 'mod', feedbackId: 'issue1', mark: null } : options.before,
			findBy: async () => [{ id: 'c1', feedbackId: 'issue1', text: 'あ'.repeat(200) }, { id: 'c2', feedbackId: 'other', text: '別のイシュー' }],
			update: async () => {},
			insert: async () => {},
		},
		feedbackCommentReactionsRepository: { findOneBy: async () => null, insert: async () => {} },
		feedbackNotificationsRepository: { existsBy: vi.fn(async () => options.existing === true) },
		usersRepository: { findBy: vi.fn(async () => options.users ?? []) },
		driveFilesRepository: { findBy: async () => [] },
		idService: { gen: () => 'id1' },
		roleService: { isModerator: async ({ id }: { id: string }) => (options.staffIds ?? []).includes(id) },
		feedbackProjectsRepository: { findOneBy: async () => null },
	});
	// @bindThis は getter なので、代入ではなく定義で差し替える
	Object.defineProperty(service, 'notify', { value: async (userId: string, type: string, refs: unknown) => { notified.push({ userId, type, refs }); } });
	return { service, issue, notified };
}

const user = (id: string) => ({ id, name: id, username: id }) as never;

describe('HataFeed の新しい通知', () => {
	test('いいねは起票者へ1回だけ（自分のイシュー・外したとき・2回目は送らない）', async () => {
		const first = createService();
		await first.service.toggleAgree(user('reader'), first.issue);
		expect(first.notified).toEqual([{ userId: 'author', type: 'issueAgreed', refs: { actorId: 'reader', feedbackId: 'issue1' } }]);
		const own = createService();
		await own.service.toggleAgree(user('author'), own.issue);
		expect(own.notified).toEqual([]);
		const again = createService({ existing: true });
		await again.service.toggleAgree(user('reader'), again.issue);
		expect(again.notified).toEqual([]);
		const off = createService({ agreed: false });
		await off.service.toggleAgree(user('reader'), off.issue);
		expect(off.notified).toEqual([]);
	});

	test('コメントの @ユーザー名 はこのサーバーの人へメンション。起票者・返信先・書いた本人には重ねない', async () => {
		const { service, issue, notified } = createService({ users: [{ id: 'author', usernameLower: 'author' }, { id: 'friend', usernameLower: 'friend' }, { id: 'writer', usernameLower: 'writer' }] });
		await service.addComment(user('writer'), issue, '@friend @AUTHOR @writer 見てください @remote@example.com');
		expect(notified.map(item => [item.userId, item.type])).toEqual([['author', 'newComment'], ['friend', 'commentMention']]);
		const query = (service as unknown as { usersRepository: { findBy: ReturnType<typeof vi.fn> } }).usersRepository.findBy.mock.calls[0][0] as { usernameLower: { value: string[] } };
		// 別サーバーの人（@remote@example.com）は探さない
		expect(query.usernameLower.value).toEqual(['friend', 'author', 'writer']);
	});

	test('メンションの無いコメントではユーザーを探さない（陽性対照）', async () => {
		const { service, issue } = createService();
		await service.addComment(user('writer'), issue, 'ふつうのコメント');
		expect((service as unknown as { usersRepository: { findBy: ReturnType<typeof vi.fn> } }).usersRepository.findBy).not.toHaveBeenCalled();
	});

	test('質問の印を新しく付けたときだけ起票者へ（付け直し・外し・起票者自身のコメントには送らない）', async () => {
		const first = createService();
		await first.service.setCommentMark('c1', 'question', 'mod');
		expect(first.notified).toEqual([{ userId: 'author', type: 'commentQuestion', refs: { actorId: 'mod', feedbackId: 'issue1', commentId: 'c1' } }]);
		const already = createService({ before: { id: 'c1', userId: 'mod', feedbackId: 'issue1', mark: 'question' } });
		await already.service.setCommentMark('c1', 'question', 'mod');
		expect(already.notified).toEqual([]);
		const removed = createService();
		await removed.service.setCommentMark('c1', null, 'mod');
		expect(removed.notified).toEqual([]);
		const own = createService({ before: { id: 'c1', userId: 'author', feedbackId: 'issue1', mark: null } });
		await own.service.setCommentMark('c1', 'question', 'author');
		expect(own.notified).toEqual([]);
		// 外してから付け直しても、同じコメントの通知は1回だけ
		const again = createService({ existing: true });
		await again.service.setCommentMark('c1', 'question', 'mod');
		expect(again.notified).toEqual([]);
	});

	test('コメントのリアクションの通知は、付け外し・差し替えを繰り返しても同じ人から1回だけ', async () => {
		for (const existing of [false, true]) {
			const { service, notified } = createService({ existing });
			await service.toggleCommentReaction(user('reader'), 'c1', '👍');
			expect(notified).toEqual(existing ? [] : [{ userId: 'mod', type: 'commentReaction', refs: { actorId: 'reader', feedbackId: 'issue1', commentId: 'c1' } }]);
		}
	});

	test('通知に添える番号・題名・コメントは、今そのイシューを見られる人にだけ', async () => {
		const notifications = [{ id: 'n1', feedbackId: 'issue1', commentId: 'c1' }, { id: 'n2', feedbackId: 'issue1', commentId: 'c2' }, { id: 'n3', feedbackId: null, commentId: null }];
		const visible = createService();
		const map = await visible.service.describeNotificationTargets('reader', notifications);
		expect(map.get('n1')).toEqual({ issue: { number: 148, title: '下書きが消えることがある' }, commentText: 'あ'.repeat(140) });
		// 別のイシューのコメントは添えない
		expect(map.get('n2')).toEqual({ issue: { number: 148, title: '下書きが消えることがある' }, commentText: null });
		expect(map.get('n3')).toEqual({ issue: null, commentText: null });
		// セキュリティのイシューは、モデレーターでない人には出さない（陽性対照：モデレーターには出る）
		const secret = createService({ issues: [{ category: 'security' }], staffIds: ['mod'] });
		expect((await secret.service.describeNotificationTargets('reader', notifications)).get('n1')).toEqual({ issue: null, commentText: null });
		expect((await secret.service.describeNotificationTargets('mod', notifications)).get('n1')?.issue).toEqual({ number: 148, title: '下書きが消えることがある' });
	});
});

describe('HataFeed のイシューの一覧の絞り込み', () => {
	function collect(filter: Parameters<typeof applyFeedbackIssueListFilter>[1]) {
		const where: string[] = [];
		const nested: string[] = [];
		const qb = {
			andWhere: (sql: unknown) => {
				if (typeof sql === 'string') where.push(sql);
				else (sql as { whereFactory: (builder: unknown) => void }).whereFactory({ where(text: string) { nested.push(text); return this; }, orWhere(text: string) { nested.push(text); return this; } });
				return qb;
			},
		};
		applyFeedbackIssueListFilter(qb as never, { projectId: 'p', ...filter }, false);
		return { where, nested };
	}

	test('状態のまとめと担当未定', () => {
		const { where } = collect({ projectId: 'p', statuses: ['inProgress', 'monitoring'], assignment: 'unassigned' });
		expect(where).toContain('issue.status IN (:...statuses)');
		expect(where.some(sql => sql.startsWith('NOT EXISTS (SELECT 1 FROM "feedback_issue_moderator"'))).toBe(true);
		// 指定しなければ入れない（陽性対照）
		const plain = collect({ projectId: 'p', statuses: [], assignment: null });
		expect(plain.where).not.toContain('issue.status IN (:...statuses)');
		expect(plain.where.some(sql => sql.includes('feedback_issue_moderator'))).toBe(false);
	});

	test.each([['#148', true], ['148', true], [' 148 ', true], ['下書き', false], ['148件', false], ['#', false]])('検索「%s」は番号でも探す：%s', (query, expected) => {
		const { nested } = collect({ projectId: 'p', query });
		expect(nested.includes('issue.number = :searchNumber')).toBe(expected);
		expect(nested[0]).toBe('issue.title ILIKE :q');
	});
});
