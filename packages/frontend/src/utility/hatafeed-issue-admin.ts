/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): HataFeed の新しいデザインの「イシューの管理」（キャンバス HataFeedIssueAdminPC / Mobile の一覧・本文・管理）。
// 選んだイシューの変更（状態・カテゴリ・優先度・固定・解決メモ）は、保存を押すまで下書きとして持つ。別のイシューへ移っても下書きは残す。
// 受付の終了と再開・削除・担当者・コメントの印は、押したときにすぐ反映する。

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { Ref } from 'vue';
import type { HataFeedCategory, HataFeedEditableStatus, HataFeedPriority, HataFeedStatus } from '@/utility/hatafeed.js';
import { hfPlainName } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import type { HataFeedIssueComment, HataFeedIssueDetail } from '@/utility/use-hatafeed-issue.js';
import { HATAFEED_STATUS_ICON } from '@/utility/hatafeed-look.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const issueAdminCopy = i18n.ts._hata._hatafeed._issueAdminData;
const issueAdminCopyX = i18n.tsx._hata._hatafeed._issueAdminData;

export type HataFeedAdminFilter = 'new' | 'unassigned' | 'answered' | 'all';

export const HATAFEED_ADMIN_FILTERS: readonly { id: HataFeedAdminFilter; label: string; icon: HataFeedIconName }[] = [
	{ id: 'new', label: issueAdminCopy.new, icon: 'sparkle' },
	{ id: 'unassigned', label: issueAdminCopy.unassigned, icon: 'userQuestion' },
	{ id: 'answered', label: issueAdminCopy.answered, icon: 'reply' },
	{ id: 'all', label: issueAdminCopy.all, icon: 'list' },
];

/** 管理の画面では「次回修正予定」を別のアイコンで見分ける（キャンバスの HF_SICON） */
export const HATAFEED_ADMIN_STATUS_ICON: Record<HataFeedStatus, HataFeedIconName> = { ...HATAFEED_STATUS_ICON, nextFixPlanned: 'nextPlan' };

/** 解決メモを書く状態 */
export function hataFeedNeedsNote(status: HataFeedStatus): boolean { return status === 'resolved' || status === 'wontfix'; }

export type HataFeedAdminRow = HataFeedHomeIssue & { priority?: HataFeedPriority };
export type HataFeedAdminDraft = { status: HataFeedStatus; category: HataFeedCategory; priority: HataFeedPriority; pinned: boolean; note: string };
type Counts = Record<'total' | HataFeedStatus, number>;

/** 一度に読む数。下まで来たら「さらに表示」 */
const PAGE = 50;
/** 固定のイシューは一覧の先頭に並ぶ。件数から引くために見る数 */
const PINNED_SCAN = 20;
/** 最近のコメントに出す数 */
export const HATAFEED_ADMIN_COMMENTS = 10;
const TOAST_MS = 2600;

/** 一覧の API に渡す引数。新着＝受付中、担当未定・回答ありは API の絞り込み、すべては受付終了のものも含める。 */
export function hataFeedAdminParams(filter: HataFeedAdminFilter, projectId: string | null, query: string, offset: number): Record<string, unknown> {
	return {
		projectId, sort: 'new', offset, limit: PAGE,
		...(filter === 'new' ? { statuses: ['open'] } : {}),
		...(filter === 'unassigned' ? { assignment: 'unassigned' } : {}),
		...(filter === 'answered' ? { answered: true } : {}),
		...(filter === 'all' ? { includeClosed: true } : {}),
		...(query.trim() ? { query: query.trim() } : {}),
	};
}

/** 新着と担当未定には、固定のイシュー（使い方など）を出さない（キャンバスの inFilter）。 */
export function hataFeedAdminVisible(filter: HataFeedAdminFilter, issue: HataFeedAdminRow): boolean {
	return !(issue.pinned && (filter === 'new' || filter === 'unassigned'));
}

export function hataFeedAdminDraft(issue: HataFeedIssueDetail): HataFeedAdminDraft {
	return { status: issue.status, category: issue.category, priority: issue.priority ?? 'normal', pinned: issue.pinned === true, note: issue.resolutionNote ?? '' };
}

