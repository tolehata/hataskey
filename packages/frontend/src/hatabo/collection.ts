/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { hatadyForm } from './hatady-forms.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { mediaStatusOptions, normalizeMediaSessions, normalizeMediaWorks } from '@/utility/hatady-media.js';
import type { HatadyMediaKind, HatadyMediaSession, HatadyMediaSessionKind, HatadyMediaStatus, HatadyMediaWork } from '@/utility/hatady-media.js';
import { ask, copy, day, inRange, named, result, validDay } from './core.js';
import { invalidated, listing } from './records.js';
import { audience, audienceName, candidate, collectionLink, libraryChange, matches, pages, recordsLink, snapshot, stamp, timestamp, verbOf, yes } from './library.js';
import { logs } from './hatady.js';
import type { Intent, Resolution, ResolveContext, Resolver } from './types.js';

const kinds = { movie: copy.movie, game: copy.game, work: copy.work };
const form = i18n.ts._hata._hatady._media.form;
const viewing = { original: form.original, dubbed: form.dubbed, subtitled: form.subtitled };
const origins = { domestic: form.domestic, foreign: form.foreign, co_production: form.coProduction, other: form.otherOrigin };
const statuses = { planned: copy.planned, in_progress: copy.inProgress, completed: copy.complete, mastered: copy.mastered, on_hold: copy.onHold, dropped: copy.dropped };

function mediaStatus(value?: string): HatadyMediaStatus | undefined {
	if (!value) return undefined;
	if (/^(?:進行中|視聴中|プレイ中|in_progress)$/.test(value)) return 'in_progress';
	if (/^(?:完了|クリア|completed)$/.test(value)) return 'completed';
	if (/^(?:保留|on_hold)$/.test(value)) return 'on_hold';
	if (/^(?:中断|dropped)$/.test(value)) return 'dropped';
	if (/^(?:やり込み済み|mastered)$/.test(value)) return 'mastered';
	if (/^(?:予定|planned)$/.test(value)) return 'planned';
	return undefined;
}

export function mediaKind(d: Intent): HatadyMediaKind | undefined {
	if (!d.medium) return undefined;
	if (/^(?:映画|映像|movie)$/.test(d.medium)) return 'movie';
	if (/^(?:ゲーム|game)$/.test(d.medium)) return 'game';
	if (/^(?:作業|work)$/.test(d.medium)) return 'work';
	return undefined;
}

const isMatch = (d: Intent) => /^(?:対戦|game_match)$/.test(d.sessionType ?? '');

export async function readWorks(kind?: HatadyMediaKind, signal?: AbortSignal) {
	const all = await pages(async untilId => normalizeMediaWorks(await misskeyApi('hata/hatady/media/works/list', {
		kind, scope: 'mine', sort: 'createdAt', order: 'desc', limit: 100, untilId,
	}, undefined, signal)), signal);
	return all.filter(t => t.userId === $i?.id && (!kind || kind === t.kind));
}

export async function readSessions(workId?: string, signal?: AbortSignal) {
	const all = await pages(async untilId => normalizeMediaSessions(await misskeyApi('hata/hatady/media/sessions/list', {
		workId, limit: 100, untilId,
	}, undefined, signal)), signal);
	return all.filter(t => t.userId === $i?.id && (!workId || t.workId === workId));
}

const workLabel = (w: HatadyMediaWork) => [w.title, kinds[w.kind], w.creator, w.releaseYear].filter(Boolean).join(' · ');

function pickWork(items: HatadyMediaWork[], d: Intent, title?: string): Resolution | HatadyMediaWork {
	const match = named(items.map(t => ({ id: t.id, name: t.title, label: workLabel(t) })), { kind: 'media', targetId: d.parentId, match: title });
	if (typeof match !== 'string') {
		if (match.type === 'question') return ask(copy.whichWork, 'parentTitle', match.choices?.map(t => ({ label: t.label, patch: { parentId: t.patch.targetId } })));
		return result(copy.noWork, { links: collectionLink, suggestions: [copy.addMovie, copy.addGame] });
	}
	return items.find(t => t.id === match) ?? result(copy.stale);
}

