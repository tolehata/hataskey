/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の審査（新しい絵文字／更新・取り下げ）の状態。正本はキャンバス HataFeedEmojiAdminPC / Mobile。
// 送る API と引数は前の審査（HataFeedEmojiApprove・HataFeedEmojiChangeReview。2026-11-25 に撤去）と同じ。
// 直した登録内容は、申請ごとに端末に残す（今までの下書きと同じ置き場所 hatafeed:emoji-review）。

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type { EmojiReviewFilter, EmojiReviewKind, EmojiReviewLogResponse, EmojiReviewResult, EmojiReviewStatus } from '@/utility/hatafeed-emoji-review.js';
import { readDeviceDraft, removeEmojiDraft, writeDeviceDraft } from '@/utility/hatafeed-emoji-draft.js';
import { isOpenReview } from '@/utility/hatafeed-emoji-review.js';
import { emojiChangeError } from '@/utility/hatafeed.js';
import { hataFeedNotify } from '@/utility/hatafeed-ui.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
const rActCopy = i18n.ts._hata._hatafeed._emojiReviewActions;
const reviewDoneX = i18n.tsx._hata._hatafeed._emojiReviewDone;

export type EmojiReviewFields = { name: string; license: string; category: string | null; tagsRaw: string; localOnly: boolean; isSensitive: boolean };

const DRAFT_ID = 'hatafeed:emoji-review';
const PAGE = 100;
const CLOSED_PAGE = 30;
const MAX_PAGES = 20;
const AUTOSAVE = 400;
const FAILED = rActCopy.failed;

type Counts = Partial<Record<EmojiReviewStatus, number>>;

export function emojiReviewFields(request: HataFeedEmojiRequest): EmojiReviewFields {
	return { name: request.name, license: request.license ?? '', category: request.category, tagsRaw: request.aliases.join(' '), localOnly: request.localOnly, isSensitive: request.isSensitive };
}

/** 端末に残した書きかけの形を確かめる */
function readFields(value: unknown): EmojiReviewFields | null {
	if (value == null || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.name !== 'string' || typeof raw.license !== 'string' || typeof raw.tagsRaw !== 'string') return null;
	return { name: raw.name, license: raw.license, tagsRaw: raw.tagsRaw, category: typeof raw.category === 'string' && raw.category !== '' ? raw.category : null, localOnly: raw.localOnly === true, isSensitive: raw.isSensitive === true };
}

/** 未処理と保留中を、あるだけ読む（新しい順） */
async function loadOpen<T extends { id: string; createdAt: string }>(endpoint: string): Promise<T[]> {
	const lists = await Promise.all((['pending', 'held'] as const).map(async status => {
		const rows: T[] = [];
		for (let page = 0; page < MAX_PAGES; page++) {
			const last = rows.at(-1);
			const next = await misskeyApi(endpoint as never, { status, limit: PAGE, ...(last ? { untilId: last.id } : {}) } as never) as unknown as T[];
			rows.push(...next);
			if (next.length < PAGE) break;
		}
		return rows;
	}));
	const seen = new Set<string>();
	return lists.flat().filter(row => !seen.has(row.id) && seen.add(row.id)).sort((a, b) => a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1);
}

/** 処理済みの一覧（承認済み・リジェクト・すべて）。30件ずつ */
function closedList<T extends { id: string }>(endpoint: string) {
	const rows = ref<T[]>([]);
	const loading = ref(false);
	const failed = ref(false);
	const hasMore = ref(false);
	let generation = 0;

	async function load(params: Record<string, unknown>, more: boolean): Promise<void> {
		const current = ++generation;
		const last = more ? rows.value.at(-1) : undefined;
		if (!more) rows.value = [];
		loading.value = true;
		failed.value = false;
		try {
			const next = await misskeyApi(endpoint as never, { ...params, limit: CLOSED_PAGE, ...(last ? { untilId: last.id } : {}) } as never) as unknown as T[];
			if (current !== generation) return;
			rows.value = [...rows.value, ...next] as typeof rows.value;
			hasMore.value = next.length === CLOSED_PAGE;
		} catch {
			if (current === generation) failed.value = true;
		} finally {
			if (current === generation) loading.value = false;
		}
	}

	function reset(): void { generation++; rows.value = []; hasMore.value = false; loading.value = false; failed.value = false; }

	return { rows, loading, failed, hasMore, load, reset };
}

