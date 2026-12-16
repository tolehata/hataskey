/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import { host, instanceName } from '@@/js/config.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import * as os from '@/os.js';
import { isHataskeyTimelineAllowed } from '@/utility/hataskey-timeline-availability.js';
import { ask, contains, copy, digest, mutation, normalized, result } from './core.js';
import { filterHighlightNotes } from '@/utility/timeline-highlights.js';
import { isMutedUser } from '@/utility/muted-users.js';
import { invalidated, listing } from './records.js';
import type { Answer, Filters, Intent, NotePreview, Resolver } from './types.js';

type Note = entities.Note;
type Audience = 'public' | 'home' | 'followers';
const searchLinks = [{ label: i18n.ts.search, path: '/search' }];
const notifyLinks = [{ label: i18n.ts.notifications, path: '/my/notifications' }];
const noteLink = (id: string) => ({ label: copy.openNote, path: '/notes/' + id });

function local(value?: string) {
	return !value || ['.', host, instanceName, 'local'].some(s => normalized(s) === normalized(value));
}

export function allowedNote(note: Note): boolean {
	return !!note.user && note.user.host == null && !note.isHidden && note.visibility !== 'specified' &&
		(!note.renote || allowedNote(note.renote)) && (!note.reply || allowedNote(note.reply));
}

export function renoteAllowed(note: Note, userId: string): Audience[] {
	if (!allowedNote(note) || note.channelId) return [];
	if (note.visibility === 'public') return ['public', 'home', 'followers'];
	if (note.visibility === 'home') return ['home', 'followers'];
	if (note.visibility === 'followers' && note.userId === userId) return ['followers'];
	return [];
}

function dateFilter(f: Filters) {
	const from = f.from ? new Date(f.from + 'T00:00:00') : null;
	const end = f.to ? new Date(f.to + 'T00:00:00') : null;
	if (end) end.setDate(end.getDate() + 1);
	return { sinceDate: from ? from.getTime() - 1 : undefined, untilDate: end?.getTime() };
}

const name = (u: entities.UserLite) => '@' + u.username + (u.host ? '@' + u.host : '');

export const users: Resolver = async (d, ctx) => {
	const query = d.query?.trim().replace(/^@/, '');
	if (!query) return ask(copy.who, 'query');
	ctx.phase(copy.searching, true);
	const [text, server] = query.split('@');
	const matches = await misskeyApi('users/search', { query: text, limit: 35, origin: server ? local(server) ? 'local' : 'remote' : 'combined', detail: false }, undefined, ctx.signal);
	const visible = matches.filter(u => !server || normalized(u.host || host) === normalized(server) || !u.host && local(server)).slice(0, 10);
	return result(visible.length ? i18n.ts.users : copy.noMatch, {
		links: [...visible.map(u => ({ label: (u.name || u.username) + ' · ' + name(u), path: '/' + name(u) })), ...searchLinks],
	});
};

async function resolveAuthor(who: string | undefined, signal: AbortSignal) {
	if (!who) return undefined;
	if (who === '@me' || who === $i?.username) return $i?.id;
	const query = who.replace(/^@/, '');
	const found = await misskeyApi('users/search', { query, origin: 'local', detail: false, limit: 30 }, undefined, signal);
	const exact = found.filter(u => u.host == null && normalized(u.username) === normalized(query));
	if (exact.length === 1) return exact[0].id;
	const byName = found.filter(u => u.host == null && u.name && normalized(u.name) === normalized(query));
	return byName.length === 1 ? byName[0].id : null;
}