function workName(row: HatadyMediaSession, all: HatadyMediaWork[]) {
	const title = all.find(w => w.id === row.workId)?.title ?? row.workSnapshot?.title;
	return typeof title === 'string' ? title : copy.session;
}

async function sessions(d: Intent, ctx: ResolveContext, all: HatadyMediaWork[]): Promise<Resolution> {
	const verb = verbOf(d);
	if (!['create', 'edit', 'delete', 'list'].includes(verb)) return result(copy.unsupported);
	const creating = verb === 'create';
	const title = d.parentTitle || (creating ? d.title : d.match);
	const medium = mediaKind(d);
	const selected = creating || d.parentId ? pickWork(all, d, title) : undefined;
	if (selected && 'type' in selected) return selected as Resolution;
	const work = selected as HatadyMediaWork | undefined;
	if (work?.kind === 'work' || medium === 'work') {
		return logs({ ...d, kind: 'log', type: 'work', reference: 'work', parentId: work?.id, subject: copy.work }, ctx);
	}
	const records = (await readSessions(work?.id, ctx.signal)).filter(t => inRange(day(new Date(t.occurredAt)), d) &&
		(!medium || (medium === 'movie') === (t.kind === 'movie_viewing')) && (!isMatch(d) || t.kind === 'game_match'));
	if (verb === 'list') {
		return listing(copy.session, [copy.name, copy.date, copy.minutes, copy.memo, copy.audience],
			records.filter(t => matches(d, t, workName(t, all))).map(t => [
				workName(t, all), stamp(t.occurredAt), t.durationMinutes || '—', t.noteSpoiler ? copy.spoiler : t.note || '—', audienceName(t.visibility),
			]), recordsLink);
	}
	const pool = creating ? records.filter(t => day(new Date(t.occurredAt)) === (d.date || day(ctx.now)) && t.durationMinutes === d.minutes) : records;
	const old = candidate(pool, d, t => workName(t, all), t => [workName(t, all), stamp(t.occurredAt), t.durationMinutes && t.durationMinutes + copy.minuteUnit].filter(Boolean).join(' · '));
	if (old && 'type' in old) return old as Resolution;
	const previous = old as HatadyMediaSession | undefined;
	if (!previous && !work) return result(copy.stale);
	const name = previous ? workName(previous, all) : work!.title;
	const kind: HatadyMediaSessionKind = previous?.kind ?? (work?.kind === 'movie' ? 'movie_viewing' : isMatch(d) ? 'game_match' :
		d.sessionType === 'pve' ? 'game_pve' : d.sessionType === 'roguelike' ? 'game_roguelike' : 'game_play');
	const visibility = audience(d.visibility) || previous?.visibility || 'private';
	const note = d.description || d.memo || (!creating ? d.title : undefined) || undefined;
	const occurredAt = timestamp(d, ctx.now, previous?.occurredAt);
	if (d.minutes != null && (d.minutes < 1 || d.minutes > 100000) || (note?.length ?? 0) > 8192) return result(copy.invalidValue);
	const payload = { occurredAt, durationMinutes: d.minutes, note, noteSpoiler: d.spoiler, visibility, startedAt: d.time || undefined };
	if (!previous) {
		if (!work || work.userId !== $i?.id) return result(copy.stale);
		return hatadyForm({ type: 'session', work }, {
			sessionKind: kind, date: day(new Date(occurredAt)), startedAt: d.time, durationSeconds: d.minutes == null ? undefined : d.minutes * 60,
			note, noteSpoiler: d.spoiler, visibility,
		}, [[copy.name, name], [copy.minutes, d.minutes], [copy.date, d.date], [copy.memo, d.spoiler ? copy.spoiler : note]]);
	}

	return libraryChange(d, ctx, {
		name: copy.session, title: name, links: recordsLink, old: previous, payload: { ...payload, kind, workId: work?.id },
		confirm: visibility !== 'private' || previous != null && previous.visibility !== visibility,
		version: t => snapshot(t, ['updatedAt', 'workId', 'kind', 'occurredAt', 'durationSeconds', 'note', 'noteSpoiler', 'visibility', 'details', 'fileIds']),
		fields: [
			[copy.name, name, name], [copy.date, previous && stamp(previous.occurredAt), stamp(occurredAt)],
			[copy.minutes, previous?.durationMinutes, d.minutes ?? previous?.durationMinutes],
			[copy.memo, previous?.note, note ?? previous?.note], [copy.spoiler, yes(previous?.noteSpoiler), yes(d.spoiler ?? previous?.noteSpoiler)],
			[copy.audience, previous && audienceName(previous.visibility), audienceName(visibility)],
		],
		reload: async sessionId => {
			const detail = await misskeyApi('hata/hatady/media/sessions/show', { sessionId });
			return detail.isMine ? normalizeMediaSessions([detail.session])[0] : undefined;
		},
		save: async () => {
			await misskeyApi('hata/hatady/media/sessions/update', { ...payload, sessionId: previous.id });
			return previous.id;
		},
		remove: sessionId => misskeyApi('hata/hatady/media/sessions/delete', { sessionId }),
	});
}

