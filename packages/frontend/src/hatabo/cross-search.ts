/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { hatagoesAppForPath, hatagoesUrl } from '@/utility/hatagoes-navigation.js';
import { hatagoesSearchResultUrl } from '@/utility/hatagoes-search.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { ask, copy, result } from './core.js';
import { canFeed } from './apps.js';
import { browse } from './browse.js';
import type { BrowseItem } from './browse.js';
import type { Resolver } from './types.js';

const lexicon = i18n.ts._hata._hatask._goesSearch;
const brands = { hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' };
const types: Record<string, string> = {
	event: lexicon.event, todo: copy.task, mood: lexicon.mood, meal: lexicon.meal, recipe: lexicon.recipe,
	cookingRecord: lexicon.cookingRecord, flower: lexicon.flower, log: lexicon.record, book: lexicon.book,
	bookMemo: lexicon.readingNote, bookmark: lexicon.link, work: lexicon.work, session: lexicon.viewingRecord,
	issue: lexicon.issue, comment: lexicon.comment, project: lexicon.project,
	emojiRequest: lexicon.emojiRequest, emojiChangeRequest: lexicon.emojiChangeRequest,
};

export const crossSearch: Resolver = async (d, ctx) => {
	const app = d.field === 'hatady' || d.field === 'hatafeed' || d.field === 'hatask' ? d.field : 'all';
	if (app === 'hatafeed' && !canFeed()) return result(copy.notAllowed);
	const query = d.query?.trim();
	if (!query) return ask(copy.crossQuery, 'query');
	const page = d.page ?? 1;
	if (!Number.isInteger(page) || page < 1 || page > 10000 || query.length > 100) return result(copy.invalidValue);
	const offset = (page - 1) * 10;
	ctx.phase(copy.searching, true);
	const response = await misskeyApi('hata/hatagoes/search', { app, query, offset, limit: 10 }, undefined, ctx.signal);
	const items: BrowseItem[] = [];
	for (const row of response.items) {
		if (!Object.hasOwn(brands, row.app) || !Object.hasOwn(types, row.kind) || hatagoesAppForPath(row.url) !== row.app ||
			(app !== 'all' && app !== row.app) || (row.app === 'hatafeed' && !canFeed())) continue;
		const brand = brands[row.app as keyof typeof brands];
		// 気持ちの記録はタイトルに本文が入ることがある。HATabo では元の画面に案内する。
		const title = row.kind === 'mood' ? lexicon.mood : row.title || lexicon.untitled;
		items.push({ id: row.id, title, detail: brand + ' · ' + types[row.kind], path: hatagoesSearchResultUrl(row) });
	}
	const heading = app === 'all' ? copy.crossSearch : brands[app] + ' · ' + i18n.ts.search;
	const view = browse(d, heading, { items, paged: true, more: response.hasMore }, { label: i18n.ts.search, path: hatagoesUrl('search') });
	if (d.position == null) {
		// 過去の回答を操作しても、直近の別の依頼を絞り込んでしまわないよう検索語をこの回答に固定する。
		view.answer.resultFilters = Object.entries({ all: lexicon.all, ...brands })
			.filter(([field]) => field !== 'hatafeed' || canFeed()).map(([field, label]) => ({
				label, active: field === app,
				intent: { kind: 'contentList', app: 'across', field, query, page: 1, list: true, verb: 'list' },
			}));
	}
	return view;
};