async function searchNotes(f: Filters, signal: AbortSignal) {
	const userId = await resolveAuthor(f.who, signal);
	if (userId === null || f.who && !userId) return [];
	const query = f.query || '';
	const params = { ...dateFilter(f), limit: 100 };
	const search = () => {
		if (f.scope === 'home') return misskeyApi('notes/timeline', params, undefined, signal);
		if (f.scope === 'ltl') return misskeyApi('notes/local-timeline', { ...params, withReplies: true }, undefined, signal);
		if (query) return misskeyApi('notes/search', { query, host: '.', userId, ...params }, undefined, signal);
		if (userId) return misskeyApi('users/notes', { ...params, userId, withReplies: true, withRenotes: true }, undefined, signal);
		return misskeyApi('notes/local-timeline', { ...params, withReplies: true }, undefined, signal);
	};
	const page = await search();
	const visible = filterHighlightNotes(page, { me: $i, hardMutedWords: $i?.hardMutedWords, isMutedUser });
	return visible.filter(n => allowedNote(n) && (!userId || n.userId === userId) &&
		(!query || query.split(/\s+/).every(word => contains([n.cw, n.text].join(' '), word))) &&
		(params.sinceDate == null || Date.parse(n.createdAt) > params.sinceDate) &&
		(params.untilDate == null || Date.parse(n.createdAt) < params.untilDate));
}

export const posts: Resolver = async (d, ctx) => {
	const f = { ...d.filters, query: d.query || d.filters?.query };
	if (!local(f.host) || f.scope && !['local', 'home', 'ltl'].includes(f.scope)) return result(copy.restricted);
	if (f.invalid) return result(copy.invalid);
	if (!f.query && !f.who && !f.from && !f.to && f.scope !== 'home' && f.scope !== 'ltl' && !d.all) return ask(copy.searchOptions, 'query', [
		{ label: i18n.ts.home, patch: { filters: { ...f, scope: 'home' } } },
		{ label: i18n.ts._timelines.local, patch: { filters: { ...f, scope: 'ltl' } } },
	]);
	if ((f.scope === 'ltl' || !f.who && !f.query && f.scope !== 'home') && !isHataskeyTimelineAllowed('local')) return result(copy.notAllowed);
	ctx.phase(copy.searching, true);
	const found = await searchNotes(f, ctx.signal);
	const scope = f.scope === 'home' ? i18n.ts.home : f.scope === 'ltl' ? i18n.ts._timelines.local : instanceName;
	const criteria = [scope, f.who && '@' + f.who, [f.from, f.to].filter(Boolean).join(' – '), f.query].filter(Boolean).join(' · ');
	const hint = f.scope === 'home' || f.scope === 'ltl' || !f.query && !f.who ? copy.recentOnly : copy.searchOptions;
	const answer = result((found.length ? criteria : copy.noMatch) + '\n' + hint, {
		summary: found.length ? copy.searched : copy.noMatch, notes: found.slice(0, 8).map(note => ({ note })), links: searchLinks,
	}, found.length === 1 ? { kind: 'note', targetId: found[0].id, list: true } : d);
	return answer;
};

const notificationTypes = i18n.ts._notification._types;
const exportNames = {
	antenna: i18n.ts.antennas, blocking: i18n.ts.blockedUsers, clip: i18n.ts.clips,
	customEmoji: i18n.ts.customEmojis, favorite: i18n.ts.favorites, following: i18n.ts.following,
	muting: i18n.ts.mutedUsers, note: i18n.ts.notes, userList: i18n.ts.lists,
} as const satisfies Record<(entities.Notification & { type: 'exportCompleted' })['exportedEntity'], string>;

// 実績と書き出しは内部名が届く。通常の通知と同じ訳を使い、未知の名前は表示しない。
function noticeBody(type: string, body?: string) {
	if (!body) return;
	if (type === 'achievementEarned') {
		const titles = i18n.ts._achievements._types;
		const key = '_' + body;
		return Object.hasOwn(titles, key) ? titles[key as keyof typeof titles].title : undefined;
	}
	if (type === 'exportCompleted') return Object.hasOwn(exportNames, body) ? exportNames[body as keyof typeof exportNames] : undefined;
	return body;
}

