/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import { useGlobalEvent } from '@/events.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { mutedUsersRevision } from '@/utility/muted-users.js';
import { chatSessionKey } from '@/ui/chat/keys.js';
import type { Notice } from './session.js';
import type { Activity } from './activity.js';
import type { ChatItem } from './layout-model.js';
import { canRetainThread, pageSize, readNotes, readSync, subscribe, shouldAppendPost, visibleNotes } from './timeline-source.js';
import type { Note, NotePage } from './timeline-source.js';

export type ChatRow = { key: string; at: number } & (
	{ type: 'note'; note: Note } | { type: 'activity'; row: Activity } | { type: 'notice'; notice: Notice }
);

type LoadMode = 'initial' | 'refresh' | 'older' | 'sync';
const copy = i18n.ts._hata._uiC;
const noteLimit = pageSize * 5;
const unreadLimit = 100;

function editTime(note: Note) {
	return note.updatedAt ? Date.parse(note.updatedAt) || 0 : 0;
}

export function useChatTimeline(item: () => ChatItem, scroller: Ref<HTMLElement | null>, body: Ref<HTMLElement | null>) {
	const session = inject(chatSessionKey)!;
	const { log, positions, unread, offline } = session;
	const id = item().id;
	const isThread = id.startsWith('note:');
	const originId = isThread ? id.slice(5) : undefined;
	const seed = Math.floor(Math.random() * 2147483646) + 1;
	const notes = shallowRef<Note[]>([]);
	// 表示時刻の前後や再読み込みに関係なく、実際に届いて未読の投稿者だけを並べる。
	const unreadAuthors = unread.get(id) ?? shallowReactive(new Map<string, Note['user']>());
	const newAvatars = computed(() => {
		const authors = new Map<string, Note['user']>();
		for (const user of unreadAuthors.values()) {
			authors.delete(user.id);
			authors.set(user.id, user);
		}
		return Array.from(authors, ([id, user]) => ({ id, user })).slice(-3).reverse();
	});

	function markRead() {
		unreadAuthors.clear();
		unread.delete(id);
	}

	function reconcileUnread(list: Note[]) {
		if (!unreadAuthors.size) return;
		const visible = new Set(list.map(note => note.id));
		for (const key of unreadAuthors.keys()) if (!visible.has(key)) unreadAuthors.delete(key);
		if (!unreadAuthors.size) unread.delete(id);
	}

	const error = ref<LoadMode | null>(null);
	const loading = ref(false);
	const more = ref(false);
	const bottom = ref(!unreadAuthors.size);
	const active = ref(true);
	const revision = ref(0);
	const deleted = new Set<string>();
	let sequence = 0;
	let request: AbortController | undefined;
	let deferredSync = false;
	// 再接続直後に届く配信は、切断前の範囲とつながった証拠にはならない。
	let beforeDisconnect: Set<string> | undefined;
	// 古いページを読んでいるときは表示中の範囲を保ち、最新へ戻る操作で取り直す。
	let newerOutside = false;
	let duringReset: Map<string, Note> | undefined;
	let cursor: string | undefined;
	let seen = 0;
	let stop: (() => void) | undefined;
	let observer: ResizeObserver | undefined;
	let fetching = false;
	let arrival: Activity | null = null;
	let incomingTimer: number | undefined;
	const rows = computed<ChatRow[]>(() => {
		const list = notes.value.map((note): ChatRow => ({ type: 'note', key: note.id, note, at: Date.parse(note.createdAt) }));
		for (const row of log.entries) {
			if (row.scope === id) list.push({ key: 'op-' + row.id, type: 'activity', row, at: row.createdAt });
		}
		for (const notice of session.notices.value) {
			if (notice.scope === id) list.push({ key: 'nt-' + notice.toast.id, type: 'notice', notice, at: notice.createdAt });
		}
		return list.sort((a, b) => a.at - b.at);
	});

	function atBottom() {
		if (newerOutside) return false;
		const el = scroller.value;
		return !el || el.scrollHeight - el.clientHeight - el.scrollTop < 72;
	}

	function scroll() {
		const el = scroller.value;
		if (!el || !active.value || fetching) return;
		bottom.value = atBottom();
		positions.set(id, el.scrollTop);
		if (bottom.value) markRead();
	}

	function end() {
		const el = scroller.value;
		if (!el || !active.value || newerOutside) return;
		el.scrollTop = el.scrollHeight;
		markRead();
		bottom.value = true;
	}

	async function jumpToEnd() {
		if (newerOutside) await load('refresh');
		else end();
	}

	// notes/replies は ID の降順。再取得が完了した範囲だけを置き換え、
	// それより古い返信、会話の祖先、同期中に届いた投稿は残す。
	function reconcileReplies(page: NotePage, known: ReadonlySet<string>) {
		const visible = new Set(page.notes.map(n => n.id));
		const hidden = new Set(page.pageIds.filter(key => !visible.has(key)));
		for (const key of hidden) duringReset?.delete(key);
		notes.value = notes.value.filter(n => {
			if (n.replyId !== originId || visible.has(n.id)) return true;
			if (hidden.has(n.id)) return false;
			if (!known.has(n.id) || duringReset?.has(n.id)) return true;
			return page.more && (!page.cursor || n.id < page.cursor);
		});
	}

	function merge(incoming: Note[], mode: LoadMode | 'live' = 'live', detached = false) {
		const replace = mode === 'initial' || mode === 'refresh' || (detached && bottom.value && !newerOutside);
		if (replace) newerOutside = false;
		if (originId && deleted.has(originId)) return;
		const current = new Map(notes.value.map(n => [n.id, n]));
		const byId = replace ? new Map<string, Note>() : new Map(current);
		for (const n of incoming) {
			if (deleted.has(n.id) || (n.renoteId && deleted.has(n.renoteId) && !n.text)) continue;
			const old = byId.get(n.id) ?? current.get(n.id);
			// 同じページ内の重複、遅れて届いた応答、配信中の編集にも同じ比較を使う。
			if (!old || editTime(n) > editTime(old) || (replace && editTime(n) === editTime(old))) byId.set(n.id, n);
			else byId.set(n.id, old);
		}
		const list = Array.from(byId.values());
		if (mode === 'sync' && (newerOutside || (!bottom.value && (detached || list.length > noteLimit)))) {
			// 読んでいる範囲の編集だけ反映し、新着で表示位置を押し出さない。
			notes.value = notes.value.map(note => byId.get(note.id) ?? note);
			newerOutside = true;
			return;
		}
		if (list.length <= noteLimit) {
			notes.value = list;
			return;
		}

		// 返信欄の親は常に残す。トレンドは日時順ではなく API のページ順を使う。
		const candidates = list.filter(n => n.id !== originId);
		const keep = noteLimit - (originId && byId.has(originId) ? 1 : 0);
		if (id !== 'trending') candidates.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
		const older = mode === 'older';
		const removed = new Set((older ? candidates.slice(0, -keep) : candidates.slice(keep)).map(n => n.id));
		notes.value = list.filter(n => !removed.has(n.id));
		if (older) {
			newerOutside = true;
			bottom.value = false;
		} else {
			// 次の「以前のノート」は画面から外れた直後の投稿から再開する。
			cursor = candidates[keep - 1]?.id;
			more.value = true;
		}
	}

	// 再取得中の配信と投稿は、上限で現在の画面に入らなくても応答に合流させる。
	function keepDuringReset(note: Note) {
		if (!duringReset) return;
		duringReset.set(note.id, note);
		if (duringReset.size > noteLimit) duringReset.delete(duringReset.keys().next().value!);
	}

	function receive(note: Note) {
		if (deleted.has(note.id)) return;
		const current = notes.value.find(n => n.id === note.id);
		if (current) {
			if (editTime(note) > editTime(current)) merge([note]);
			return;
		}
		if (unreadAuthors.has(note.id)) return;
		keepDuringReset(note);
		if (active.value && session.progress.value && !arrival) {
			arrival = log.begin(id, 'read', copy.loadingNew, true);
			incomingTimer = window.setTimeout(() => {
				if (arrival) log.complete(arrival, copy.readNotes);
				arrival = null;
			}, 400);
		}
		const stay = active.value && bottom.value && session.live.value;
		if (!stay) {
			unreadAuthors.set(note.id, note.user);
			if (unreadAuthors.size > unreadLimit) unreadAuthors.delete(unreadAuthors.keys().next().value!);
			unread.set(id, unreadAuthors);
			bottom.value = false;
			if (newerOutside || notes.value.length >= noteLimit) {
				newerOutside = true;
				return;
			}
		}
		merge([note]);
		if (stay) void nextTick(end);
	}

	function post(note: Note) {
		if (shouldAppendPost(item(), note)) {
			keepDuringReset(note);
			merge([note]);
			void nextTick(jumpToEnd);
		}
	}

	async function retry() {
		if (error.value && !loading.value) await load(error.value, false);
	}

	function resume() {
		if (active.value && !offline.value && !loading.value) void load(error.value ?? (notes.value.length ? 'sync' : 'initial'), true);
		else deferredSync = true;
	}

	async function load(mode: LoadMode = 'initial', automatic = mode === 'initial' || mode === 'sync') {
		if (id === 'hatady') return;
		if (loading.value && mode !== 'initial') {
			if (mode === 'sync') deferredSync = true;
			return;
		}
		request?.abort();
		request = new AbortController();
		deferredSync = false;
		const token = ++sequence;
		const older = mode === 'older';
		const reset = mode === 'initial' || mode === 'refresh';
		const text = isThread ? copy.loadingThread : older ? copy.loadingOld : copy.loadingNotes;
		const row = !automatic || session.progress.value ? log.begin(id, 'read', text, automatic) : null;
		duringReset = reset || mode === 'sync' ? new Map() : undefined;
		loading.value = true;
		error.value = null;
		try {
			const known = mode === 'sync' ? beforeDisconnect ?? new Set(notes.value.map(n => n.id)) : undefined;
			const page = known
				? await readSync(item(), seed, known, newerOutside ? pageSize : noteLimit, request.signal)
				: await readNotes(item(), seed, older ? cursor : undefined, older ? seen : 0, request.signal);
			if (token !== sequence || (originId && deleted.has(originId))) return;
			const detached = 'detached' in page && page.detached === true;
			if (!older && !offline.value) beforeDisconnect = undefined;
			const el = scroller.value;
			const oldHeight = el?.scrollHeight ?? 0;
			const oldY = el?.scrollTop ?? 0;
			// 上から挿入し、同時に下から取り除く場合にも、読んでいた行を基準に戻す。
			const top = older ? el?.getBoundingClientRect().top ?? 0 : 0;
			const anchor = older && body.value ? Array.from(body.value.querySelectorAll<HTMLElement>(':scope > [data-chat-note]'))
				.find(node => node.getBoundingClientRect().bottom > top) : undefined;
			const anchorY = anchor?.getBoundingClientRect().top ?? 0;
			fetching = true;
			if (originId && known) reconcileReplies(page, known);
			if (mode !== 'sync' || (isThread && !page.more) || (detached && bottom.value && !newerOutside)) {
				seen = older ? seen + page.seen : page.seen;
				cursor = page.cursor;
				more.value = page.more;
			}
			merge(duringReset ? [...page.notes, ...duringReset.values()] : page.notes, mode, detached);
			duringReset = undefined;
			if (reset && !page.more) reconcileUnread(notes.value);
			if (reset) revision.value++;
			if (row) log.complete(row, copy.readNotes);
			await nextTick();
			if (token !== sequence || !el || !active.value) return;
			if (older) {
				const delta = anchor?.isConnected ? anchor.getBoundingClientRect().top - anchorY : el.scrollHeight - oldHeight;
				el.scrollTop = oldY + delta;
			} else if (mode === 'initial' && (positions.has(id) || unreadAuthors.size)) el.scrollTop = positions.get(id) ?? 0;
			else if (reset || bottom.value) end();
			bottom.value = atBottom();
			if (bottom.value) markRead();
		} catch (reason) {
			if (token !== sequence) return;
			if (isThread && !canRetainThread(reason)) {
				notes.value = [];
				more.value = false;
				newerOutside = false;
				markRead();
			}
			error.value = mode;
			if (row) log.complete(row, copy.loadFailed, 'failed');
		} finally {
			if (token === sequence) {
				loading.value = false;
				fetching = false;
				request = undefined;
				duringReset = undefined;
				if (deferredSync && !error.value) resume();
			} else if (row) log.remove(row);
		}
	}

	function connect() {
		stop?.();
		stop = id === 'hatady' ? undefined : subscribe(item(), receive);
	}

	watch(() => {
		const t = item();
		return [t.withRenotes, t.withReplies, t.onlyFiles, t.localOnly, t.hideBots].join('|');
	}, () => {
		notes.value = [];
		markRead();
		positions.delete(id);
		connect();
		void load();
	});
	watch([mutedUsersRevision, () => $i?.hardMutedWords, () => prefer.s['simpleUi.hideBotsInTimeline'], () => prefer.s['simpleUi.botAllowlist']], () => {
		notes.value = visibleNotes(item(), notes.value);
		if (originId && !notes.value.some(n => n.id === originId)) notes.value = [];
		reconcileUnread(notes.value);
		resume();
	}, { deep: true });
	watch(offline, (off, before) => {
		if (off) beforeDisconnect ??= new Set(notes.value.map(n => n.id));
		else if (before) resume();
	}, { flush: 'sync' });
	useGlobalEvent('noteDeleted', noteId => {
		deleted.add(noteId);
		if (deleted.size > noteLimit + unreadLimit) deleted.delete(deleted.keys().next().value!);
		if (originId === noteId) {
			notes.value = [];
			more.value = false;
			markRead();
			return;
		}
		unreadAuthors.delete(noteId);
		notes.value = notes.value.filter(n => {
			if (n.renoteId !== noteId || n.text) return n.id !== noteId;
			unreadAuthors.delete(n.id);
			return false;
		});
	});
	useGlobalEvent('noteRemovedFromAntenna', (antennaId, noteId) => {
		if (id !== 'antenna:' + antennaId) return;
		duringReset?.delete(noteId);
		unreadAuthors.delete(noteId);
		notes.value = notes.value.filter(n => n.id !== noteId);
	});
	onMounted(() => {
		if (body.value) {
			observer = new ResizeObserver(() => {
				if (bottom.value && active.value && !fetching && id !== 'hatady') end();
			});
			observer.observe(body.value);
		}
		connect();
		void load();
	});
	onDeactivated(() => {
		active.value = false;
		// KeepAlive がすでに DOM を切り離すと scrollTop が 0 で返る。
		const el = scroller.value;
		if (el && (el.isConnected || !positions.has(id))) positions.set(id, el.scrollTop);
	});
	onActivated(async () => {
		if (active.value) return;
		active.value = true;
		await nextTick();
		if (scroller.value) scroller.value.scrollTop = positions.get(id) ?? scroller.value.scrollHeight;
		if (isThread || deferredSync || error.value) resume();
	});
	onBeforeUnmount(() => {
		sequence++;
		request?.abort();
		stop?.();
		observer?.disconnect();
		window.clearTimeout(incomingTimer);
		if (arrival) log.remove(arrival);
	});
	return { rows, notes, newAvatars, active, bottom, more, loading, error, revision, session, scroll, end, jumpToEnd, post, load, retry };
}
