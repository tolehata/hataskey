/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { requestId } from '@/utility/hata-request-id.js';
import { hatadyForm } from './hatady-forms.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { ask, contains, copy, named, result } from './core.js';
import { candidate, collectionLink, libraryChange, matches, pages, verbOf, audience, audienceName, snapshot, yes } from './library.js';
import type { Audience } from './library.js';
import type { Intent, Resolution, ResolveContext, Resolver } from './types.js';
import { invalidated, listing } from './records.js';

type Book = {
	id: string; createdAt: string; userId: string; title: string; author?: string; status: 'want' | 'reading' | 'tsundoku' | 'finished';
	updatedAt: string; currentPage: number; totalPages?: number; visibility: Audience; isFavorite: boolean; isRecommended: boolean;
};
type Mark = { id: string; createdAt: string; bookId: string; page?: number; name?: string; text?: string; memo?: string; color?: string };
type BookDetail = { isMine: boolean; book: Book; memos: Mark[]; bookmarks: Mark[] };
const statusLabel = { want: copy.wantToRead, reading: copy.readingBook, tsundoku: copy.unreadBook, finished: copy.finishedBook };

export async function readBooks(signal?: AbortSignal) {
	const rows = await pages(async untilId => await misskeyApi('hata/hatady/books', { scope: 'mine', limit: 100, untilId }, undefined, signal) as Book[], signal);
	return rows.filter(t => t.userId === $i?.id);
}

export async function bookDetail(bookId: string, signal?: AbortSignal) {
	const detail = await misskeyApi('hata/hatady/books/show', { bookId }, undefined, signal) as BookDetail;
	if (!detail.isMine || detail.book.userId !== $i?.id) throw invalidated();
	return detail;
}

async function marks(d: Intent, ctx: ResolveContext, all: Book[]): Promise<Resolution> {
	const verb = verbOf(d);
	const memo = d.kind === 'memo';
	const name = memo ? copy.readingMemo : copy.bookmark;
	const kind = memo ? 'memos' : 'bookmarks';
	const parent = d.parentTitle || (verb === 'list' ? d.match : undefined);
	const items = all.map(t => ({ id: t.id, name: t.title, label: [t.title, t.author].filter(Boolean).join(' · ') }));
	const selected = named(items, { kind: 'book', targetId: d.parentId, match: parent });
	if (typeof selected !== 'string') {
		if (selected.type !== 'question') return selected;
		return ask(copy.whichBook, 'parentTitle', selected.choices?.map(t => ({ label: t.label, patch: { parentId: t.patch.targetId } })));
	}
	const detail = await bookDetail(selected, ctx.signal);
	const rows = detail[kind];
	const value = (row: Mark) => memo ? row.text || '' : row.name || copy.page + ' ' + row.page;
	if (verb === 'list') {
		return listing(name, [copy.book, copy.page, name, copy.memo], rows.filter(row => !d.targetId || d.targetId === row.id).map(t => [
			detail.book.title, t.page ?? '—', value(t), t.memo || '—',
		]), collectionLink);
	}
	if (!['create', 'edit', 'delete'].includes(verb)) return result(copy.unsupported);
	const old = candidate(rows, d, value, t => [value(t), t.page].filter(Boolean).join(' · '));
	if (old && 'type' in old) return old;
	const title = d.title || (old && value(old)) || '';
	const page = d.page ?? old?.page;
	if (!title && memo) return ask(copy.whatMemo, 'title', undefined, 'textarea');
	if (!memo && !title && page == null) return ask(copy.whichPage, 'page', undefined, 'number');
	if (title.length > (memo ? 4096 : 128) || (page ?? 0) > (detail.book.totalPages || 100000)) return result(copy.invalidValue);
	const payload = { page, name: title || undefined, memo: d.description, color: d.color };
	if (!old) {
		const entry = { clientId: requestId(), page: page ?? '', name: memo ? '' : title, text: memo ? title : '', memo: d.description ?? '', color: d.color ?? 'orange' };
		return hatadyForm({ type: 'book', editBook: { ...detail.book, bookmarks: detail.bookmarks, memos: detail.memos } },
			{ [kind]: [...rows, entry] }, [[copy.book, detail.book.title], [name, title], [copy.page, page]]);
	}

	return libraryChange(d, ctx, {
		name, title: title || detail.book.title, links: collectionLink, old, payload: { ...payload, bookId: selected },
		version: t => snapshot(t, ['bookId', 'page', 'name', 'text', 'memo', 'color']),
		fields: [
			[copy.book, detail.book.title, detail.book.title], [name, old && value(old), title], [copy.page, old?.page, page],
			[copy.memo, old?.memo, d.description ?? old?.memo], [copy.color, old?.color, d.color ?? old?.color],
		],
		reload: async id => (await bookDetail(selected))[kind].find(t => t.id === id),
		save: async () => {
			if (memo) await misskeyApi('hata/hatady/memos/update', { memoId: old.id, text: title, page });
			else await misskeyApi('hata/hatady/bookmarks/update', { bookmarkId: old.id, ...payload });
			return old.id;
		},
		remove: async id => memo ? await misskeyApi('hata/hatady/memos/delete', { memoId: id }) : await misskeyApi('hata/hatady/bookmarks/delete', { bookmarkId: id }),
	});
}

