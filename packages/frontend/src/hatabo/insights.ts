/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { ask, contains, copy, day, detail, inRange, mutation, normalized, result } from './core.js';
import { listing, report } from './records.js';
import { canFeed } from './apps.js';
import type { Resolver } from './types.js';

const hatady = i18n.ts._hata._hatady;
const links = [{ label: 'Hatady', path: '/hatady?tab=home' }];
const profile = [{ label: 'Hatady', path: '/hatady?tab=profile' }];
const feedback = [{ label: 'HataFeed', path: '/hatafeed?tab=issues' }];

type Stats = {
	totalSeconds: number; totalLogs: number; totalBooks: number; streakDays: number; recordedDays: number;
	daily: { date: string; count: number; seconds: number }[];
};
type Streaks = { current: number; best: number; periods: { start: string; end: string; days: number }[] };
type RecordHit = {
	title?: string; name?: string; studiedAt?: string; createdAt?: string; occurredAt?: string; userId?: string;
	memo?: string; text?: string; book?: { title?: string }; workSnapshot?: { title?: string }; details?: { spoiler?: boolean };
};
type LocalUser = { id: string; host?: string | null; username: string; name?: string | null };
type Relation = { user: LocalUser };

const stats: Resolver = async (d, ctx) => {
	const params = { tzOffset: ctx.now.getTimezoneOffset() };
	const streak = hatady._streaks;
	if (d.field === 'streaks') {
		const data = await misskeyApi('hata/hatady/streaks', params, undefined, ctx.signal) as unknown as Streaks;
		const rows = data.periods.filter(p => (!d.from || p.end >= d.from) && (!d.to || p.start <= d.to)).slice(0, 16);
		const text = [streak.current + ' ' + data.current + streak.dayUnit, streak.best + ' ' + data.best + streak.dayUnit].join(' · ');
		return result(text, { links, table: rows.length ? { columns: [copy.start, copy.end, streak.title], rows: rows.map(p => [p.start, p.end, p.days + streak.dayUnit]) } : undefined });
	}
	const data = await misskeyApi('hata/hatady/stats', params, undefined, ctx.signal) as unknown as Stats;
	const daily = data.daily.filter(row => inRange(row.date, d));
	const filter = !!(d.from || d.to);
	const seconds = filter ? daily.reduce((sum, r) => sum + r.seconds, 0) : data.totalSeconds;
	const logs = filter ? daily.reduce((sum, r) => sum + r.count, 0) : data.totalLogs;
	const text = ['Hatady', [d.from, d.to !== d.from && d.to].filter(Boolean).join(' – ') || hatady._statsView.title].join(' · ');
	return result(text, { links, table: detail([
		[copy.logCount, logs], [copy.minutes, Math.round(seconds / 6) / 10],
		[copy.activeDays, (filter ? daily.length : data.recordedDays) + streak.dayUnit],
		[copy.bookCount, filter ? undefined : data.totalBooks], [streak.current, filter ? undefined : data.streakDays + streak.dayUnit],
	]) });
};

const searchLabels = { logs: hatady._search.logs, books: hatady._search.books, bookMemos: hatady._search.bookMemos,
	bookmarks: hatady._search.bookmarks, mediaWorks: copy.collection, mediaSessions: copy.session };
type Category = keyof typeof searchLabels;

const search: Resolver = async (d, ctx) => {
	const query = d.query?.trim() || '';
	if (query.length < 2 || query.length > 128) return ask(hatady._search.hint, 'query');
	const types: Category[] = d.field && Object.hasOwn(searchLabels, d.field) ? [d.field as Category] : Object.keys(searchLabels) as Category[];
	const response = await misskeyApi('hata/hatady/search', { query, types, limit: 20 }, undefined, ctx.signal) as Record<Category, RecordHit[]>;
	const rows = types.flatMap(key => (response[key] || []).flatMap(hit => {
		if (hit.userId && hit.userId !== $i?.id) return [];
		const when = hit.studiedAt ?? hit.occurredAt ?? hit.createdAt;
		const date = when ? day(new Date(when)) : '';
		if ((d.from || d.to) && (!date || !inRange(date, d))) return [];
		const title = hit.title || hit.name || hit.book?.title || hit.workSnapshot?.title || hatady._search.untitled;
		const memo = hit.details?.spoiler ? '' : hit.text || hit.memo || '';
		return [[searchLabels[key], title, memo.slice(0, 80), date || '—']];
	}));
	return listing('Hatady · ' + hatady._search.title, [copy.recordType, copy.name, copy.memo, copy.date], rows, links);
};

const follow: Resolver = async (d, ctx) => {
	const names = hatady._userList;
	const type = d.by === 'followers' ? 'followers' : 'following';
	const label = type === 'followers' ? names.followers : names.followingTitle;
	const query = d.query?.trim().replace(/^@/, '');
	if (!d.list && !query) return ask(copy.who, 'query');
	if (query && !/^[a-zA-Z0-9_]+$/.test(query) && !d.list) return result(copy.invalidValue);
	const relations = await misskeyApi('hata/hatady/following/list', { type }, undefined, ctx.signal) as unknown as Relation[];
	if (d.list) {
		const rows = relations.filter(r => contains(r.user.username, query) || contains(r.user.name || '', query));
		return listing('Hatady · ' + label, [i18n.ts.username, copy.name], rows.map(r => ['@' + r.user.username, r.user.name || '—']), profile);
	}
	const existing = relations.find(r => !r.user.host && normalized(r.user.username) === normalized(query!))?.user;
	const adding = d.verb === 'create';
	if (adding && existing) return result(copy.noChanges, { links: profile });
	if (!adding && !existing) return result(copy.noMatch, { links: profile });
	const user = existing || (await misskeyApi('users/search', { query: query!, origin: 'local', detail: false, limit: 30 }, undefined, ctx.signal))
		.find(u => !u.host && normalized(u.username) === normalized(query!));
	if (!user || user.id === $i?.id) return result(copy.noMatch, { links: profile });
	const action = adding ? names.follow : type === 'followers' ? names.removeFollower : i18n.ts.unfollow;
	const views = report('Hatady', 'edit', action + ' · @' + user.username, [
		[label, adding ? copy.off : copy.on, adding ? copy.on : copy.off],
	], profile);
	return mutation('hatadyFollow.' + d.verb, { type, userId: user.id }, views.preview, async () => {
		const args = { userId: user.id };
		if (adding) await misskeyApi('hata/hatady/following/create', args);
		else if (type === 'followers') await misskeyApi('hata/hatady/followers/remove', args);
		else await misskeyApi('hata/hatady/following/delete', args);
		return { id: user.id, answer: views.answer };
	}, { confirm: true, danger: !adding, confirmLabel: action });
};

export const insights: Resolver = async (d, ctx) => {
	if (d.kind === 'hatadyStats') return stats(d, ctx);
	if (d.kind === 'hatadySearch') return search(d, ctx);
	if (d.kind === 'hatadyFollow') return follow(d, ctx);
	if (!canFeed()) return result(copy.notAllowed);
	const { statusLabel, statusKeys } = await import('@/utility/hatafeed.js');
	const counts = await misskeyApi('hata/feedback/issues/status-counts', {
		query: d.query, includeClosed: !!d.all, createdById: d.by === 'me' ? $i?.id : undefined,
	}, undefined, ctx.signal);
	return result('HataFeed · ' + copy.issue, {
		table: { columns: [copy.status, copy.countLabel], rows: [
			[copy.totalLabel, counts.total], ...statusKeys.filter(key => counts[key] > 0).map(key => [statusLabel[key], counts[key]]),
		] }, links: feedback,
	});
};