/** 変えたところだけを送る（状態を送ると通知が飛ぶので、変えていなければ送らない）。 */
export function hataFeedAdminPatch(draft: HataFeedAdminDraft, saved: HataFeedAdminDraft): Record<string, unknown> {
	return {
		...(draft.status !== saved.status ? { status: draft.status } : {}),
		...(draft.category !== saved.category ? { category: draft.category } : {}),
		...(draft.priority !== saved.priority ? { priority: draft.priority } : {}),
		...(draft.pinned !== saved.pinned ? { pinned: draft.pinned } : {}),
		...(draft.note !== saved.note ? { resolutionNote: draft.note } : {}),
	};
}

/** 「@名前」「名前」「@名前@サーバー」を、ユーザーを探す引数に直す。 */
export function hataFeedUserQuery(text: string): { username: string; host: string | null } | null {
	const matched = /^@?([\w-]+(?:\.[\w-]+)*)(?:@([\w.-]+))?$/u.exec(text.trim());
	return matched ? { username: matched[1], host: matched[2] ?? null } : null;
}

export type HataFeedAdminToast = { text: string; error: boolean };

/** 画面の中の短いお知らせ（2.6秒）。イシュー・書き出し・プロジェクトで共通 */
export function useHataFeedAdminToast() {
	const toast = ref<HataFeedAdminToast | null>(null);
	let timer: number | undefined;

	function flash(text: string, error = false): void {
		window.clearTimeout(timer);
		toast.value = { text, error };
		timer = window.setTimeout(() => { toast.value = null; }, TOAST_MS);
	}

	onBeforeUnmount(() => window.clearTimeout(timer));
	return { toast, flash };
}