export const notifications: Resolver = async (d, ctx) => {
	const filter = d.type === 'reaction' || d.type === 'reply' ? d.type : undefined;
	const page = await misskeyApi('hata/hatabo/notifications', { id: ctx.turnId, type: filter }, undefined, ctx.signal);
	const matches = page.filter(n => (!filter || n.type === filter) && (d.status !== 'unread' && d.status !== 'read' || n.isRead === (d.status === 'read')));
	const shown = matches.slice(0, Math.min(100, d.limit || (d.countOnly ? 100 : 10)));
	const response = result(d.countOnly || shown.length
		? i18n.tsx._hata._hatabo.found({ name: i18n.ts.notifications, count: String(shown.length) })
		: copy.noMatch, {
		links: notifyLinks,
		notices: d.countOnly ? undefined : shown.map(n => ({
			at: n.createdAt, label: n.headline || (Object.hasOwn(notificationTypes, n.type)
				? notificationTypes[n.type as keyof typeof notificationTypes] : i18n.ts.notifications),
			actor: n.account ?? undefined, read: n.isRead, body: noticeBody(n.type, n.body), reaction: n.reaction, cw: n.cw, files: n.fileCount,
			path: n.noteId ? '/notes/' + n.noteId : n.type === 'achievementEarned' ? '/my/achievements' : n.link ?? (n.userId ? '/users/' + n.userId : '/my/notifications'),
		})),
	}, d);
	if (page.length === 100) response.answer.text += '\n' + copy.recentOnly;
	response.answer.summary = copy.checkedNotifications;
	return response;
};

function audience(d: Intent, original?: Note) {
	const initial = prefer.s.rememberNoteVisibility ? store.s.visibility : prefer.s.defaultNoteVisibility;
	const visibility = d.visibility ?? initial;
	const localOnly = !!(original?.localOnly || d.localOnly || (prefer.s.rememberNoteVisibility ? store.s.localOnly : prefer.s.defaultNoteLocalOnly));
	if (visibility !== 'followers' && visibility !== 'home' && visibility !== 'public') return null;
	return { visibility: visibility as Audience, localOnly };
}

function version(note: Note) {
	return digest([note.id, note.userId, note.text, note.cw, note.updatedAt, note.visibility, note.localOnly, note.fileIds,
		note.replyId, note.renoteId, note.channelId, note.deleteAt, note.disableRightClick]);
}

async function recheck(note: Note) {
	const current = await misskeyApi('notes/show', { noteId: note.id });
	if (current.id !== note.id || !allowedNote(current) || await version(current) !== await version(note)) throw invalidated();
	return current;
}

function posted(note: Note): Answer {
	return { text: copy.posted, notes: [{ note }], links: [noteLink(note.id)] };
}

