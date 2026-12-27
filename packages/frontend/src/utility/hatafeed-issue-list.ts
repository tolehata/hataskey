/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインのイシューの一覧（並べ替え・絞り込み・件数・ページ送り）。
// 正本はキャンバス HataFeedPC の statusTabs・sortDefs・catMenu・authorMenu。一覧の API は sort を渡すと固定を先頭に並べ、offset でページを送る。

import type { HataFeedCategory, HataFeedStatus } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedStatusTab } from '@/utility/hatafeed-look.js';
import { HATAFEED_ACTIVE_STATUSES } from '@/utility/hatafeed-home-data.js';
import { HATAFEED_STATUS_TABS } from '@/utility/hatafeed-look.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const sortCopy = i18n.ts._hata._hatafeed._issueSort;

export type HataFeedIssueSort = 'new' | 'old' | 'updated' | 'agreements' | 'comments';

export const HATAFEED_ISSUE_SORTS: readonly { id: HataFeedIssueSort; label: string; icon: HataFeedIconName }[] = [
	{ id: 'new', label: sortCopy.newest, icon: 'down' },
	{ id: 'old', label: sortCopy.oldest, icon: 'up' },
	{ id: 'updated', label: sortCopy.recentlyUpdated, icon: 'clock' },
	{ id: 'agreements', label: sortCopy.mostLiked, icon: 'heart' },
	{ id: 'comments', label: sortCopy.mostComments, icon: 'reply' },
];

export const HATAFEED_ISSUE_PAGE_SIZES = [10, 50, 100] as const;
/** スマホの表示件数（キャンバスの perOpts）。 */
export const HATAFEED_MOBILE_PAGE_SIZES = [5, 10, 20] as const;

export type HataFeedIssueQuery = {
	projectId: string | null;
	tab: HataFeedStatusTab;
	sort: HataFeedIssueSort;
	category: HataFeedCategory | null;
	includeClosed: boolean;
	createdById: string | null;
	query: string;
	unassigned: boolean;
	page: number;
	pageSize: number;
};

/** 解決済みは受付終了のものも含めて探す（キャンバスと同じ）。 */
function closedFor(query: Pick<HataFeedIssueQuery, 'tab' | 'includeClosed'>): boolean {
	return query.includeClosed || query.tab === 'resolved';
}

/** 絞り込む状態。「担当未定」の「すべて」は、ホームの件数と同じく、まだ終わっていないものだけ（解決済みのタブを選べば、解決済みも見られる）。 */
function statusesFor(query: Pick<HataFeedIssueQuery, 'tab' | 'unassigned'>): readonly HataFeedStatus[] {
	if (query.tab === 'all') return query.unassigned ? HATAFEED_ACTIVE_STATUSES : [];
	return HATAFEED_STATUS_TABS.find(tab => tab.id === query.tab)?.statuses ?? [];
}

/** 一覧の API に渡す引数。次のページがあるかを知るため、1件多く頼む。 */
export function hataFeedIssueParams(query: HataFeedIssueQuery): Record<string, unknown> {
	const statuses = statusesFor(query);
	return {
		projectId: query.projectId,
		sort: query.sort,
		offset: query.page * query.pageSize,
		limit: Math.min(100, query.pageSize + (query.pageSize < 100 ? 1 : 0)),
		includeClosed: closedFor(query),
		...(statuses.length > 0 ? { statuses: [...statuses] } : {}),
		...(query.category != null ? { category: query.category } : {}),
		...(query.createdById != null ? { createdById: query.createdById } : {}),
		...(query.query.trim() ? { query: query.query.trim() } : {}),
		...(query.unassigned ? { assignment: 'unassigned' } : {}),
	};
}

/** 1ページ分を読む。100件のときは1件多く頼めないので、100件埋まっていれば次があるとみなす。 */
export async function loadHataFeedIssues(query: HataFeedIssueQuery): Promise<{ issues: HataFeedHomeIssue[]; hasNext: boolean }> {
	const rows = await misskeyApi('hata/feedback/issues', hataFeedIssueParams(query) as never) as unknown as HataFeedHomeIssue[];
	if (query.pageSize >= 100) return { issues: rows, hasNext: rows.length >= 100 };
	return { issues: rows.slice(0, query.pageSize), hasNext: rows.length > query.pageSize };
}

type Counts = Record<'total' | HataFeedStatus, number>;

/** 状態のカプセルの件数。すべて・受付中などは今の絞り込みどおり、解決済みは受付終了のものも数える。 */
export async function loadHataFeedIssueCounts(query: HataFeedIssueQuery): Promise<Record<HataFeedStatusTab, number>> {
	const params = (includeClosed: boolean) => ({
		projectId: query.projectId, includeClosed,
		...(query.category != null ? { category: query.category } : {}),
		...(query.createdById != null ? { createdById: query.createdById } : {}),
		...(query.query.trim() ? { query: query.query.trim() } : {}),
		...(query.unassigned ? { assignment: 'unassigned' } : {}),
	});
	const count = (includeClosed: boolean) => misskeyApi('hata/feedback/issues/status-counts', params(includeClosed) as never) as unknown as Promise<Counts>;
	const baseRequest = count(query.includeClosed);
	const [base, withClosed] = await Promise.all([baseRequest, query.includeClosed ? baseRequest : count(true)]);
	const sum = (counts: Counts, statuses: readonly HataFeedStatus[]) => statuses.reduce((total, status) => total + (counts[status] ?? 0), 0);
	const all = query.unassigned ? sum(base, HATAFEED_ACTIVE_STATUSES) : base.total;
	return Object.fromEntries(HATAFEED_STATUS_TABS.map(tab => [tab.id, tab.id === 'all' ? all : sum(tab.id === 'resolved' ? withClosed : base, tab.statuses)])) as Record<HataFeedStatusTab, number>;
}
