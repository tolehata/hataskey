/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { HATAGOES_SEARCH_SQL, HatagoesSearchService, hatagoesSearchPattern } from './HatagoesSearchService.js';

describe('HataGoes search input and visibility contract', () => {
	test('one character searches, while blank input cannot become a full data scan', () => {
		expect(hatagoesSearchPattern('本')).toBe('%本%');
		expect(hatagoesSearchPattern(' ＡＢ ')).toBe('%AB%');
		expect(hatagoesSearchPattern(' \u3000 ')).toBeNull();
	});

	test('escapes SQL LIKE wildcards and backslashes', () => {
		expect(hatagoesSearchPattern('50%_\\')).toBe('%50\\%\\_\\\\%');
	});

	test('uses only bounded Hatask Registry keys and parameters for input', () => {
		expect(HATAGOES_SEARCH_SQL).toContain("r.scope=ARRAY['client','hatask']::varchar[]");
		expect(HATAGOES_SEARCH_SQL).toContain("r.key IN ('events','todos','moods','meals','flower','gallery')");
		expect(HATAGOES_SEARCH_SQL).toContain("SELECT * FROM registry_rows WHERE key IN ('events','todos')");
		expect(HATAGOES_SEARCH_SQL).toContain('jsonb_object_agg(field.key,field.value ORDER BY e."updatedAt",e.registry_id,e.ordinality)');
		expect(HATAGOES_SEARCH_SQL).toContain('WHERE CASE WHEN search_text IS NFKC NORMALIZED THEN search_text ELSE normalize(search_text, NFKC) END ILIKE $2');
		expect(HATAGOES_SEARCH_SQL).toContain('OFFSET $3 LIMIT $4');
	});

	test('does not expose cooking records or community flowers beyond their existing lists', () => {
		const cooking = HATAGOES_SEARCH_SQL.slice(HATAGOES_SEARCH_SQL.indexOf("SELECT 'cooking:'"), HATAGOES_SEARCH_SQL.indexOf("SELECT 'log:'"));
		expect(cooking).toContain('WHERE cr."userId"=$1');
		expect(cooking).not.toContain('cr.visibility');
		const flowers = HATAGOES_SEARCH_SQL.slice(HATAGOES_SEARCH_SQL.indexOf("SELECT 'flower:'"), HATAGOES_SEARCH_SQL.indexOf("SELECT 'cooking:'"));
		expect(flowers).toContain("f.id, f.\"userId\"");
		expect(flowers).toContain('owner.host IS NULL');
		expect(flowers).toContain('owner."isSuspended"=FALSE');
		expect(flowers).toContain('m."muterId"=$1 AND m."muteeId"=f."userId"');
		expect(flowers).toContain('b."blockerId"=$1');
		expect(flowers).toContain('b."blockeeId"=$1');
	});

	test('hides events of suspended or deleted authors from others, but never from the author', () => {
		const events = HATAGOES_SEARCH_SQL.slice(HATAGOES_SEARCH_SQL.indexOf("SELECT 'event:'"), HATAGOES_SEARCH_SQL.indexOf("SELECT 'recipe:'"));
		const [own, others] = events.split('OR (e."userId"<>$1');
		expect(others).toContain('AND EXISTS (SELECT 1 FROM "user" owner WHERE owner.id=e."userId" AND owner."isDeleted"=FALSE AND owner."isSuspended"=FALSE)');
		expect(own).not.toContain('isSuspended');
	});

	test('hides Hatady content of suspended or deleted owners and commenters from others', () => {
		const active = (id: string) => `EXISTS (SELECT 1 FROM "user" owner WHERE owner.id=${id} AND owner."isDeleted"=FALSE AND owner."isSuspended"=FALSE)`;
		const section = (from: string, to: string) => HATAGOES_SEARCH_SQL.slice(HATAGOES_SEARCH_SQL.indexOf(`SELECT '${from}:'`), HATAGOES_SEARCH_SQL.indexOf(`SELECT '${to}:'`));
		expect(section('log', 'book')).toContain(active('l."userId"'));
		expect(section('book', 'work')).toContain(active('b."userId"'));
		expect(section('work', 'session')).toContain(active('w."userId"'));
		expect(section('session', 'hatady-comment')).toContain(active('s."userId"'));
		expect(section('hatady-comment', 'media-comment')).toContain(active('l."userId"'));
		expect(section('hatady-comment', 'media-comment')).toContain(`(c."userId"=$1 OR ${active('c."userId"')}`);
		expect(section('media-comment', 'memo')).toContain(active('COALESCE(w."userId",s."userId")'));
		expect(section('media-comment', 'memo')).toContain(`(mc."userId"=$1 OR ${active('mc."userId"')}`);
	});

	test('uses JSONB text for JSONB arrays and SQL array function for SQL arrays', () => {
		expect(HATAGOES_SEARCH_SQL).toContain('l.tags::text');
		expect(HATAGOES_SEARCH_SQL).toContain('w.highlights::text');
		expect(HATAGOES_SEARCH_SQL).not.toContain("array_to_string(l.tags");
		expect(HATAGOES_SEARCH_SQL).not.toContain("array_to_string(w.highlights");
		expect(HATAGOES_SEARCH_SQL).toContain("array_to_string(r.tags,' ')");
		expect(HATAGOES_SEARCH_SQL).toContain("array_to_string(e.aliases,' ')");
	});

	test('gates private HataFeed content before both page and counts', () => {
		expect(HATAGOES_SEARCH_SQL).toContain("$7 OR i.category<>'security'");
		expect(HATAGOES_SEARCH_SQL).toContain('p.suspended=FALSE OR p."ownerId"=$1 OR $7');
		expect(HATAGOES_SEARCH_SQL).toContain("e.\"requestedById\"=$1");
		expect(HATAGOES_SEARCH_SQL.indexOf('), matched AS (')).toBeGreaterThan(HATAGOES_SEARCH_SQL.indexOf('FROM feedback_emoji_change_request'));
	});

	test('passes access decisions as SQL parameters and derives pagination from filtered total', async () => {
		const query = vi.fn().mockResolvedValue([{ items: [{ id: 'book:1', app: 'hatady', kind: 'book', title: '本', text: '', url: '/hatady?tab=collection' }], total: 3, hatask: 1, hatady: 3, hatafeed: 0 }]);
		const service = new HatagoesSearchService(
			{ manager: { query } } as unknown as ConstructorParameters<typeof HatagoesSearchService>[0],
			{ canAccess: async () => false, isStaff: async () => false } as unknown as ConstructorParameters<typeof HatagoesSearchService>[1],
		);
		const result = await service.search({ id: 'viewer' } as Parameters<typeof service.search>[0], ' 本 ', 'hatady', 1, 1);
		expect(query).toHaveBeenCalledWith(HATAGOES_SEARCH_SQL, ['viewer', '%本%', 1, 1, 'hatady', false, false]);
		expect(result).toMatchObject({ total: 3, counts: { hatask: 1, hatady: 3, hatafeed: 0 }, hasMore: true });
		await expect(service.search({ id: 'viewer' } as Parameters<typeof service.search>[0], '   ', 'all', 0, 20)).resolves.toMatchObject({ total: 0, items: [] });
		expect(query).toHaveBeenCalledTimes(1);
	});
});
