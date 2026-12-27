/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const shared = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const sharedx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { _hata: { _hatafeed: { _shared: shared, _emojiChangeCommon: shared, _notificationGroup: shared } } },
		tsx: { _hata: { _hatafeed: { _shared: sharedx, _notificationGroup: sharedx } } },
	} };
})().i18n));

import { buildHataFeedTodo, emojiTrail, issueTrail, loadHataFeedHome, mobileHataFeedTodo } from '@/utility/hatafeed-home-data.js';

const emoji = (id: string, status: string, extra: Partial<HataFeedEmojiRequest> = {}) => ({ id, status, name: id, ...extra }) as HataFeedEmojiRequest;

describe('hatafeed-home-data', () => {
	test('絵文字の軌跡：申請・承認・リジェクトと、読み上げの文（残りは審査中など）', () => {
		const group = emojiTrail([...Array.from({ length: 9 }, (_, i) => emoji(`a${i}`, 'approved')), ...Array.from({ length: 3 }, (_, i) => emoji(`r${i}`, 'rejected')), emoji('p', 'pending'), emoji('h', 'held')]);
		expect(group.stats.map(stat => [stat.label, stat.count, stat.tone])).toEqual([['申請', 14, 'text'], ['承認', 9, 'accent'], ['リジェクト', 3, 'sub']]);
		expect(group.bar.map(segment => segment.percent)).toEqual([64.3, 21.4]);
		expect(group.barLabel).toBe('申請 14件のうち、承認 9件・リジェクト 3件・審査中など 2件');
	});

	test('イシューの軌跡：未解決は受付中から監視中まで（見送り・受付終了は入れない）', () => {
		const group = issueTrail({ total: 11, open: 2, planned: 1, inProgress: 1, monitoring: 0, resolved: 7, wontfix: 0 });
		expect(group.stats.map(stat => [stat.label, stat.count])).toEqual([['作成', 11], ['解決済み', 7], ['未解決', 4]]);
		expect(group.barLabel).toBe('作成 11件のうち、解決済み 7件・未解決 4件');
		const withRest = issueTrail({ total: 5, open: 1, resolved: 2, wontfix: 2 });
		expect(withRest.barLabel).toBe('作成 5件のうち、解決済み 2件・未解決 1件・そのほか 2件');
		// 陽性対照：1件も無いときに 0 で割らない
		expect(issueTrail({ total: 0 }).bar.map(segment => segment.percent)).toEqual([0, 0]);
	});

	test('対応が必要：キャンバスの順（質問→保留→返信→審査→担当未定）。モデレーターの分は利用者には出さない', () => {
		const input = {
			questions: [{ issueId: 'i147', number: 147, title: 'カレンダーを週で見たい', count: 1 }],
			replies: [{ issueId: 'i148', number: 148, title: '下書きが消えることがある', count: 2 }],
			heldEmoji: [emoji('h1', 'held', { name: 'hmm', resolvedComment: '線の太さをそろえてほしい' } as Partial<HataFeedEmojiRequest>)],
			pendingEmoji: [emoji('p1', 'pending'), emoji('p2', 'pending')],
			pendingChanges: [{ id: 'c1' }] as never,
			unassigned: { count: 2, numbers: [148, 144, 140] },
		};
		const staff = buildHataFeedTodo({ ...input, isStaff: true });
		expect(staff.map(item => item.title)).toEqual(['モデレーターから質問', ':hmm: が保留になりました', '#148 に新しい返信 2件', '絵文字の審査 3件', '担当未定のイシュー 2件']);
		expect(staff[3].sub).toBe('画像の更新・取り下げ 1件');
		expect(staff[4].sub).toBe('#148・#144');
		// スマホは1行で、保留の絵文字が先
		expect(mobileHataFeedTodo(staff).map(item => item.short)).toEqual([':hmm: が保留になりました', '#147 にモデレーターから質問', '#148 に新しい返信 2件', '絵文字の審査 3件', '担当未定のイシュー 2件']);
		const user = buildHataFeedTodo({ ...input, isStaff: false });
		expect(user.map(item => item.title)).toEqual(['モデレーターから質問', ':hmm: が保留になりました', '#148 に新しい返信 2件']);
		expect(buildHataFeedTodo({ ...input, isStaff: true, pendingEmoji: [], pendingChanges: [] as never, unassigned: { count: 0, numbers: [] } }).map(item => item.key)).not.toContain('review');
	});

	test('読み込み：固定と受付終了は出さず、1つが失敗しても残りは出す。モデレーターだけ担当未定を読む', async () => {
		api.mockReset();
		const calls: [string, Record<string, unknown>][] = [];
		api.mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
			calls.push([endpoint, params]);
			if (endpoint === 'hata/feedback/notifications') throw new Error('down');
			if (endpoint === 'hata/feedback/issues/status-counts') return params.createdById ? { total: 3, resolved: 1, open: 2 } : { total: 5 };
			if (endpoint === 'hata/feedback/issues') return params.createdById ? [{ id: 'mine', number: 9, pinned: true, closed: true }] : params.assignment ? [{ id: 'u', number: 144, pinned: false }] : [{ id: 'p', pinned: true, closed: false, number: 1 }, { id: 'a', pinned: false, closed: false, number: 2 }, { id: 'c', pinned: false, closed: true, number: 3 }];
			if (endpoint === 'hata/feedback/emoji-requests') return [];
			return {};
		});
		const staff = await loadHataFeedHome({ projectId: 'project', userId: 'me', isStaff: true });
		expect(staff.notifications).toEqual([]);
		expect(staff.openTotal).toBe(5);
		expect(staff.issues.map(issue => issue.id)).toEqual(['a']);
		expect(staff.unassigned).toEqual({ count: 1, numbers: [144] });
		// やったことは、固定や受付終了の自分のイシューも出す
		expect(staff.mine).toEqual({ issues: [{ id: 'mine', number: 9, pinned: true, closed: true }], total: 3 });
		expect(staff.trail[1].stats[0].count).toBe(3);
		expect(calls.some(([endpoint, params]) => endpoint === 'hata/feedback/issues' && params.assignment === 'unassigned')).toBe(true);
		calls.length = 0;
		const user = await loadHataFeedHome({ projectId: 'project', userId: 'me', isStaff: false });
		expect(user.unassigned).toBeNull();
		// スマホはイシューの一覧と受付中の件数を出さないので、読まない
		const all = calls.length;
		calls.length = 0;
		const phone = await loadHataFeedHome({ projectId: 'project', userId: 'me', isStaff: false, issueList: false });
		expect(calls).toHaveLength(all - 2);
		expect(calls.some(([endpoint, params]) => endpoint.startsWith('hata/feedback/issues') && !params.createdById)).toBe(false);
		expect([phone.mine, phone.trail, phone.issues, phone.openTotal]).toEqual([user.mine, user.trail, [], 0]);
		expect(calls.some(([, params]) => params.assignment === 'unassigned')).toBe(false);
	});
});
