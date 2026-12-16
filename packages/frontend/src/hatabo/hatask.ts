/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Endpoints } from 'cherrypick-js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { contains, copy, detail, mutation, named, result } from './core.js';
import { changed, invalidated, listing, missingDateTime, report } from './records.js';
import { prepareAgenda } from './agenda-draft.js';
import type { Resolver } from './types.js';

const labels = i18n.ts._hata._hatask;
const rank = labels._ranking;
const schedule = labels._main;
const status = { going: schedule.rsvpGoing, declined: schedule.rsvpDeclined, maybe: schedule.rsvpMaybe };
const sharedLinks = [{ label: 'Hatask · ' + copy.sharedEvent, path: '/hatask?tab=cal' }];
const rankingLinks = [{ label: 'Hatask · ' + rank.title, path: '/hatask?tab=ranking' }];
const gardensLinks = [{ label: 'Hatask · ' + copy.flowers, path: '/hatask?tab=garden' }];

type Reply = keyof typeof status;
type SharedEvent = {
	id: string; title: string; userId: string; username: string; date: string; dateEnd: string;
	allDay: boolean; timeStart: string; timeEnd: string; rsvp: boolean; rsvpClosed: boolean; revision: string;
	rsvpResponses: { userId: string; status: Reply }[];
};

async function events(includeExpired: boolean, signal?: AbortSignal) {
	return await misskeyApi('hatask/events/list', { limit: 50, includeExpired }, undefined, signal) as unknown as SharedEvent[];
}

function answer(row: SharedEvent) {
	return row.rsvpResponses.find(r => r.userId === $i?.id)?.status;
}

const sharedEvents: Resolver = async (d, ctx) => {
	if (d.verb === 'draft' && $i) {
		const pending = missingDateTime(d);
		if (pending) return pending;
		const owner = $i.id;
		const visibility = d.visibility === 'public' ? 'public' as const : 'specified' as const;
		const draft = { title: d.title || '', visibility, date: d.date, time: d.time, end: d.end, allDay: d.allDay, rsvp: d.on };
		return result(copy.finishEvent, {
			table: detail([[copy.event, d.title], [copy.date, d.date], [copy.time, d.allDay ? copy.allDay : d.time],
				[schedule.visibility, visibility === 'public' ? schedule.public : copy.chooseMembers], [schedule.rsvp, d.on ? copy.on : undefined]]),
			links: [{ label: copy.editSharedEvent, preparePath: () => prepareAgenda(owner, draft) }],
		});
	}
	if (d.verb === 'open') return result(copy.shared, { links: sharedLinks });
	if (d.invalidDate) return result(copy.invalidValue);
	const expired = !!d.from && d.from < new Date().toISOString().slice(0, 10);
	const fetched = await events(expired, ctx.signal);
	const matches = (r: SharedEvent) => contains(r.title, d.match) && (!d.from || (r.dateEnd || r.date) >= d.from) && (!d.to || r.date <= d.to) &&
		(!d.by || (d.by === 'me' ? r.userId === $i?.id : '@' + r.username.toLowerCase() === d.by.toLowerCase())) &&
		(!d.filterDate || r.date === d.filterDate) && (!d.filterTime || !r.allDay && r.timeStart === d.filterTime);
	const rows = fetched.filter(matches);
	if (d.list) {
		const filtered = rows.filter(r => {
			if (d.field === 'pending') return r.rsvp && !r.rsvpClosed && !answer(r);
			if (d.field === 'answered') return r.rsvp && answer(r) === d.status;
			return d.field !== 'totals' || r.rsvp;
		});
		const replies: Reply[] = ['going', 'maybe', 'declined'];
		const response = d.field === 'totals'
			? listing(copy.sharedEvent, [copy.name, copy.date, ...replies.map(k => status[k])], filtered.map(r => [
				r.title, r.date, ...replies.map(k => r.rsvpResponses.filter(t => t.status === k).length),
			]), sharedLinks)
			: listing(copy.sharedEvent, [copy.name, copy.date, copy.time, copy.hostLabel, schedule.rsvp],
				filtered.map(r => [r.title, r.date, r.allDay ? copy.allDay : [r.timeStart, r.timeEnd].filter(Boolean).join('–'), '@' + r.username,
					!r.rsvp ? '—' : status[answer(r)!] ?? (r.rsvpClosed ? schedule.closed : copy.pending)]), sharedLinks);
		if (fetched.length === 50) response.answer.text += '\n' + copy.sharedEventLimit;
		return response;
	}
	const closing = d.verb === 'close';
	const available = rows.filter(row => row.rsvp && (closing ? row.userId === $i?.id : !row.rsvpClosed));
	const eventId = named(available.map(row => ({ id: row.id, name: row.title, label: [row.title, row.date, row.timeStart, '@' + row.username].filter(Boolean).join(' · ') })), d);
	if (typeof eventId !== 'string') return eventId;
	const row = available.find(e => e.id === eventId)!;
	const prior = answer(row);
	if (d.expectedStatus && d.expectedStatus !== prior) return result(copy.stale, { links: sharedLinks });
	const next = d.status as Reply | undefined;
	if (!closing && (!next || !Object.hasOwn(status, next))) return result(copy.invalid);
	if (closing ? row.rsvpClosed === d.on : next === prior) return result(copy.noChanges, { links: sharedLinks });
	const views = report(copy.sharedEvent, 'edit', row.title, [
		[schedule.rsvp, closing ? row.rsvpClosed ? schedule.closed : copy.on : prior ? status[prior] : copy.pending,
			closing ? d.on ? schedule.closed : copy.on : status[next!]],
		[copy.hostLabel, undefined, '@' + row.username], [copy.date, undefined, row.date], [copy.time, undefined, row.timeStart],
	], sharedLinks);
	const data = { eventId, revision: row.revision, closed: d.on, status: next };
	return mutation('sharedEvent.' + d.verb, data, views.preview, async () => {
		const current = (await events(expired)).find(e => e.id === eventId);
		if (!current || !matches(current) || current.userId !== row.userId || current.title !== row.title || current.date !== row.date ||
			current.timeStart !== row.timeStart || !current.rsvp || current.rsvpClosed !== row.rsvpClosed ||
			row.revision !== current.revision || answer(current) !== prior) throw invalidated();
		if (closing) await misskeyApi('hatask/events/close', { eventId, closed: !!d.on, expectedRevision: row.revision });
		else await misskeyApi('hatask/events/rsvp', { eventId, status: next! });
		changed();
		return { id: eventId, answer: views.answer };
	}, { confirm: true });
};