export const notes: Resolver = async (d, ctx) => {
	const me = $i;
	if (!me) return result(copy.notAllowed);
	const verb = d.list ? 'list' : d.verb || 'create';
	if (d.visibility === 'specified' || d.recipient) return result(copy.noDM);
	if (d.visibility === 'private') return result(copy.privateNoteUnavailable);
	if (!local(d.host) || d.by?.includes('@') && d.by !== '@me') return result(copy.restricted);
	if (d.invalidDate) return result(copy.invalid);
	if (verb === 'create') {
		const text = d.title?.trim();
		if (!text) return ask(copy.whatNote, 'title', undefined, 'textarea');
		const scope = audience(d);
		if (!scope) return result(copy.noDM);
		const draft: NotePreview = { text, ...scope };
		return mutation('note.create', draft, { text: copy.postPreview, notes: [draft] }, async () => {
			const { createdNote } = await misskeyApi('notes/create', { text, ...scope });
			return { answer: posted(createdNote), id: createdNote.id, version: await version(createdNote) };
		}, { confirm: true });
	}

	const mine = verb !== 'renote';
	if (mine && d.by && !['@me', me.username].includes(d.by)) return result(copy.notAllowed);
	const items = d.targetId ? [await misskeyApi('notes/show', { noteId: d.targetId }, undefined, ctx.signal)] :
		await searchNotes({ query: d.match, who: mine ? '@me' : d.by, from: d.from, to: d.to, scope: mine ? 'local' : 'home' }, ctx.signal);
	const eligible = items.filter(n => allowedNote(n) && (!mine || n.userId === me.id));
	if (!eligible.length) return result(copy.noMatch, { links: searchLinks });
	if (verb === 'list') return result(copy.checkedNotes, { notes: eligible.slice(0, 8).map(note => ({ note })), links: eligible.length === 1 ? [noteLink(eligible[0].id)] : searchLinks }, {
		kind: 'note', list: true, targetId: eligible.length === 1 ? eligible[0].id : undefined,
	});
	if (!d.targetId && (eligible.length !== 1 || !d.match)) return ask(copy.chooseNote, undefined,
		eligible.slice(0, 8).map((n, i) => ({ label: String(i + 1) + ' · ' + name(n.user) + ' · ' + new Date(n.createdAt).toLocaleString(), patch: { targetId: n.id } })),
		'text', { notes: eligible.slice(0, 8).map(note => ({ note })) });
	const note = eligible[0];
	if (ctx.previous?.version && await version(note) !== ctx.previous.version) return result(copy.stale);
	const links = [noteLink(note.id)];
	if (verb === 'renote') {
		const allowed = renoteAllowed(note, me.id);
		if (!allowed.length) return result(copy.cannotRenote);
		const selected = audience(d, note);
		if (!selected || !allowed.includes(selected.visibility)) {
			return ask(copy.chooseAudience, undefined, allowed.map(value => ({ label: i18n.ts._visibility[value], patch: { visibility: value } })));
		}
		const payload = { renoteId: note.id, ...selected };
		return mutation('note.renote', payload, { text: i18n.ts.renote + ' · ' + i18n.ts._visibility[selected.visibility] + (selected.localOnly ? ' · ' + i18n.ts.localOnly : ''), notes: [{ note }], links }, async () => {
			const current = await recheck(note);
			if (!renoteAllowed(current, me.id).includes(selected.visibility)) throw invalidated();
			const { createdNote } = await misskeyApi('notes/create', payload);
			return { id: createdNote.id, answer: { text: i18n.ts.renoted, notes: [{ note }], links: [noteLink(createdNote.id)] } };
		}, { confirm: true });
	}
	if (verb === 'delete') {
		if (d.redraft && (note.poll || note.event || note.channelId || note.renoteId || note.replyId)) return result(copy.openInApp, { links });
		return mutation('note.delete', { id: note.id, redraft: d.redraft }, { text: d.redraft ? copy.deleteDraft : copy.deleteNote, notes: [{ note }], links }, async () => {
			const current = await recheck(note);
			if (current.userId !== me.id) throw invalidated();
			await misskeyApi('notes/delete', { noteId: note.id });
			if (d.redraft) void os.post({ initialNote: current, initialVisibility: current.visibility, initialLocalOnly: current.localOnly });
			return { id: note.id, answer: { text: d.redraft ? copy.deletedDraft : copy.deletedNote, notes: [{ note, deleted: true }] } };
		}, { confirm: true, danger: true });
	}
	if (verb !== 'edit') return result(copy.unsupported);
	if (!me.policies.canEditNote) return result(copy.notAllowed, { links });
	if (note.poll || note.event || note.deleteAt || note.renoteId || note.channelId || note.cw != null) {
		return result(copy.openInApp, { notes: [{ note }], links: [{ label: i18n.ts.edit, open: () => { void os.post({ initialNote: note, updateMode: true, renote: note.renote, reply: note.reply, channel: note.channel }); } }] });
	}
	const text = d.title?.trim();
	if (!text) return ask(copy.whatNote, 'title', undefined, 'textarea', { notes: [{ note }] });
	if (text === note.text) return result(copy.noChanges, { notes: [{ note }] });
	return mutation('note.edit', { noteId: note.id, text }, { text: copy.changeNote, notes: [{ text, previous: note.text || undefined, visibility: note.visibility, localOnly: note.localOnly }], links }, async () => {
		const current = await recheck(note);
		if (current.userId !== me.id) throw invalidated();
		await misskeyApi('notes/update', { noteId: note.id, text, cw: current.cw ?? null, fileIds: current.fileIds, disableRightClick: current.disableRightClick ?? false });
		// 更新自体が成功した後の再取得失敗を「未実行」として再送しない。
		const updated = await misskeyApi('notes/show', { noteId: note.id }).catch(() => null);
		if (!updated || !allowedNote(updated) || updated.userId !== me.id || updated.text !== text) {
			return { id: note.id, version: await version(note), answer: { text: i18n.ts.noteEdited, links } };
		}
		return { id: note.id, version: await version(updated), answer: { text: i18n.ts.noteEdited, notes: [{ note: updated }], links } };
	}, { confirm: true });
};
