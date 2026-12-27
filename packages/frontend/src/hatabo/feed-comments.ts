/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { ask, contains, copy, digest, mutation, normalized, result } from './core.js';
import { stamp } from './library.js';
import { listing, invalidated, report } from './records.js';
import type { Intent, Link, Resolution, ResolveContext } from './types.js';

type Mark = 'important' | 'question' | null;
type Comment = {
	id: string; feedbackId: string; text: string; createdAt: string; updatedAt: string | null;
	user?: { id: string; username: string }; mark: Mark; myReaction: string | null;
};
type Issue = { issueId: string; title: string; link: Link[]; canManage: boolean; closed: boolean; recheck: (manage?: boolean) => Promise<void> };

const markLabel = (mark: Mark) => mark === 'important' ? copy.markImportant : mark === 'question' ? copy.markQuestion : i18n.ts.none;
const version = (c: Comment) => digest([c.id, c.feedbackId, c.user?.id, c.text, c.updatedAt, c.mark, c.myReaction]);
const label = (t: Comment) => [t.user?.username, stamp(t.createdAt), t.text.slice(0, 100)].filter(Boolean).join(' · ');

async function comments(issueId: string, signal?: AbortSignal) {
	const list: Comment[] = [];
	// API は古い順。先頭100件に見つからないときも、同名の別のコメントを選ばない。
	for (let i = 0; i < 5; i++) {
		const page = await misskeyApi('hata/feedback/comments', { issueId, limit: 100, sinceId: list.at(-1)?.id }, undefined, signal) as Comment[];
		if (page.length && page[0].id === list[0]?.id) break;
		list.push(...page);
		if (page.length < 100) break;
	}
	return list.filter(t => t.feedbackId === issueId);
}

export async function handleComments(d: Intent, ctx: ResolveContext, issue: Issue): Promise<Resolution> {
	const { issueId, title, link: links, canManage, closed } = issue;
	const page = (await comments(issueId, ctx.signal)).filter(c => d.by !== '@me' || c.user?.id === $i?.id);
	const visible = page.filter(t => contains(t.text, d.reference));
	if (d.verb === 'comments') {
		return listing(copy.comment, [copy.date, copy.name, copy.comment, copy.commentMark, i18n.ts.reaction],
			visible.reverse().map(t => [stamp(t.createdAt), t.user?.username ?? '—', t.text, markLabel(t.mark), t.myReaction ?? '—']), links);
	}
	if (d.verb === 'replyComment' && closed) return result(copy.closed, { links });
	const exact = d.reference ? visible.filter(t => normalized(t.text) === normalized(d.reference!)) : [];
	const item = d.parentId ? visible.find(t => t.id === d.parentId) : exact.length === 1 ? exact[0] : undefined;
	if (!item) {
		if (d.parentId) return result(copy.stale, { links });
		if (!visible.length) return result(copy.noMatch, { links });
		return ask(copy.whichComment, undefined, visible.slice(-12).reverse().map(c => ({
			label: label(c), patch: { parentId: c.id, targetId: issueId },
		})), 'text', { links });
	}
	const owns = !!$i && item.user?.id === $i.id;
	const manage = d.verb === 'deleteComment' || d.verb === 'markComment';
	if (manage && !owns && !canManage) return result(copy.notAllowed, { links });
	const commentId = item.id;
	const before = await version(item);

	async function recheck(needsManage = manage && !owns) {
		await issue.recheck(needsManage);
		const fresh = (await comments(issueId)).find(t => t.id === commentId);
		if (!fresh || await version(fresh) !== before) throw invalidated();
	}

	const subject = title + '\n' + label(item);
	if (d.verb === 'deleteComment') {
		const view = report(copy.comment, 'delete', title, [[copy.name, item.user?.username, null], [copy.comment, item.text, null]], links);
		return mutation('issue.deleteComment', { commentId }, view.preview, async () => {
			await recheck();
			await misskeyApi('hata/feedback/comments/delete', { commentId });
			return { id: commentId, answer: view.answer };
		}, { confirm: true, danger: true });
	}
	if (d.verb === 'replyComment') {
		const text = d.comment?.trim();
		if (!text) return ask(copy.whatComment, 'comment', undefined, 'textarea', { links });
		if (text.length > 8192) return result(copy.invalidValue);
		const payload = { issueId, replyToId: commentId, text };
		const view = report(copy.comment, 'comment', subject, [[i18n.ts.reply, null, text]], links);
		return mutation('issue.replyComment', payload, view.preview, async () => {
			await recheck();
			const reply = await misskeyApi('hata/feedback/comments/create', payload) as Comment;
			return { id: reply.id, answer: view.answer };
		}, { confirm: true });
	}
	if (d.verb === 'markComment') {
		if (!d.type) return ask(copy.chooseMark, undefined, [
			{ label: copy.markImportant, patch: { type: 'important' } },
			...(canManage ? [{ label: copy.markQuestion, patch: { type: 'question' } }] : []),
			{ label: i18n.ts.none, patch: { type: 'none' } },
		], 'text', { links });
		const mark = d.type === 'important' || d.type === 'question' ? d.type : null;
		if (mark === item.mark) return result(copy.noChanges, { links });
		// 「質問」は起票者へモデレーターからの質問として届くので、付けられるのはイシューを管理できる人だけ
		if (mark === 'question' && !canManage) return result(copy.notAllowed, { links });
		const view = report(copy.comment, 'edit', subject, [[copy.commentMark, markLabel(item.mark), markLabel(mark)]], links);
		return mutation('issue.markComment', { commentId, mark }, view.preview, async () => {
			await recheck(mark === 'question' || !owns);
			await misskeyApi('hata/feedback/comments/mark', { commentId, mark });
			return { id: commentId, answer: view.answer };
		}, { confirm: true });
	}
	const reaction = d.on ? d.input?.trim() : item.myReaction;
	if (!d.on && !item.myReaction || d.on && reaction === item.myReaction) return result(copy.noChanges, { links });
	if (!reaction) return ask(copy.whichReaction, 'input', undefined, 'text', { links });
	if (reaction.length > 260 || !/^(?::[\w+-]+:|\p{Extended_Pictographic}\S*|\p{Regional_Indicator}{2})$/u.test(reaction)) return result(copy.invalidValue);
	const view = report(copy.comment, 'edit', subject, [[i18n.ts.reaction, item.myReaction || i18n.ts.none, d.on ? reaction : i18n.ts.none]], links);
	return mutation('issue.reactComment', { commentId, reaction, on: d.on }, view.preview, async () => {
		await recheck();
		const state = await misskeyApi('hata/feedback/comments/react', { commentId, reaction });
		return { id: commentId, answer: state.reacted === d.on ? view.answer : { text: copy.stale, links } };
	}, { confirm: true });
}