const rankings: Resolver = async d => {
	const args: Endpoints['hatask/ranking/list']['req'] = {
		period: d.term === 'day' || d.term === 'week' ? d.term : 'month',
		metric: d.field === 'flower' || d.field === 'utage' || d.field === 'block' || d.field === 'login' ? d.field : undefined,
		limit: d.field ? 20 : 5,
	};
	const data = await misskeyApi('hatask/ranking/list', args);
	if (d.verb === 'configure') {
		const participating = d.on === true;
		if (participating === data.participating) return result(copy.noChanges, { links: rankingLinks });
		const views = report('Hatask', 'edit', rank.title, [
			[rank.title, data.participating ? rank.participating : rank.notParticipating, participating ? rank.participating : rank.notParticipating],
		], rankingLinks);
		return mutation('ranking.configure', { participating }, views.preview, async () => {
			const res = await misskeyApi('hatask/ranking/participation', { participating });
			if (res.participating !== participating) throw invalidated();
			changed();
			return { answer: views.answer };
		}, { confirm: true });
	}
	const rows = data.boards.flatMap(b => d.countOnly
		? [[rank[b.metric], b.self.rank ?? '—', rank.myRank, b.self.value]]
		: b.items.map(item => [rank[b.metric], item.rank, '@' + item.user.username, item.value]));
	return result(rank[data.period] + ' · ' + (data.participating ? rank.participating : rank.notParticipating), {
		links: rankingLinks, table: { columns: [rank.title, copy.rank, i18n.ts.users, copy.value], rows },
	});
};

export const hatask: Resolver = async (d, ctx) => {
	if (d.kind === 'sharedEvent') return sharedEvents(d, ctx);
	if (d.kind === 'ranking') return rankings(d, ctx);
	const data = await misskeyApi('hatask/flowers/list', { order: d.by === 'oldest' ? 'oldest' : 'newest', page: d.page || 1, limit: 20 });
	return listing(copy.communityFlowers, [copy.flowers, copy.name, copy.flowerMeaning, i18n.ts.users, copy.date],
		data.items.filter(f => contains([f.name, f.speciesName, f.hanakotoba, f.user.username].join(' '), d.query))
			.map(f => [f.speciesName ?? f.emoji, f.name, f.hanakotoba, '@' + f.user.username, new Date(f.harvestedAt).toLocaleDateString()]), gardensLinks);
};
