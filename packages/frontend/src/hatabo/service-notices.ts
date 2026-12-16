/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { explicitReadAll } from './service-intents.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { HataFeedNotif } from '@/utility/hatafeed.js';
import { canFeed } from './apps.js';
import { ask, copy, day, inRange, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import { stamp } from './library.js';
import type { Intent, Link, NoticeCard, Resolution, Resolver } from './types.js';

type Notice = { id: string; at: string; actor?: string; body: string; read: boolean; path?: string; activity?: NoticeCard['activity']; reaction?: string };
type HatadyNotification = {
	id: string; createdAt: string; isRead: boolean; user?: { username: string } | null;
	type: string; reaction?: string;
	logId?: string; mediaSessionId?: string; mediaWorkId?: string; mediaTitle?: string; logTitle?: string;
	commentText?: string; mediaCommentText?: string; mediaCommentSpoiler?: boolean;
};

const labels = i18n.ts._hata._hatady._notifications;
const verbs: Record<string, string> = {
	reaction: labels.verbReaction, mediaReaction: labels.verbMediaReaction,
	comment: labels.verbComment, mediaComment: labels.verbMediaComment, mediaReply: labels.verbMediaReply,
	follow: labels.verbFollow, milestone: labels.filterMilestone, goalDone: labels.goalDoneTitle,
};

async function recent(feed: boolean, signal?: AbortSignal) {
	if (feed) {
		const { notificationDisplayMessage } = await import('@/utility/hatafeed.js');
		const data = await misskeyApi('hata/feedback/notifications', { limit: 100 }, undefined, signal);
		const rows = (data.notifications as unknown as HataFeedNotif[]).map<Notice>(n => ({
			id: n.id, at: n.createdAt, actor: n.actor?.username ?? undefined,
			path: n.feedbackId && n.issue ? '/hatafeed/' + n.feedbackId : n.emojiRequestId ? '/hatafeed?tab=emoji&emojiRequestId=' + n.emojiRequestId : '/hatafeed',
			body: [n.issue?.title, notificationDisplayMessage(n), n.commentText].filter(Boolean).join(' · '), read: n.isRead,
		}));
		return { rows, unread: data.unreadCount };
	}
	const data = await misskeyApi('hata/hatady/notifications', { limit: 100 }, undefined, signal) as unknown as HatadyNotification[];
	const rows = data.map<Notice>(n => ({
		id: n.id, at: n.createdAt, actor: n.user?.username,
		activity: n.logId || n.mediaSessionId || n.mediaWorkId
			? { logId: n.logId, mediaSessionId: n.mediaSessionId, mediaWorkId: n.mediaWorkId } : undefined,
		body: [verbs[n.type] ?? labels.title, n.logTitle || n.mediaTitle, n.commentText || (n.mediaCommentSpoiler ? copy.spoiler : n.mediaCommentText)]
			.filter(Boolean).join(' · '), reaction: n.reaction, read: n.isRead, path: '/hatady',
	}));
	return { rows, unread: undefined };
}

const noticeCopy = i18n.ts._hata._hatady._notificationsView;

function notificationChoices(rows: Notice[]) {
	return ask(copy.chooseTarget, undefined, rows.slice(0, 12).map(n => ({
		label: [stamp(n.at), n.actor, n.body].filter(Boolean).join(' · ').slice(0, 128), patch: { targetId: n.id },
	})));
}

function deleteNotices(d: Intent, rows: Notice[], saturated: boolean, links: Link[]): Resolution {
	const accountId = $i?.id;
	if (d.app !== 'Hatady' || !accountId) return result(copy.unsupported);
	if (d.limit != null && (!Number.isInteger(d.limit) || d.limit < 1 || d.limit > 100)) return result(copy.invalidValue);
	if (d.all && saturated) return result(copy.noticeLimit, { links });
	if (!d.targetId && !rows.length) return result(copy.noMatch, { links });
	if (!d.targetId && !d.limit && !d.all) return notificationChoices(rows);
	const selected = d.targetId ? rows.filter(row => row.id === d.targetId) : rows.slice(0, d.limit);
	if (!selected.length || (d.limit && selected.length < d.limit)) return result(d.targetId ? copy.stale : copy.noMatch, { links });
	const notificationIds = selected.map(row => row.id);
	const table = {
		columns: [copy.date, copy.status, i18n.ts.notifications],
		rows: selected.map(n => [stamp(n.at), n.read ? copy.read : copy.unread, [n.actor && '@' + n.actor, n.body].filter(Boolean).join(' · ')]),
	};
	const title = 'Hatady · ' + i18n.ts.notifications;
	const count = i18n.tsx._hata._hatady._notificationsView.deleteCount({ count: selected.length });
	const payload = { notificationIds };
	const undo = async (): Promise<Resolution> => {
		if ($i?.id !== accountId) return result(copy.stale);
		return mutation('appNotification.undo', payload, { text: title + ' · ' + noticeCopy.undo, table }, async () => {
			if ($i?.id !== accountId) throw invalidated();
			await misskeyApi('hata/hatady/notifications/restore', payload);
			return { answer: { text: 'Hatady · ' + noticeCopy.restored, table, links } };
		}, { confirm: true, confirmLabel: noticeCopy.undo });
	};
	return mutation('appNotification.delete', payload, { text: 'Hatady · ' + count + '\n' + noticeCopy.retainContent, table }, async () => {
		if ($i?.id !== accountId) throw invalidated();
		const fresh = new Map((await recent(false)).rows.map(row => [row.id, row]));
		if ($i?.id !== accountId || selected.some(n => {
			const current = fresh.get(n.id);
			return !current || current.at !== n.at || current.read !== n.read || current.actor !== n.actor || current.body !== n.body;
		})) throw invalidated();
		await misskeyApi('hata/hatady/notifications/delete', payload);
		return { answer: { text: 'Hatady · ' + noticeCopy.deleted, table, links }, undo };
	}, { confirm: true, danger: true, confirmLabel: noticeCopy.deleteAction });
}

export const appNotifications: Resolver = async (d, ctx) => {
	const feed = d.app === 'HataFeed';
	if (feed && !canFeed()) return result(copy.notAllowed);
	const title = d.app + ' · ' + i18n.ts.notifications;
	const links = [{ label: String(d.app), path: feed ? '/hatafeed' : '/hatady' }];
	const all = !!d.all && !d.targetId && !d.from && !d.to && d.limit == null;
	if (d.verb === 'read' && d.all && !d.targetId && (!all || !explicitReadAll(ctx.raw, d.app))) return result(copy.unsupported);
	const total = d.status === 'unread' && d.countOnly && !d.from && !d.to;
	if (total && !feed) {
		const { count } = await misskeyApi('hata/hatady/notifications/unread-count', {}, undefined, ctx.signal);
		return result(title, { table: { columns: [copy.status, copy.value], rows: [[copy.unread, count]] }, links });
	}
	const data = await recent(feed, ctx.signal);
	const rows = data.rows.filter(n => inRange(day(new Date(n.at)), d) &&
		(d.status === 'unread' || d.verb === 'read' ? !n.read : d.status === 'read' ? n.read : true));
	if (d.verb === 'delete') return deleteNotices(d, rows, data.rows.length >= 100, links);
	if (d.countOnly) return result(title, { table: { columns: [copy.status, copy.value], rows: [[total ? copy.unread : copy.recentOnly, total ? data.unread ?? rows.length : rows.length]] }, links });
	if (d.verb !== 'read') {
		const shown = rows.slice(0, Math.min(d.limit ?? 10, 100));
		return result(shown.length ? i18n.tsx._hata._hatabo.found({ name: title, count: String(shown.length) }) : copy.noMatch, {
			summary: copy.checkedNotifications, links,
			notices: shown.map(n => ({ label: title, at: n.at, read: n.read, actor: n.actor && '@' + n.actor, body: n.body,
				path: n.path, reaction: n.reaction, activity: n.activity })),
		});
	}
	if (!rows.length && !all) return result(copy.noMatch, { links });
	const selected = rows.find(n => n.id === d.targetId);
	if (!all && !selected) {
		if (d.targetId) return result(copy.stale);
		return notificationChoices(rows);
	}
	const views = report(title, 'edit', all ? i18n.ts.markAllAsRead : selected!.body, [[copy.status, copy.unread, copy.read]], links);
	return mutation('appNotification.read', { app: d.app, all, id: selected?.id }, views.preview, async () => {
		if (feed) {
			const { hataFeedUnreadCount } = await import('@/utility/hatafeed.js');
			await misskeyApi('hata/feedback/notifications/read', all ? {} : { notificationId: selected!.id });
			hataFeedUnreadCount.value = all ? 0 : Math.max(0, (data.unread ?? 1) - 1);
		} else if (all) {
			await misskeyApi('hata/hatady/notifications/mark-all-read', {});
		} else {
			await misskeyApi('hata/hatady/notifications/mark-as-read', { notificationIds: [selected!.id] });
		}
		return { id: selected?.id, answer: { ...views.answer, summary: title + ' · ' + copy.read } };
	}, { confirm: true });
};
