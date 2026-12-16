/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { ask, copy, day, digest, inRange, mutation, named, result } from './core.js';
import { audienceName, collectionLink, pages, recordsLink, stamp } from './library.js';
import { readLogs } from './hatady.js';
import { mediaKind, readSessions, readWorks } from './collection.js';
import { invalidated, listing, report } from './records.js';
import type { Intent, Resolution, Resolver } from './types.js';

type Parent = {
	id: string; title: string; label: string; type: 'work' | 'log' | 'session'; visibility: string; version: string; myReaction?: string | null;
};
type Comment = {
	id: string; logId?: string; sessionId?: string; workId?: string; userId: string; text: string; myReaction?: string | null;
	user?: { username: string }; createdAt: string; updatedAt?: string; spoiler?: boolean;
};
const detail = (t: Comment) => '@' + (t.user?.username || '—') + ' · ' + stamp(t.createdAt) + ' · ' + (t.spoiler ? copy.spoiler : t.text.slice(0, 90));

async function targets(d: Intent, signal: AbortSignal) {
	if (d.type === 'log') {
		const rows = await readLogs({ ...d, type: undefined }, signal);
		return rows.map(t => ({ id: t.id, name: t.title, label: [t.title, t.subject, stamp(t.studiedAt)].join(' · ') }));
	}
	const works = await readWorks(mediaKind(d), signal);
	if (d.type === 'work') return works.map(t => ({ id: t.id, name: t.title, label: [t.title, t.creator].filter(Boolean).join(' · ') }));
	const sessions = await readSessions(undefined, signal);
	return sessions.flatMap(t => {
		const work = works.find(w => w.id === t.workId);
		if (!work || !inRange(day(new Date(t.occurredAt)), d)) return [];
		return [{ id: t.id, name: work.title, label: [work.title, stamp(t.occurredAt)].join(' · ') }];
	});
}

// 一覧の情報を権限の根拠にせず、本文やリアクションを取得する前と送信直前に所有者と公開範囲を確認する。
async function parent(d: Intent, id: string, signal?: AbortSignal): Promise<Parent> {
	const type = d.type === 'session' || d.type === 'work' ? d.type : 'log';
	type Row = { id: string; userId: string; title?: string; updatedAt?: string; visibility: string; myReaction?: string | null; studiedAt?: string; occurredAt?: string };
	let row: Row;
	let title: string;
	if (type === 'log') {
		row = await misskeyApi('hata/hatady/logs/show', { logId: id }, undefined, signal) as Row;
		title = row.title || copy.records;
	} else if (type === 'work') {
		row = await misskeyApi('hata/hatady/media/works/show', { workId: id }, undefined, signal);
		title = row.title || copy.collection;
	} else {
		const response = await misskeyApi('hata/hatady/media/sessions/show', { sessionId: id }, undefined, signal) as { isMine: boolean; session: Row; work?: { title: string } };
		if (!response.isMine) throw invalidated();
		row = response.session;
		title = response.work?.title || copy.session;
	}
	if (!row.userId || row.userId !== $i?.id || row.id !== id) throw invalidated();
	const at = row.studiedAt || row.occurredAt;
	return { id, title, label: [title, at && stamp(at), audienceName(row.visibility)].filter(Boolean).join(' · '),
		visibility: row.visibility, type, myReaction: row.myReaction, version: await digest([id, type, title, row.userId, row.visibility, row.updatedAt, at, row.myReaction]) };
}

function ids(t: Parent) {
	return { workId: t.type === 'work' ? t.id : undefined, sessionId: t.type === 'session' ? t.id : undefined };
}

async function comments(t: Parent, signal?: AbortSignal): Promise<Comment[]> {
	if (t.type === 'log') {
		const rows = await misskeyApi('hata/hatady/comments', { logId: t.id }, undefined, signal) as Comment[];
		return rows.filter(c => c.logId === t.id);
	}
	const rows = await pages(async untilId => await misskeyApi('hata/hatady/media/comments/list', { ...ids(t), limit: 100, untilId }, undefined, signal) as Comment[], signal);
	return rows.filter(c => t.type === 'work' ? c.workId === t.id : c.sessionId === t.id);
}

