/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));

import { hataFeedIssueParams, loadHataFeedIssueCounts, loadHataFeedIssues } from '@/utility/hatafeed-issue-list.js';
import type { HataFeedIssueQuery } from '@/utility/hatafeed-issue-list.js';

const base: HataFeedIssueQuery = { projectId: 'p', tab: 'all', sort: 'new', category: null, includeClosed: false, createdById: null, query: '', unassigned: false, page: 0, pageSize: 50 };

beforeEach(() => { api.mockReset(); });

describe('hatafeed-issue-list', () => {
	test('引数：状態はまとめて渡し、次があるかを見るため1件多く頼む', () => {
		expect(hataFeedIssueParams(base)).toEqual({ projectId: 'p', sort: 'new', offset: 0, limit: 51, includeClosed: false });
		expect(hataFeedIssueParams({ ...base, tab: 'inProgress', sort: 'agreements', page: 2, pageSize: 10, category: 'bug', createdById: 'me', query: ' #148 ', unassigned: true })).toEqual({
			projectId: 'p', sort: 'agreements', offset: 20, limit: 11, includeClosed: false, statuses: ['inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'], category: 'bug', createdById: 'me', query: '#148', assignment: 'unassigned',
		});
		// 解決済みは受付終了のものも含む
		expect(hataFeedIssueParams({ ...base, tab: 'resolved' })).toMatchObject({ includeClosed: true, statuses: ['resolved'] });
		// 担当未定の「すべて」は、ホームの件数と同じく、まだ終わっていないものだけ。解決済みを選べば解決済みだけ
		expect(hataFeedIssueParams({ ...base, unassigned: true })).toMatchObject({ assignment: 'unassigned', includeClosed: false, statuses: ['open', 'planned', 'inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'] });
		expect(hataFeedIssueParams({ ...base, unassigned: true, tab: 'resolved' })).toMatchObject({ assignment: 'unassigned', statuses: ['resolved'] });
		// 100件は上限なので1件多く頼めない
		expect(hataFeedIssueParams({ ...base, pageSize: 100 })).toMatchObject({ limit: 100 });
	});

	test('ページ：1件多く届いたら次がある。余った1件は出さない', async () => {
		const rows = Array.from({ length: 11 }, (_, i) => ({ id: `i${i}` }));
		api.mockResolvedValue(rows);
		expect(await loadHataFeedIssues({ ...base, pageSize: 10 })).toMatchObject({ hasNext: true });
		expect((await loadHataFeedIssues({ ...base, pageSize: 10 })).issues).toHaveLength(10);
		api.mockResolvedValue(rows.slice(0, 10));
		expect((await loadHataFeedIssues({ ...base, pageSize: 10 })).hasNext).toBe(false);
		api.mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({ id: `i${i}` })));
		expect((await loadHataFeedIssues({ ...base, pageSize: 100 })).hasNext).toBe(true);
	});

	test('状態ごとの件数：対応中は次回修正・監視中も数え、解決済みは受付終了のものも含む', async () => {
		api.mockImplementation(async (_endpoint: string, params: { includeClosed: boolean }) => params.includeClosed
			? { total: 12, open: 3, planned: 1, inProgress: 2, nextFixConfirmed: 1, nextFixPlanned: 0, monitoring: 1, resolved: 4 }
			: { total: 8, open: 3, planned: 1, inProgress: 2, nextFixConfirmed: 1, nextFixPlanned: 0, monitoring: 1, resolved: 0 });
		expect(await loadHataFeedIssueCounts(base)).toEqual({ all: 8, open: 3, planned: 1, inProgress: 4, resolved: 4 });
		expect(api).toHaveBeenCalledTimes(2);
		api.mockClear();
		expect(await loadHataFeedIssueCounts({ ...base, includeClosed: true })).toMatchObject({ all: 12, resolved: 4 });
		expect(api).toHaveBeenCalledTimes(1);
		// 担当未定の「すべて」は、解決済み・見送りなどを数えない（一覧に出る数と同じ）
		api.mockImplementation(async () => ({ total: 9, open: 3, planned: 1, inProgress: 2, nextFixConfirmed: 1, nextFixPlanned: 0, monitoring: 1, resolved: 1 }));
		expect(await loadHataFeedIssueCounts({ ...base, unassigned: true })).toMatchObject({ all: 8, resolved: 1 });
		expect(await loadHataFeedIssueCounts(base)).toMatchObject({ all: 9 });
		// 2 つの件数は並べて頼む
		api.mockReset().mockReturnValue(new Promise(() => {}));
		void loadHataFeedIssueCounts(base);
		expect(api).toHaveBeenCalledTimes(2);
	});
});