export function useHataFeedIssueAdmin(options: {
	projectId: Readonly<Ref<string | null>>;
	active: Readonly<Ref<boolean>>;
	/** 一覧と詳細を並べているとき。先頭のイシューを選んでおく（詳細を重ねて出す画面では、選ぶまで読まない） */
	autoSelect: Readonly<Ref<boolean>>;
	flash: (text: string, error?: boolean) => void;
	onChanged: () => void;
}) {
	const filter = ref<HataFeedAdminFilter>('new');
	const query = ref('');
	const rows = ref<HataFeedAdminRow[]>([]);
	const loading = ref(true);
	const hasMore = ref(false);
	const counts = ref<Record<HataFeedAdminFilter, number>>({ new: 0, unassigned: 0, answered: 0, all: 0 });
	let fetched = 0;
	let listGeneration = 0;
	let countGeneration = 0;

	const selectedId = ref<string | null>(null);
	const detailLoading = ref(false);
	const detailError = ref(false);
	const issue = ref<HataFeedIssueDetail>(null);
	const canManage = ref(false);
	const canAssign = ref(false);
	const assignees = ref<Misskey.entities.UserLite[]>([]);
	const comments = ref<HataFeedIssueComment[]>([]);
	const drafts = ref<Record<string, HataFeedAdminDraft>>({});
	const busy = ref(false);
	const assignText = ref('');
	const assignError = ref(false);
	let detailGeneration = 0;

	const saved = computed<HataFeedAdminDraft | null>(() => issue.value ? hataFeedAdminDraft(issue.value) : null);
	const draft = computed<HataFeedAdminDraft | null>(() => issue.value && saved.value ? drafts.value[issue.value.id] ?? saved.value : null);
	const patch = computed(() => draft.value && saved.value ? hataFeedAdminPatch(draft.value, saved.value) : {});
	const dirty = computed(() => Object.keys(patch.value).length > 0);
	const recentComments = computed(() => comments.value.slice(-HATAFEED_ADMIN_COMMENTS));

	async function loadCounts(): Promise<void> {
		const request = ++countGeneration;
		const projectId = options.projectId.value;
		if (projectId == null) return;
		const count = (params: Record<string, unknown>) => misskeyApi('hata/feedback/issues/status-counts', { projectId, ...params } as never) as unknown as Promise<Counts>;
		try {
			const [open, unassigned, answered, all, head] = await Promise.all([
				count({}), count({ assignment: 'unassigned' }), count({ answered: true }), count({ includeClosed: true }),
				misskeyApi('hata/feedback/issues', { projectId, sort: 'new', limit: PINNED_SCAN } as never) as unknown as Promise<HataFeedAdminRow[]>,
			]);
			if (request !== countGeneration) return;
			const pinned = head.filter(row => row.pinned);
			counts.value = {
				new: Math.max(0, open.open - pinned.filter(row => row.status === 'open').length),
				unassigned: Math.max(0, unassigned.total - pinned.filter(row => (row.assignees ?? []).length === 0).length),
				answered: answered.total,
				all: all.total,
			};
		} catch { /* 件数が読めなくても、一覧はそのまま使える */ }
	}

	async function loadRows(more = false): Promise<void> {
		const request = ++listGeneration;
		if (options.projectId.value == null) { rows.value = []; loading.value = false; return; }
		loading.value = true;
		try {
			const batch = await misskeyApi('hata/feedback/issues', hataFeedAdminParams(filter.value, options.projectId.value, query.value, more ? fetched : 0) as never) as unknown as HataFeedAdminRow[];
			if (request !== listGeneration) return;
			fetched = (more ? fetched : 0) + batch.length;
			hasMore.value = batch.length >= PAGE;
			const visible = batch.filter(row => hataFeedAdminVisible(filter.value, row));
			const known = new Set(more ? rows.value.map(row => row.id) : []);
			rows.value = [...(more ? rows.value : []), ...visible.filter(row => !known.has(row.id))];
			selectFirst();
		} catch {
			if (request === listGeneration && !more) { rows.value = []; hasMore.value = false; }
		} finally {
			if (request === listGeneration) loading.value = false;
		}
	}

	function selectFirst(): void {
		if (options.autoSelect.value && selectedId.value == null && rows.value.length > 0) selectedId.value = rows.value[0].id;
	}

	async function loadDetail(): Promise<void> {
		const id = selectedId.value;
		const request = ++detailGeneration;
		detailError.value = false;
		assignText.value = '';
		assignError.value = false;
		if (issue.value?.id !== id) { issue.value = null; comments.value = []; assignees.value = []; }
		if (id == null) return;
		detailLoading.value = true;
		try {
			const [shown, list] = await Promise.all([
				misskeyApi('hata/feedback/issues/show', { issueId: id }),
				misskeyApi('hata/feedback/comments', { issueId: id, limit: 100 }),
			]) as unknown as [{ issue: HataFeedIssueDetail; canManage: boolean; canAssign?: boolean; moderators?: Misskey.entities.UserLite[] }, HataFeedIssueComment[]];
			if (request !== detailGeneration) return;
			issue.value = shown.issue;
			canManage.value = shown.canManage;
			canAssign.value = shown.canAssign === true;
			assignees.value = shown.moderators ?? [];
			comments.value = list;
		} catch {
			if (request === detailGeneration) { issue.value = null; comments.value = []; detailError.value = true; }
		} finally {
			if (request === detailGeneration) detailLoading.value = false;
		}
	}

	async function reload(): Promise<void> { await Promise.all([loadRows(), loadCounts(), loadDetail()]); }

	/** 開いたとき。詳細は、選んだときに読む */
	async function init(): Promise<void> { await Promise.all([loadRows(), loadCounts()]); }

	/** 一覧の行を、読み直さずに今の値へそろえる。 */
	function syncRow(): void {
		const current = issue.value;
		if (!current) return;
		rows.value = rows.value.map(row => row.id === current.id ? { ...row, status: current.status, category: current.category, priority: current.priority, pinned: current.pinned, closed: current.closed, assignees: [...assignees.value] } : row);
	}

	function changed(): void {
		syncRow();
		void loadCounts();
		options.onChanged();
	}

	function setFilter(next: HataFeedAdminFilter): void {
		if (filter.value === next) return;
		filter.value = next;
		void loadRows();
	}

	function setDraft(values: Partial<HataFeedAdminDraft>): void {
		if (!issue.value || !draft.value) return;
		drafts.value = { ...drafts.value, [issue.value.id]: { ...draft.value, ...values } };
	}

	function setStatus(status: HataFeedEditableStatus): void { setDraft({ status }); }

	function dropDraft(id: string): void {
		const { [id]: _removed, ...rest } = drafts.value;
		drafts.value = rest;
	}

	function revert(): void { if (issue.value) dropDraft(issue.value.id); }

	/** 同じイシューへの操作を重ねない。終わるまでに別のイシューへ移ったら、画面の値は変えない。 */
	async function run(action: (target: HataFeedIssueDetail) => Promise<void>, failed: string): Promise<boolean> {
		const target = issue.value;
		if (!target || busy.value) return false;
		busy.value = true;
		try {
			await action(target);
			return true;
		} catch {
			options.flash(failed, true);
			return false;
		} finally {
			busy.value = false;
		}
	}

	async function save(): Promise<void> {
		const values = { ...patch.value };
		if (Object.keys(values).length === 0) return;
		await run(async target => {
			const updated = await misskeyApi('hata/feedback/issues/update', { issueId: target.id, ...values } as never) as unknown as HataFeedIssueDetail;
			dropDraft(target.id);
			if (issue.value?.id === target.id) Object.assign(issue.value, values, { resolutionNote: updated.resolutionNote ?? null });
			options.flash(issueAdminCopyX.saved({ number: target.number }));
			changed();
		}, issueAdminCopy.couldNotSaveChanges);
	}

	async function toggleClose(): Promise<void> {
		await run(async target => {
			const close = !target.closed;
			await misskeyApi('hata/feedback/issues/close', { issueId: target.id, close });
			// 受付を終了すると状態は「受付終了」に、再開すると「受付中」になる（API の動き）。書きかけの状態はここで捨てる
			dropDraft(target.id);
			if (issue.value?.id === target.id) Object.assign(issue.value, { closed: close, status: close ? 'closed' : 'open' });
			options.flash((close ? issueAdminCopyX.closedFlash : issueAdminCopyX.reopenedFlash)({ number: target.number }));
			changed();
		}, issueAdminCopy.closeFailed);
	}

	async function remove(): Promise<boolean> {
		return await run(async target => {
			await misskeyApi('hata/feedback/issues/delete', { issueId: target.id });
			dropDraft(target.id);
			const index = rows.value.findIndex(row => row.id === target.id);
			const next = rows.value[index + 1] ?? rows.value[index - 1] ?? null;
			rows.value = rows.value.filter(row => row.id !== target.id);
			fetched = Math.max(0, fetched - 1);
			if (selectedId.value === target.id) selectedId.value = next?.id ?? null;
			options.flash(issueAdminCopyX.deleted({ number: target.number }));
			void loadCounts();
			options.onChanged();
		}, issueAdminCopy.couldNotDeleteIssue);
	}

	async function addAssignee(): Promise<void> {
		const name = hataFeedUserQuery(assignText.value);
		if (!name) { assignError.value = true; return; }
		await run(async target => {
			const user = await (misskeyApi('users/show', name as never) as unknown as Promise<Misskey.entities.UserLite>).catch(() => null);
			if (!user) { assignError.value = true; return; }
			if (!assignees.value.some(item => item.id === user.id)) {
				await misskeyApi('hata/feedback/moderators/grant', { issueId: target.id, userId: user.id });
				if (issue.value?.id === target.id) assignees.value = [...assignees.value, user];
				changed();
			}
			assignText.value = '';
			assignError.value = false;
			options.flash(issueAdminCopyX.assigneeAdded({ p: hfPlainName(user) }));
		}, issueAdminCopy.couldNotAddAssignee);
	}

	async function removeAssignee(user: Misskey.entities.UserLite): Promise<void> {
		await run(async target => {
			await misskeyApi('hata/feedback/moderators/revoke', { issueId: target.id, userId: user.id });
			if (issue.value?.id === target.id) assignees.value = assignees.value.filter(item => item.id !== user.id);
			options.flash(issueAdminCopyX.assigneeRemoved({ p: hfPlainName(user) }));
			changed();
		}, issueAdminCopy.couldNotRemoveAssignee);
	}

	async function toggleMark(comment: HataFeedIssueComment, mark: 'important' | 'question'): Promise<void> {
		try {
			const updated = await misskeyApi('hata/feedback/comments/mark', { commentId: comment.id, mark: comment.mark === mark ? null : mark });
			comment.mark = updated.mark;
			if (mark === 'question') void loadCounts();
		} catch {
			options.flash(issueAdminCopy.couldNotChangeMark, true);
		}
	}

	watch(options.projectId, () => {
		selectedId.value = null;
		drafts.value = {};
		void loadRows();
		void loadCounts();
	});
	watch(query, () => { void loadRows(); });
	watch(selectedId, () => { void loadDetail(); });
	watch(options.autoSelect, selectFirst);
	watch(options.active, active => { if (active) void reload(); });

	return reactive({
		filter, query, rows, loading, hasMore, counts,
		selectedId, detailLoading, detailError, issue, canManage, canAssign, assignees, recentComments, draft, dirty, busy, assignText, assignError,
		init, reload, loadMore: () => loadRows(true), setFilter, setDraft, setStatus, revert, save, toggleClose, remove, addAssignee, removeAssignee, toggleMark,
	});
}

export type HataFeedIssueAdmin = ReturnType<typeof useHataFeedIssueAdmin>;