const multi = (value?: string) => value?.split(/[,、/]/u).map(v => v.trim()).filter(Boolean);
export const collection: Resolver = async (d, ctx) => {
	const medium = mediaKind(d);
	const verb = verbOf(d);
	const all = await readWorks(medium, ctx.signal);
	if (d.kind === 'session') return sessions(d, ctx, all);
	if (verb === 'list') {
		const rows = all.filter(t => matches(d, t, workLabel(t)) && (d.favorite == null || t.isFavorite === d.favorite) &&
			(d.recommend == null || t.isRecommended === d.recommend) && (!d.status || t.status === mediaStatus(d.status)) && inRange(day(new Date(t.createdAt)), d));
		return listing(copy.collection, [copy.name, copy.recordType, copy.status, copy.creator, copy.score, copy.audience],
			rows.map(t => [t.title, kinds[t.kind], statuses[t.status], t.creator || '—', t.recommendationRating ?? '—', audienceName(t.visibility)]), collectionLink);
	}
	if (!['create', 'edit', 'delete'].includes(verb)) return result(copy.unsupported);
	const selected = candidate(all, d, t => t.title, workLabel);
	if (selected && 'type' in selected) return selected as Resolution;
	const old = selected as HatadyMediaWork | undefined;
	const kind = old?.kind ?? medium;
	if (!kind) return ask(copy.whichMedia, undefined, Object.entries(kinds).map(([key, label]) => ({ label, patch: { medium: key } })));
	const title = d.title || old?.title;
	if (!title) return ask(copy.whichTitle, 'title');
	const status = d.status ? mediaStatus(d.status) : old?.status || (kind === 'work' ? 'in_progress' : 'planned');
	const visibility = audience(d.visibility) || old?.visibility || 'private';
	const genres = multi(d.genres);
	const platforms = multi(d.platforms);
	const highlights = multi(d.highlights);
	if (d.releaseDate && !validDay(d.releaseDate) || d.officialUrl && !/^https?:\/\/[^\s/]+/i.test(d.officialUrl) ||
		(d.minutes || d.primaryLanguage || d.origin || d.viewingMode || highlights) && kind !== 'movie' ||
		(d.developer || d.publisher) && kind !== 'game' || (d.minutes ?? 0) > 100000 ||
		highlights && (highlights.length > 50 || highlights.some(t => t.length > 512))) return result(copy.invalidValue);
	if (title.length > 512 || !status || !mediaStatusOptions(kind).includes(status) || d.rating != null && (d.rating > 10 || d.rating < 0) ||
		d.year != null && (d.year < 1800 || d.year > 3000) || genres && kind !== 'movie' || platforms && kind !== 'game') return result(copy.invalidValue);
	const payload = {
		title, status, visibility, creator: d.creator, releaseYear: d.year, recommendationRating: d.rating, originalTitle: d.originalTitle,
		developer: d.developer, publisher: d.publisher, highlights, officialUrl: d.officialUrl, primaryLanguage: d.primaryLanguage,
		runtimeMinutes: d.minutes, viewingMode: d.viewingMode, origin: d.origin, releaseDate: d.releaseDate,
		highlightsSpoiler: d.highlightsSpoiler, synopsisSpoiler: d.synopsisSpoiler,
		isFavorite: d.favorite, isRecommended: d.recommend, synopsis: d.description, review: d.review, reviewSpoiler: d.spoiler, genres, platforms,
	};
	if (!old) return hatadyForm({ type: 'media', kind }, {
		...payload, recommendationRating: d.rating == null ? undefined : d.rating / 2,
	}, [[kinds[kind], title], [copy.creator, d.creator], [copy.status, statuses[status]], [copy.score, d.rating]]);
	const change = await libraryChange(d, ctx, {
		name: kinds[kind], title, old, links: collectionLink, payload: { ...payload, kind },
		confirm: visibility !== 'private' || old != null && visibility !== old.visibility,
		version: t => snapshot(t, ['updatedAt', 'title', 'status', 'creator', 'releaseYear', 'visibility', 'isFavorite', 'isRecommended', 'recommendationRating', 'genres', 'platforms', 'review', 'synopsis',
			'reviewSpoiler', 'developer', 'publisher', 'highlights', 'officialUrl', 'primaryLanguage', 'runtimeMinutes', 'viewingMode', 'origin', 'releaseDate', 'highlightsSpoiler', 'synopsisSpoiler']),
		fields: [
			[copy.name, old?.title, title], [copy.creator, old?.creator, d.creator ?? old?.creator],
			[form.developer, old?.developer, d.developer ?? old?.developer], [form.publisher, old?.publisher, d.publisher ?? old?.publisher],
			[form.highlights, old?.highlights?.join(', '), (highlights ?? old?.highlights)?.join(', ')],
			[form.officialUrl, old?.officialUrl, d.officialUrl ?? old?.officialUrl], [form.primaryLanguage, old?.primaryLanguage, d.primaryLanguage ?? old?.primaryLanguage],
			[form.runtimeMinutes, old?.runtimeMinutes, d.minutes ?? old?.runtimeMinutes], [form.releaseDate, old?.releaseDate, d.releaseDate ?? old?.releaseDate],
			[form.viewingMode, old?.viewingMode && viewing[old.viewingMode], d.viewingMode ? viewing[d.viewingMode] : old?.viewingMode && viewing[old.viewingMode]],
			[form.movieOrigin, old?.origin && origins[old.origin], d.origin ? origins[d.origin] : old?.origin && origins[old.origin]],
			[form.summary + ' · ' + copy.spoiler, yes(old?.synopsisSpoiler), yes(d.synopsisSpoiler ?? old?.synopsisSpoiler)],
			[form.highlights + ' · ' + copy.spoiler, yes(old?.highlightsSpoiler), yes(d.highlightsSpoiler ?? old?.highlightsSpoiler)],
			[copy.originalTitle, old?.originalTitle, d.originalTitle ?? old?.originalTitle], [copy.releaseYear, old?.releaseYear, d.year ?? old?.releaseYear],
			[copy.status, old && statuses[old.status], statuses[status]], [copy.score, old?.recommendationRating, d.rating ?? old?.recommendationRating],
			[copy.favorite, yes(old?.isFavorite), yes(d.favorite ?? old?.isFavorite)], [copy.recommend, yes(old?.isRecommended), yes(d.recommend ?? old?.isRecommended)],
			[copy.genre, old?.genres?.join(', '), (genres || old?.genres)?.join(', ')],
			[copy.platform, old?.platforms?.join(', '), (platforms || old?.platforms)?.join(', ')],
			[copy.synopsis, old?.synopsis, d.description ?? old?.synopsis], [copy.reviewText, old?.review, d.review ?? old?.review],
			[copy.spoiler, yes(old?.reviewSpoiler), yes(d.spoiler ?? old?.reviewSpoiler)],
			[copy.audience, old && audienceName(old.visibility), audienceName(visibility)],
		],
		reload: async workId => {
			const current = await misskeyApi('hata/hatady/media/works/show', { workId });
			return current.isMine ? normalizeMediaWorks([current])[0] : undefined;
		},
		save: async () => {
			await misskeyApi('hata/hatady/media/works/update', { workId: old.id, ...payload });
			return old.id;
		},
		remove: workId => misskeyApi('hata/hatady/media/works/delete', { workId }),
	});
	if (verb === 'delete' && change.type === 'mutation') change.answer.text += '\n' + copy.detach;
	return change;
};
