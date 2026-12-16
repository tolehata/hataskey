/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'cherrypick-js';
import type { ChatItem } from './layout-model.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useStream } from '@/stream.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { $i } from '@/i.js';
import { isMutedUser } from '@/utility/muted-users.js';
import { filterHighlightNotes } from '@/utility/timeline-highlights.js';

export type Note = Misskey.entities.Note;
export const pageSize = 30;
export type NotePage = { notes: Note[]; more: boolean; cursor?: string; seen: number; pageIds: string[] };

// サーバーの公開範囲判定に加え、返信元・引用先・リノート元にも通常のミュートを適用する。
export function visibleNotes(item: ChatItem, notes: Note[]) {
	const hideBots = item.hideBots ?? prefer.s['simpleUi.hideBotsInTimeline'];
	const botAllowlist = prefer.s['simpleUi.botAllowlist'] ?? [];
	return filterHighlightNotes(notes, { me: $i, hardMutedWords: $i?.hardMutedWords, hideBots, botAllowlist, isMutedUser });
}

export function accepts(item: ChatItem, note: Note) {
	const author = note.user;
	if (!author || note.isHidden) return false;
	if (item.id.startsWith('note:')) return visibleNotes(item, [note]).length > 0;
	if (item.localOnly && author.host != null) return false;
	const pure = Misskey.note.isPureRenote(note);
	const shown = pure && note.renote ? note.renote : note;
	if (shown.isHidden || !shown.user) return false;
	if (item.localOnly && (shown.user.host != null || shown.renote?.user?.host != null || shown.reply?.user?.host != null)) return false;
	if (options(item).withFiles && !shown.files?.length) return false;
	if (!options(item).withRenotes && pure) return false;
	if (item.withReplies === false && note.replyId) return false;
	if ((item.hideBots ?? prefer.s['simpleUi.hideBotsInTimeline']) && author.isBot && !prefer.s['simpleUi.botAllowlist']?.includes(author.id)) return false;
	return visibleNotes(item, [note]).length > 0;
}

function options(item: ChatItem) {
	return {
		withRenotes: item.withRenotes ?? store.s.tl.filter.withRenotes,
		withFiles: item.id === 'media' || (item.onlyFiles ?? store.s.tl.filter.onlyFiles) || undefined,
	};
}

class HiddenThreadError extends Error {}

// 通信断と一時的なサーバー障害だけは直前の会話を維持する。
// 非表示の応答や認可エラーでは、再試行中も古い本文や返信先を出さない。
export function canRetainThread(error: unknown) {
	if (error instanceof HiddenThreadError) return false;
	if (error && typeof error === 'object' && 'code' in error) {
		return error.code === 'INTERNAL_ERROR' || error.code === 'RATE_LIMIT_EXCEEDED';
	}
	return error instanceof Error;
}