export function useHataFeedEmojiReview(options: { kind: EmojiReviewKind; onChanged: () => void }) {
	const kind = ref<EmojiReviewKind>(options.kind);
	const counts = ref<{ add: Counts; change: Counts } | null>(null);
	const categories = ref<string[]>([]);
	const ready = ref(false);
	const failed = ref(false);
	let disposed = false;

	// ---- 新しい絵文字
	const open = ref<HataFeedEmojiRequest[]>([]);
	const filter = ref<EmojiReviewFilter>('pending');
	const query = ref('');
	const selectedId = ref<string | null>(null);
	const edits = reactive(new Map<string, EmojiReviewFields>());
	const comments = reactive(new Map<string, string>());
	const tally = ref<Record<EmojiReviewResult, number>>({ approved: 0, held: 0, rejected: 0 });
	const busy = ref(false);
	const error = ref('');
	const closed = closedList<HataFeedEmojiRequest>('hata/feedback/emoji-requests');
	let saveTimer: number | undefined;

	const closedFilter = computed(() => filter.value !== 'pending' && filter.value !== 'held');
	const search = computed(() => query.value.trim().replace(/:/gu, '').toLowerCase());
	const list = computed<HataFeedEmojiRequest[]>(() => closedFilter.value ? closed.rows.value as HataFeedEmojiRequest[]
		: open.value.filter(request => request.status === filter.value && (!search.value || request.name.toLowerCase().includes(search.value) || request.aliases.some(tag => tag.toLowerCase().includes(search.value)))));
	const current = computed<HataFeedEmojiRequest | null>(() => [...open.value, ...closed.rows.value as HataFeedEmojiRequest[]].find(request => request.id === selectedId.value) ?? open.value.find(request => request.status === 'pending') ?? open.value[0] ?? list.value[0] ?? null);
	const inQueue = computed(() => current.value != null && isOpenReview(current.value.status));
	const position = computed(() => open.value.findIndex(request => request.id === current.value?.id));
	// 未処理を見終わったら、集計を出す（キャンバスの allDone）
	const allDone = computed(() => ready.value && open.value.length === 0 && filter.value === 'pending');
	const fields = computed<EmojiReviewFields | null>(() => current.value ? edits.get(current.value.id) ?? emojiReviewFields(current.value) : null);
	const canApprove = computed(() => inQueue.value && !busy.value && (fields.value?.name.trim() ?? '') !== '');
	const openAdd = computed(() => counts.value ? (counts.value.add.pending ?? 0) + (counts.value.add.held ?? 0) : open.value.length);

	function addCount(id: EmojiReviewFilter): number {
		if (counts.value == null) return id === 'pending' || id === 'held' ? open.value.filter(request => request.status === id).length : 0;
		return id === 'all' ? Object.values(counts.value.add).reduce((sum, count) => sum + (count ?? 0), 0) : counts.value.add[id] ?? 0;
	}

	function patchFields(values: Partial<EmojiReviewFields>): void {
		const request = current.value;
		if (!request || !inQueue.value || busy.value) return;
		const next = { ...edits.get(request.id) ?? emojiReviewFields(request), ...values };
		if (JSON.stringify(next) === JSON.stringify(emojiReviewFields(request))) edits.delete(request.id);
		else edits.set(request.id, next);
		error.value = '';
	}

	const comment = computed({
		get: () => current.value ? comments.get(current.value.id) ?? '' : '',
		set: value => { if (current.value) comments.set(current.value.id, value); },
	});

	function saveDraft(): void {
		window.clearTimeout(saveTimer);
		const changes: Record<string, EmojiReviewFields> = {};
		for (const [id, value] of edits) changes[id] = value;
		if (Object.keys(changes).length === 0) removeEmojiDraft(DRAFT_ID);
		else writeDeviceDraft(DRAFT_ID, { changes, selectedId: selectedId.value ?? undefined });
	}

	watch(edits, () => {
		window.clearTimeout(saveTimer);
		saveTimer = window.setTimeout(saveDraft, AUTOSAVE);
	});

	let restored = false;

	/** 端末に残した書きかけは、最初に開いたときだけ戻す */
	function restoreDraft(): void {
		if (restored) return;
		restored = true;
		const stored = readDeviceDraft(DRAFT_ID) as { changes?: Record<string, unknown> } | null;
		if (stored?.changes == null || typeof stored.changes !== 'object') return;
		for (const request of open.value) {
			const value = readFields(stored.changes[request.id]);
			if (value && !edits.has(request.id)) edits.set(request.id, value);
		}
	}

	function select(id: string): void {
		if (busy.value) return;
		selectedId.value = id;
		error.value = '';
	}

	function step(offset: 1 | -1): void {
		if (busy.value || open.value.length === 0) return;
		const at = position.value < 0 ? 0 : (position.value + offset + open.value.length) % open.value.length;
		select(open.value[at].id);
	}

	function setFilter(id: EmojiReviewFilter): void {
		filter.value = id;
		if (closedFilter.value) void loadClosed(false);
	}

	async function loadClosed(more: boolean): Promise<void> {
		await closed.load({ ...(filter.value === 'all' ? {} : { status: filter.value }), ...(search.value ? { query: search.value } : {}) }, more);
	}

	watch(search, () => { if (closedFilter.value) void loadClosed(false); });

	async function loadCounts(): Promise<void> {
		try {
			const response = await misskeyApi('hata/feedback/emoji-reviews' as never, { limit: 0 } as never) as unknown as EmojiReviewLogResponse;
			if (!disposed) counts.value = response.queue;
		} catch {
			// 件数が取れなくても、審査は続けられる
		}
	}

	async function loadAdd(): Promise<void> {
		const rows = await loadOpen<HataFeedEmojiRequest>('hata/feedback/emoji-requests');
		if (disposed) return;
		open.value = rows;
		for (const id of [...edits.keys()]) if (!rows.some(row => row.id === id)) edits.delete(id);
		restoreDraft();
	}

	/** 開いているあいだに、ほかの人が処理していないか確かめる。保留中も続けて処理できる */
	async function ensureStillOpen(request: HataFeedEmojiRequest): Promise<boolean> {
		const latest = await misskeyApi('hata/feedback/emoji-requests', { id: request.id, limit: 1 }) as unknown as HataFeedEmojiRequest[];
		if (latest[0]?.status === 'pending' || latest[0]?.status === 'held') return true;
		hataFeedNotify(i18n.ts._hata._hatafeed._emojiApprove.alreadyProcessed);
		const at = position.value;
		open.value = open.value.filter(item => item.id !== request.id);
		edits.delete(request.id);
		selectedId.value = open.value[Math.min(Math.max(0, at), open.value.length - 1)]?.id ?? null;
		void loadCounts();
		options.onChanged();
		return false;
	}

	async function resolve(result: EmojiReviewResult): Promise<void> {
		const request = current.value;
		const value = fields.value;
		if (busy.value || !request || !value || !inQueue.value || (result === 'approved' && !canApprove.value)) return;
		busy.value = true;
		error.value = '';
		const reason = (comments.get(request.id) ?? '').trim();
		const registration = {
			category: value.category || null,
			aliases: value.tagsRaw.trim() ? value.tagsRaw.trim().split(/\s+/u) : [],
			license: value.license.trim() || null,
			localOnly: value.localOnly,
			isSensitive: value.isSensitive,
		};
		try {
			if (!await ensureStillOpen(request)) return;
			if (result === 'approved') await misskeyApi('hata/feedback/emoji-requests/approve', { requestId: request.id, name: value.name.trim(), ...registration });
			// 保留は「あとで続きから見る」ための状態なので、直した内容もサーバーへ残す
			else if (result === 'held') await misskeyApi('hata/feedback/emoji-requests/hold', { requestId: request.id, comment: reason || null, name: value.name.trim() || undefined, ...registration });
			else await misskeyApi('hata/feedback/emoji-requests/reject', { requestId: request.id, comment: reason || null });
			tally.value = { ...tally.value, [result]: tally.value[result] + 1 };
			// 自分の申請は、サーバーからの知らせが同じ画面に出る
			if (request.requestedBy?.id !== $i?.id) hataFeedNotify(reviewDoneX[result]({ name: request.name }));
			edits.delete(request.id);
			comments.delete(request.id);
			const at = position.value;
			const rest = open.value.filter(item => item.id !== request.id);
			if (result === 'held') {
				const [latest] = await (misskeyApi('hata/feedback/emoji-requests', { id: request.id, limit: 1 }) as unknown as Promise<HataFeedEmojiRequest[]>).catch((): HataFeedEmojiRequest[] => []);
				open.value = open.value.map(item => item.id === request.id ? latest ?? { ...item, ...registration, status: 'held', resolvedComment: reason || null } : item);
			} else {
				open.value = rest;
			}
			selectedId.value = (rest[at] ?? rest[0] ?? open.value[0])?.id ?? null;
			if (closedFilter.value) void loadClosed(false);
			void loadCounts();
			options.onChanged();
		} catch {
			error.value = FAILED;
		} finally {
			busy.value = false;
		}
	}

	// ---- 更新・取り下げ
	const chgOpen = ref<HataFeedEmojiChangeRequest[]>([]);
	const chgFilter = ref<EmojiReviewFilter>('pending');
	const chgSelectedId = ref<string | null>(null);
	const chgComments = reactive(new Map<string, string>());
	const chgAck = ref(false);
	const chgBusy = ref(false);
	const chgError = ref('');
	const chgClosed = closedList<HataFeedEmojiChangeRequest>('hata/feedback/emoji-change-requests');

	const chgClosedFilter = computed(() => chgFilter.value !== 'pending' && chgFilter.value !== 'held');
	const chgList = computed<HataFeedEmojiChangeRequest[]>(() => chgClosedFilter.value ? chgClosed.rows.value as HataFeedEmojiChangeRequest[] : chgOpen.value.filter(change => change.status === chgFilter.value));
	const chgCurrent = computed<HataFeedEmojiChangeRequest | null>(() => [...chgOpen.value, ...chgClosed.rows.value as HataFeedEmojiChangeRequest[]].find(change => change.id === chgSelectedId.value) ?? chgList.value[0] ?? chgOpen.value.find(change => isOpenReview(change.status)) ?? null);
	const chgCanResolve = computed(() => chgCurrent.value != null && isOpenReview(chgCurrent.value.status));
	const openChg = computed(() => counts.value ? (counts.value.change.pending ?? 0) + (counts.value.change.held ?? 0) : chgOpen.value.filter(change => isOpenReview(change.status)).length);
	const chgComment = computed({
		get: () => chgCurrent.value ? chgComments.get(chgCurrent.value.id) ?? '' : '',
		set: value => { if (chgCurrent.value) chgComments.set(chgCurrent.value.id, value); },
	});

	function chgCount(id: EmojiReviewFilter): number {
		if (counts.value == null) return id === 'pending' || id === 'held' ? chgOpen.value.filter(change => change.status === id).length : 0;
		return id === 'all' ? Object.values(counts.value.change).reduce((sum, count) => sum + (count ?? 0), 0) : counts.value.change[id] ?? 0;
	}

	function selectChg(id: string): void {
		if (chgBusy.value) return;
		chgSelectedId.value = id;
		chgAck.value = false;
		chgError.value = '';
	}

	function setChgFilter(id: EmojiReviewFilter): void {
		chgFilter.value = id;
		if (chgClosedFilter.value) void loadChgClosed(false);
	}

	async function loadChgClosed(more: boolean): Promise<void> { await chgClosed.load(chgFilter.value === 'all' ? {} : { status: chgFilter.value }, more); }

	async function loadChg(): Promise<void> {
		const rows = await loadOpen<HataFeedEmojiChangeRequest>('hata/feedback/emoji-change-requests');
		if (!disposed) chgOpen.value = rows;
	}

	/** いまの内容に読み直す（処理したあと・ほかの人が先に処理していたとき） */
	async function refreshChg(id: string): Promise<void> {
		const [latest] = await (misskeyApi('hata/feedback/emoji-change-requests', { id, limit: 1 }) as unknown as Promise<HataFeedEmojiChangeRequest[]>).catch((): HataFeedEmojiChangeRequest[] => []);
		if (!latest || disposed) return;
		chgOpen.value = chgOpen.value.some(item => item.id === id) ? chgOpen.value.map(item => item.id === id ? latest : item) : chgOpen.value;
		chgClosed.rows.value = chgClosed.rows.value.map(item => item.id === id ? latest : item) as typeof chgClosed.rows.value;
	}

	async function resolveChg(result: EmojiReviewResult): Promise<void> {
		const change = chgCurrent.value;
		if (chgBusy.value || !change || !chgCanResolve.value || (result === 'approved' && !chgAck.value)) return;
		const reason = (chgComments.get(change.id) ?? '').trim();
		if (result !== 'approved' && !reason) { chgError.value = rActCopy.commentRequired; return; }
		chgBusy.value = true;
		chgError.value = '';
		try {
			const params = { requestId: change.id, expectedUpdatedAt: change.updatedAt, comment: reason };
			if (result === 'approved') await misskeyApi('hata/feedback/emoji-change-requests/approve', params);
			else if (result === 'held') await misskeyApi('hata/feedback/emoji-change-requests/hold', params);
			else await misskeyApi('hata/feedback/emoji-change-requests/reject', params);
			if (change.requestedBy?.id !== $i?.id) hataFeedNotify((change.kind === 'withdraw'
				? { approved: reviewDoneX.withdrawApproved, held: reviewDoneX.withdrawHeld, rejected: reviewDoneX.withdrawRejected }
				: { approved: reviewDoneX.updateApproved, held: reviewDoneX.updateHeld, rejected: reviewDoneX.updateRejected })[result]({ name: change.name }));
			chgComments.delete(change.id);
			chgAck.value = false;
			const at = chgList.value.findIndex(item => item.id === change.id);
			const next = chgList.value.filter(item => item.id !== change.id && isOpenReview(item.status))[Math.max(0, at)] ?? chgOpen.value.find(item => item.id !== change.id && item.status === 'pending');
			await refreshChg(change.id);
			chgSelectedId.value = next?.id ?? change.id;
			void loadCounts();
			options.onChanged();
		} catch (failure) {
			chgAck.value = false;
			chgError.value = emojiChangeError(failure);
			await refreshChg(change.id);
		} finally {
			chgBusy.value = false;
		}
	}

	// ---- 全体
	function setKind(id: EmojiReviewKind): void { kind.value = id; }

	async function load(): Promise<void> {
		failed.value = false;
		const [add, chg] = await Promise.allSettled([loadAdd(), loadChg(), loadCounts()]);
		if (disposed) return;
		failed.value = add.status === 'rejected' || chg.status === 'rejected';
		ready.value = true;
	}

	/** 見終わったあとの読み直し（キャンバスの「リセット」の場所） */
	async function reload(): Promise<void> {
		tally.value = { approved: 0, held: 0, rejected: 0 };
		await load();
	}

	/** 開いたままの読み直し（タブに戻ったとき・ほかの画面で変わったとき）。書いている途中のものはそのまま */
	async function refresh(): Promise<void> {
		if (busy.value || chgBusy.value) return;
		await load();
		if (closedFilter.value) void loadClosed(false);
		if (chgClosedFilter.value) void loadChgClosed(false);
	}

	async function init(): Promise<void> {
		const [list_] = await Promise.all([
			(misskeyApi('hata/feedback/emoji-categories', {}) as unknown as Promise<string[]>).catch((): string[] => []),
			load(),
		]);
		if (!disposed) categories.value = list_;
	}

	/** 通知から開くとき。処理済みなら、その申請を読んで見せる */
	async function focus(id: string, change: boolean): Promise<void> {
		kind.value = change ? 'chg' : 'add';
		if (change) {
			if (!chgOpen.value.some(item => item.id === id)) {
				const [found] = await (misskeyApi('hata/feedback/emoji-change-requests', { id, limit: 1 }) as unknown as Promise<HataFeedEmojiChangeRequest[]>).catch((): HataFeedEmojiChangeRequest[] => []);
				if (!found || disposed) return;
				chgOpen.value = [found, ...chgOpen.value.filter(item => item.id !== id)];
			}
			selectChg(id);
			return;
		}
		if (!open.value.some(item => item.id === id)) {
			const [found] = await (misskeyApi('hata/feedback/emoji-requests', { id, limit: 1 }) as unknown as Promise<HataFeedEmojiRequest[]>).catch((): HataFeedEmojiRequest[] => []);
			if (!found || disposed) return;
			if (isOpenReview(found.status)) open.value = [found, ...open.value];
			else { filter.value = 'all'; await loadClosed(false); if (!closed.rows.value.some(item => item.id === id)) closed.rows.value = [found, ...closed.rows.value] as typeof closed.rows.value; }
		}
		select(id);
	}

	onBeforeUnmount(() => {
		disposed = true;
		window.clearTimeout(saveTimer);
		if (ready.value && !failed.value) saveDraft();
	});

	return reactive({
		kind, counts, categories, ready, failed, openAdd, openChg, setKind, init, reload, refresh, focus, loadCounts,
		open, filter, query, list, current, inQueue, position, allDone, fields, canApprove, comment, tally, busy, error, closedFilter,
		closedLoading: closed.loading, closedFailed: closed.failed, closedHasMore: closed.hasMore,
		addCount, patchFields, select, step, setFilter, loadClosed, resolve,
		chgOpen, chgFilter, chgList, chgCurrent, chgCanResolve, chgComment, chgAck, chgBusy, chgError, chgClosedFilter,
		chgClosedLoading: chgClosed.loading, chgClosedFailed: chgClosed.failed, chgClosedHasMore: chgClosed.hasMore,
		chgCount, selectChg, setChgFilter, loadChgClosed, resolveChg,
	});
}

export type HataFeedEmojiReviewState = ReturnType<typeof useHataFeedEmojiReview>;
