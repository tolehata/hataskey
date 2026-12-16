/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { copy, normalized, result } from './core.js';
import type { Intent, Link, Result } from './types.js';

const pageLength = 10;
const labels = i18n.tsx._hata._hatabo;
export type BrowseItem = { id: string; title: string; detail: string; path: string };
export type BrowseRows = { items: BrowseItem[]; more?: boolean; limited?: boolean; paged?: boolean };

// カーソルは表示する項目ではなく API が返した最終行から進める。検索・ページ指定時も無制限に読まない。
export async function collectRows<T extends { id: string }>(
	d: Intent, fetch: (limit: number, untilId?: string) => Promise<T[]>, format: (row: T) => BrowseItem | undefined,
): Promise<BrowseRows> {
	const items: BrowseItem[] = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	const requested = (d.page ?? 1) * pageLength;
	for (let n = 0; n < 5; n++) {
		const rows = await fetch(100, cursor);
		for (const row of rows) {
			if (seen.has(row.id)) continue;
			seen.add(row.id);
			const item = format(row);
			if (item) items.push(item);
		}
		if (rows.length < 100) return { items };
		const last = rows.at(-1)?.id;
		if (!last || cursor === last) break;
		cursor = last;
		if (items.length > requested && !d.countOnly && !d.on) return { items, more: true };
	}
	return { items, limited: true };
}

export function browse(d: Intent, title: string, data: BrowseRows, directory: Link): Result {
	const page = d.page ?? 1;
	const start = data.paged ? 0 : (page - 1) * pageLength;
	const all = data.items;
	const rows = all.slice(start, start + pageLength);
	const summary = labels.found({ name: title, count: String(all.length) });
	const heading = labels.contentPage({ name: title, page: String(page) });
	const text = [d.countOnly ? summary : !data.more && all.length <= pageLength && page === 1 ? title : heading,
		!rows.length ? copy.noMatch : null, data.limited ? copy.contentLimit : null].filter(Boolean).join(' · ');
	const links = [directory];
	if (d.countOnly) return result(text, { links });
	if (d.position != null) {
		const item = rows[d.position - 1];
		if (!item || !d.ids || item.id !== d.ids[d.position - 1]) return result(copy.stale, { links });
		return result(copy.openInApp, { links: [{ label: item.title, path: item.path }], autoOpen: true });
	}
	if (d.on && !data.more && !data.limited && d.query) {
		const exact = all.filter(row => normalized(row.title) === normalized(d.query!));
		if (exact.length === 1) return result(copy.openInApp, { links: [{ label: exact[0].title, path: exact[0].path }], autoOpen: true });
	}
	const context: Intent = { ...d, page, on: false, ids: rows.map(r => r.id) };
	const next = data.more || start + rows.length < all.length;
	return result(text, {
		summary: text, linkedRows: true, links: [...rows.map(r => ({ label: r.title, path: r.path })), ...links],
		table: { layout: 'results', columns: [copy.name, i18n.ts.description], rows: rows.map((r, i) => [r.title, '#' + (i + 1) + ' · ' + r.detail]) },
		resultPages: next || page > 1 ? {
			previous: page > 1 ? { ...context, page: page - 1 } : undefined,
			next: next ? { ...context, page: page + 1 } : undefined,
		} : undefined,
	}, context);
}