export const hatadyComments: Resolver = async (d, ctx) => {
	const links = d.type === 'work' ? collectionLink : recordsLink;
	const target = named(await targets(d, ctx.signal), d);
	if (typeof target !== 'string') return target;
	const entry = await parent(d, target, ctx.signal);
	const isLog = entry.type === 'log';
	const commenting = d.verb === 'create' || d.verb === 'reply';
	const reactionList = d.verb === 'list' && d.option === 'reactions';
	const reacting = d.verb === 'react' || reactionList;
	let old: Comment | undefined;
	if (d.verb !== 'create' && (!reacting || d.field === 'comment')) {
		const mine = d.verb === 'edit' || d.verb === 'delete' || d.by === '@me';
		const rows = (await comments(entry, ctx.signal)).filter(t => !mine || t.userId === $i?.id);
		if (d.verb === 'list' && !reactionList) {
			return listing(copy.comment, [copy.date, copy.name, copy.comment, i18n.ts.reaction],
				rows.map(t => [stamp(t.createdAt), t.user?.username ?? '—', t.spoiler ? copy.spoiler : t.text, t.myReaction || '—']), links);
		}
		const selected = named(rows.map(t => ({ id: t.id, name: t.text, label: detail(t) })), { kind: d.kind, targetId: d.parentId, match: d.reference });
		if (typeof selected !== 'string') {
			if (selected.type !== 'question') return selected;
			return ask(copy.whichComment, undefined, selected.choices?.map(t => ({ label: t.label, patch: { parentId: t.patch.targetId, targetId: entry.id } })), 'text', { links });
		}
		old = rows.find(t => t.id === selected);
		if (!old) throw invalidated();
	}
	const commentId = old?.id;
	if (reactionList) {
		const rows = await pages(async untilId => {
			const params = { untilId, limit: 100, reaction: d.input || undefined };
			if (isLog) return await misskeyApi('hata/hatady/reactions/list', {
				...params, logId: commentId ? undefined : target, commentId,
			}, undefined, ctx.signal);
			return await misskeyApi('hata/hatady/media/reactions/list', {
				...params, targetType: commentId ? 'comment' : entry.type === 'work' ? 'work' : 'session', targetId: commentId || target,
			}, undefined, ctx.signal);
		}, ctx.signal);
		if (d.countOnly) {
			const counts = new Map<string, number>();
			for (const row of rows) counts.set(row.reaction, (counts.get(row.reaction) ?? 0) + 1);
			return result(entry.label, { links, table: {
				columns: [i18n.ts.reaction, copy.countLabel], rows: [[copy.totalLabel, rows.length], ...counts], barColumn: 1,
			} });
		}
		return listing(i18n.ts.reaction, [i18n.ts.reaction, i18n.ts.username, copy.date],
			rows.map(t => [t.reaction, '@' + t.user.username + (t.user.host ? '@' + t.user.host : ''), stamp(t.createdAt)]), links);
	}
	const version = old && await digest([old.id, old.text, old.updatedAt, old.myReaction, old.spoiler, old.userId]);

	async function check() {
		if ((await parent(d, entry.id)).version !== entry.version) throw invalidated();
		if (!commentId) return;
		const fresh = (await comments(entry)).find(t => t.id === commentId);
		if (!fresh || await digest([fresh.id, fresh.text, fresh.updatedAt, fresh.myReaction, fresh.spoiler, fresh.userId]) !== version) throw invalidated();
	}

	const label = entry.label + (old ? '\n' + detail(old) : '');
	if (reacting) {
		const was = old ? old.myReaction : entry.myReaction;
		const reaction = d.input?.trim();
		if (d.on && !reaction) return ask(copy.whichReaction, 'input');
		if (d.on && reaction && (reaction.length > 260 || !/^(?::[\w+-]+:|\p{Extended_Pictographic}\S*|\p{Regional_Indicator}{2})$/u.test(reaction))) return result(copy.invalidValue);
		if (!d.on && !was || d.on && was === reaction) return result(copy.noChanges);
		const view = report('Hatady', 'edit', label, [[i18n.ts.reaction, was || i18n.ts.none, d.on ? reaction : i18n.ts.none]], links);
		return mutation('hatadyComment.react', { target, commentId, reaction, on: d.on }, view.preview, async () => {
			await check();
			if (isLog) {
				const payload = { commentId, logId: commentId ? undefined : target };
				if (d.on) await misskeyApi('hata/hatady/reactions/create', { ...payload, reaction: reaction! });
				else await misskeyApi('hata/hatady/reactions/delete', payload);
			} else {
				const payload = { targetType: commentId ? 'comment' as const : entry.type as 'session' | 'work', targetId: commentId || target };
				if (d.on) await misskeyApi('hata/hatady/media/reactions/create', { ...payload, reaction: reaction! });
				else await misskeyApi('hata/hatady/media/reactions/delete', payload);
			}
			return { id: commentId || target, answer: view.answer };
		}, { confirm: true });
	}
	const text = d.comment?.trim();
	const deleting = d.verb === 'delete';
	if (!deleting && !text) return ask(copy.whatComment, 'comment', undefined, 'textarea', { links });
	if (text && text.length > 2048) return result(copy.invalidValue);
	const spoiler = d.spoiler ?? (!commenting && old?.spoiler) ?? false;
	if (d.verb === 'edit' && old?.text === text && !!old?.spoiler === spoiler) return result(copy.noChanges);
	if (!commenting && !commentId) return result(copy.noMatch, { links });
	const view = report('Hatady', commenting ? 'comment' : deleting ? 'delete' : 'edit', label,
		[[copy.comment, commenting ? null : old?.text, text], [copy.spoiler, null, !isLog && spoiler ? copy.on : null]], links);
	return mutation('hatadyComment.' + d.verb, { target, commentId, text, spoiler }, view.preview, async () => {
		await check();
		if (deleting) {
			if (isLog) await misskeyApi('hata/hatady/comments/delete', { commentId: commentId! });
			else await misskeyApi('hata/hatady/media/comments/delete', { commentId: commentId! });
		} else if (!commenting) {
			if (isLog) await misskeyApi('hata/hatady/comments/update', { commentId: commentId!, text: text! });
			else await misskeyApi('hata/hatady/media/comments/update', { commentId: commentId!, text: text!, spoiler });
		} else if (isLog) await misskeyApi('hata/hatady/comments/create', { logId: target, text: text!, replyId: commentId });
		else await misskeyApi('hata/hatady/media/comments/create', { ...ids(entry), text: text!, replyId: commentId, spoiler });
		return { id: commentId ?? target, answer: view.answer };
	}, { confirm: true, danger: deleting });
};