export async function readNotes(item: ChatItem, seed: number, untilId?: string, offset = 0, signal?: AbortSignal): Promise<NotePage> {
	const [source, id] = item.id.split(':');
	const params = { limit: pageSize, untilId, ...options(item) };
	let notes: Note[];
	switch (source) {
		case 'home': notes = await misskeyApi('notes/timeline', params, undefined, signal); break;
		case 'local':
		case 'media': notes = await misskeyApi('notes/local-timeline', { ...params, withReplies: params.withFiles ? false : item.withReplies }, undefined, signal); break;
		case 'social': notes = await misskeyApi('notes/hybrid-timeline', { ...params, withReplies: params.withFiles ? false : item.withReplies }, undefined, signal); break;
		case 'global': notes = await misskeyApi('notes/global-timeline', params, undefined, signal); break;
		case 'bubble': notes = await misskeyApi('notes/bubble-timeline', params, undefined, signal); break;
		case 'list': notes = await misskeyApi('notes/user-list-timeline', { ...params, listId: id }, undefined, signal); break;
		case 'antenna': notes = await misskeyApi('antennas/notes', { antennaId: id, limit: pageSize, untilId }, undefined, signal); break;
		case 'channel': notes = await misskeyApi('channels/timeline', { channelId: id, limit: pageSize, untilId }, undefined, signal); break;
		case 'trending': notes = await misskeyApi('notes/trending', { seed, limit: pageSize, offset }, undefined, signal); break;
		case 'note': {
			const origin = await misskeyApi('notes/show', { noteId: id }, undefined, signal);
			if (!accepts(item, origin)) throw new HiddenThreadError('Note hidden');
			const [parents, replies] = await Promise.all([
				origin.replyId && !untilId ? misskeyApi('notes/conversation', { noteId: id, limit: 30 }, undefined, signal) : [],
				misskeyApi('notes/replies', { noteId: id, limit: pageSize, untilId }, undefined, signal),
			]);
			notes = [...parents, origin, ...replies];
			return { notes: visibleNotes(item, notes), more: replies.length === pageSize, cursor: replies.at(-1)?.id, seen: replies.length, pageIds: replies.map(n => n.id) };
		}
		default: throw new Error('Unknown timeline');
	}
	return { notes: notes.filter(n => accepts(item, n)), more: notes.length === pageSize, cursor: notes.at(-1)?.id, seen: notes.length, pageIds: notes.map(n => n.id) };
}

// 切断前の範囲に重なるまで各ページの末尾から続きをたどる。毎回返る会話の親は境界にしない。
// 表示上限までたどってもつながらなかったら、新しい連続範囲の末尾を「以前のノート」の起点にする。
export async function readSync(item: ChatItem, seed: number, known: ReadonlySet<string>, limit: number, signal: AbortSignal) {
	let page = await readNotes(item, seed, undefined, 0, signal);
	const notes = [...page.notes];
	const pageIds = [...page.pageIds];
	let seen = page.seen;
	const cursors = new Set<string>();
	while (page.more && !page.pageIds.some(id => known.has(id))) {
		if (seen >= limit || !known.size) return { ...page, notes, pageIds, seen, detached: true };
		if (!page.cursor || cursors.has(page.cursor)) throw new Error('Timeline cursor did not advance');
		cursors.add(page.cursor);
		signal.throwIfAborted();
		page = await readNotes(item, seed, page.cursor, seen, signal);
		notes.push(...page.notes);
		pageIds.push(...page.pageIds);
		seen += page.seen;
	}
	return { ...page, notes, pageIds, seen, detached: false };
}

export function subscribe(item: ChatItem, receive: (n: Note) => void) {
	const [source, id] = item.id.split(':');
	const stream = useStream();
	const params = options(item);
	const connect = () => {
		switch (source) {
			case 'home': return stream.useChannel('homeTimeline', params);
			case 'media':
			case 'local': return stream.useChannel('localTimeline', { ...params, withReplies: params.withFiles ? false : item.withReplies });
			case 'social': return stream.useChannel('hybridTimeline', { ...params, withReplies: params.withFiles ? false : item.withReplies });
			case 'global': return stream.useChannel('globalTimeline', params);
			case 'bubble': return stream.useChannel('bubbleTimeline', params);
			case 'list': return stream.useChannel('userList', { ...params, listId: id });
			case 'antenna': return stream.useChannel('antenna', { antennaId: id });
			case 'channel': return stream.useChannel('channel', { channelId: id });
			default: return null;
		}
	};
	const channel = connect();
	if (!channel) return;
	channel.on('note', note => { if (accepts(item, note)) receive(note); });
	return () => channel.dispose();
}

export function shouldAppendPost(item: ChatItem, n: Note) {
	if (n.userId !== $i?.id) return false;
	const [type, id] = item.id.split(':');
	if (type === 'note') return n.replyId === id && accepts(item, n);
	if (!accepts(item, n)) return false;
	if (type === 'channel') return n.channelId === id;
	if (n.channelId) return false;
	if (type === 'home' || type === 'social') return true;
	if (type === 'media') return !!n.files?.length && n.visibility === 'public';
	return (type === 'local' || type === 'global') && n.visibility === 'public';
}