function readingStatus(d: Intent): Book['status'] | undefined {
	if (/^(?:読了|finished)$/.test(d.status ?? '') || d.verb === 'complete') return 'finished';
	if (/^(?:積読|tsundoku)$/.test(d.status ?? '')) return 'tsundoku';
	if (/^(?:読みたい|want)$/.test(d.status ?? '')) return 'want';
	if (/^(?:読書中|reading)$/.test(d.status ?? '') || d.verb === 'reopen') return 'reading';
	return undefined;
}

export const books: Resolver = async (d, ctx) => {
	const all = await readBooks(ctx.signal);
	if (d.kind !== 'book') return marks(d, ctx, all);
	const verb = verbOf(d);
	const label = (t: Book) => [t.title, t.author].filter(Boolean).join(' · ');
	if (verb === 'list') {
		const rows = all.filter(t => matches(d, t, label(t)) && contains(t.author || '', d.author) && (!readingStatus(d) || t.status === readingStatus(d)) &&
			(d.favorite == null || t.isFavorite === d.favorite) && (d.recommend == null || t.isRecommended === d.recommend));
		return listing(copy.book, [copy.name, copy.author, copy.status, copy.page, copy.audience],
			rows.map(t => [t.title, t.author || '—', statusLabel[t.status], t.currentPage + ' / ' + (t.totalPages || '—'), audienceName(t.visibility)]), collectionLink);
	}
	if (!['create', 'edit', 'progress', 'complete', 'reopen', 'delete'].includes(verb)) return result(copy.unsupported);
	const old = candidate(all, d, t => t.title, label);
	if (old && 'type' in old) return old;
	const title = d.title || old?.title;
	if (!title) return ask(copy.whichTitle, 'title');
	const visibility = audience(d.visibility) || old?.visibility || 'private';
	const status = readingStatus(d) || old?.status || 'reading';
	const totalPages = d.total ?? old?.totalPages;
	const currentPage = d.page ?? old?.currentPage;
	if (title.length > 512 || (d.author?.length || 0) > 256 || totalPages != null && (totalPages < 1 || totalPages > 100000) ||
		(currentPage ?? 0) > (totalPages || 100000)) return result(copy.invalidValue);
	const payload = {
		title, status, visibility, currentPage: d.page, totalPages: d.total, author: d.author, isFavorite: d.favorite, isRecommended: d.recommend,
	};
	if (!old) return hatadyForm({ type: 'book' }, { ...payload, description: d.description, memo: d.memo }, [
		[copy.book, title], [copy.author, d.author], [copy.pages, d.total], [copy.status, statusLabel[status]],
	]);
	const children = old && verb === 'delete' ? await bookDetail(old.id, ctx.signal) : undefined;
	const change = await libraryChange(d, ctx, {
		name: copy.book, title, old, links: collectionLink, payload,
		confirm: visibility !== 'private' || old != null && visibility !== old.visibility,
		version: t => snapshot(t, ['updatedAt', 'title', 'author', 'totalPages', 'currentPage', 'status', 'visibility', 'isFavorite', 'isRecommended']),
		fields: [
			[copy.name, old?.title, title], [copy.author, old?.author, d.author ?? old?.author],
			[copy.status, old && statusLabel[old.status], statusLabel[status]], [copy.page, old?.currentPage, currentPage],
			[copy.pages, old?.totalPages, totalPages], [copy.favorite, yes(old?.isFavorite), yes(d.favorite ?? old?.isFavorite)],
			[copy.recommend, yes(old?.isRecommended), yes(d.recommend ?? old?.isRecommended)],
			[copy.audience, old && audienceName(old.visibility), audienceName(visibility)],
			[copy.bookmark, children?.bookmarks.length, undefined], [copy.readingMemo, children?.memos.length, undefined],
		],
		reload: async id => (await bookDetail(id)).book,
		save: async () => {
			await misskeyApi('hata/hatady/books/update', { bookId: old.id, ...payload });
			return old.id;
		},
		remove: async bookId => {
			const current = await bookDetail(bookId);
			if (children ? JSON.stringify([children.memos, children.bookmarks]) !== JSON.stringify([current.memos, current.bookmarks]) : current.memos.length || current.bookmarks.length) throw invalidated();
			await misskeyApi('hata/hatady/books/delete', { bookId });
		},
	});
	if (children && (children.memos.length || children.bookmarks.length) && change.type === 'mutation') change.answer.text += '\n' + copy.children;
	return change;
};
