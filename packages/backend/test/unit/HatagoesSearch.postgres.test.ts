/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { HATAGOES_SEARCH_SQL, HatagoesSearchService, type HatagoesSearchApp } from '@/core/HatagoesSearchService.js';
import { MiBlocking, MiMuting, MiRegistryItem, MiUser } from '@/models/_.js';
import { MiFeedbackComment } from '@/models/FeedbackComment.js';
import { MiFeedbackIssue } from '@/models/FeedbackIssue.js';
import { MiFeedbackProject } from '@/models/FeedbackProject.js';
import { MiHatadyBook } from '@/models/HatadyBook.js';
import { MiHatadyComment } from '@/models/HatadyComment.js';
import { MiHatadyFollowing } from '@/models/HatadyFollowing.js';
import { MiHatadyLog } from '@/models/HatadyLog.js';
import { MiHataskEvent } from '@/models/HataskEvent.js';

// 速くする前の絞り込み。今の SQL のこの部分だけを戻して、同じデータで結果と並びを比べる。
const OLD_MATCHED = `matched AS (
	SELECT id, app, kind, title, text, url, "targetId", "userId", sort_at
	FROM sources WHERE normalize(search_text, NFKC) ILIKE $2
)`;
const OLD_SQL = HATAGOES_SEARCH_SQL.replace(/matched AS \([\s\S]*?\n\)(?=, page AS)/, () => OLD_MATCHED);

// 正規化の要る字と要らない字、ILIKE の特別な字を混ぜる。同じ時刻の行もあり、並びは id まで見ないと決まらない。
const TEXTS: Record<string, string> = {
	ascii: 'ABC123 Gakki',
	fullwidth: 'ＡＢＣ１２３　Ｇａｋｋｉ！',
	kana: 'ガッキの練習',
	halfKana: 'ｶﾞｯｷの練習',
	decomposed: 'カ\u3099ッキの練習',
	hiragana: 'がくしゅう',
	hiraganaDecomposed: 'か\u3099くしゅう',
	latin: 'Café',
	latinDecomposed: 'Cafe\u0301',
	compat: '㈱旗鯖 ① ㌔ ﬁn Å',
	compatPlain: '(株)旗鯖 1 キロ fin Å',
	emoji: '👩‍💻 がんばる 🔥',
	emojiVariation: '❤️ ™ がんばる',
	hangul: '한글',
	hangulDecomposed: '한글'.normalize('NFD'),
	percent: '達成率 50% です',
	percentFull: '達成率 ５０％ です',
	percentNone: '達成率 505 です',
	underscore: 'snake_case',
	underscoreNone: 'snakeXcase',
	backslash: 'C:\\temp',
	backslashFull: 'Ｃ：＼temp',
	empty: '',
};
const QUERIES = [
	'abc123', 'ＡＢＣ', 'gakki', 'ガッキ', 'ｶﾞｯｷ', 'カ\u3099', 'カ', '\u3099', 'が', 'か', 'か\u3099く', 'café', 'cafe', 'e\u0301', '(株)', '㈱', '1', '①', 'キロ', '㌔', 'fin', 'Å',
	'👩‍💻', '👩', '🔥', '❤', '❤️', 'tm', '™', '한', '\u1112', '50%', '５０％', '%', '_', 'e_c', '\\', '＼', 'C:\\t', '!', '！', '旗鯖', ' ', '本', '題', 'mix', '見つからない語',
];

let db: DataSource;
beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => {
	await db?.destroy();
});

describe('HataGoes の横断検索（HA-06）', () => {
	const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
	const insert = (entity: { new (): object }, rows: object[]) => db.getRepository(entity).insert(rows as never);
	const log = (id: string, userId: string, title: string, patch: Partial<MiHatadyLog> = {}) => ({ id, createdAt: at(0), studiedAt: at(0), userId, title, subject: '題', visibility: 'public', ...patch });

	beforeAll(async () => {
		await insert(MiUser, ['viewer', 'friend', 'other', 'blocked', 'blocker', 'muted'].map(id => ({ id, username: id, usernameLower: id })));
		await insert(MiUser, [{ id: 'suspended', username: 'suspended', usernameLower: 'suspended', isSuspended: true }, { id: 'deleted', username: 'deleted', usernameLower: 'deleted', isDeleted: true }]);
		await insert(MiBlocking, [{ id: 'b1', blockerId: 'viewer', blockeeId: 'blocked' }, { id: 'b2', blockerId: 'blocker', blockeeId: 'viewer' }]);
		await insert(MiMuting, [{ id: 'm1', muterId: 'viewer', muteeId: 'muted' }]);
		await insert(MiHatadyFollowing, [{ id: 'f1', createdAt: at(0), followerId: 'viewer', followeeId: 'friend' }]);

		const entries = Object.entries(TEXTS);
		// 本文が NULL の行と、空の行も入る
		await insert(MiHatadyLog, entries.map(([key, text], i) => log(`log-${key}`, 'other', text, { body: i % 3 === 0 ? null : text, studiedAt: at(i % 5) })));
		await insert(MiHatadyLog, [
			log('mix-friend', 'friend', 'ｍｉｘ', { visibility: 'followers' }),
			log('mix-followers', 'other', 'mix', { visibility: 'followers' }),
			log('mix-private', 'other', 'ｍｉｘ', { visibility: 'private' }),
			log('mix-own', 'viewer', 'mix', { visibility: 'private' }),
			log('mix-blocked', 'blocked', 'mix'),
			log('mix-blocker', 'blocker', 'ｍｉｘ'),
			log('mix-suspended', 'suspended', 'mix'),
			log('mix-deleted', 'deleted', 'mix'),
		]);
		await insert(MiHatadyBook, entries.map(([key, text], i) => ({ id: `book-${key}`, createdAt: at(0), updatedAt: at(i % 4), userId: 'other', title: `本 ${text}`, author: i % 2 === 0 ? null : text, visibility: 'public' })));
		await insert(MiHatadyComment, [
			{ id: 'mix-c1', createdAt: at(1), logId: 'log-ascii', userId: 'friend', text: 'ＭＩＸ' },
			{ id: 'mix-c2', createdAt: at(1), logId: 'log-ascii', userId: 'muted', text: 'mix' },
			{ id: 'mix-c3', createdAt: at(1), logId: 'log-ascii', userId: 'suspended', text: 'mix' },
			{ id: 'mix-c4', createdAt: at(1), logId: 'mix-suspended', userId: 'friend', text: 'mix' },
		]);
		await insert(MiHataskEvent, ['suspended', 'deleted'].map(userId => ({ id: `mix-${userId}`, userId, title: 'mix', date: '2026-01-01', createdAt: at(0), visibility: 'public' })));
		await insert(MiHataskEvent, entries.map(([key, text], i) => ({ id: `event-${key}`, userId: 'other', title: text, date: '2026-01-01', createdAt: at(i % 3), visibility: 'public' })));
		await insert(MiRegistryItem, [
			{ id: 'r1', updatedAt: at(2), userId: 'viewer', key: 'todos', scope: ['client', 'hatask'], domain: null, value: entries.map(([key, text]) => ({ id: key, text })) },
			{ id: 'r2', updatedAt: at(2), userId: 'viewer', key: 'moods', scope: ['client', 'hatask'], domain: null, value: [{ note: 'ｶﾞｯｷ mix' }, { note: null }, {}] },
			{ id: 'r3', updatedAt: at(2), userId: 'viewer', key: 'settings', scope: ['client', 'hatask'], domain: null, value: { note: 'mix' } },
			{ id: 'r4', updatedAt: at(2), userId: 'other', key: 'todos', scope: ['client', 'hatask'], domain: null, value: [{ id: 'x', text: 'mix' }] },
		]);
		const project = { createdAt: at(0), updatedAt: at(3), ownerId: 'other', description: 'ｍｉｘ' };
		await insert(MiFeedbackProject, [{ id: 'mix-p1', name: 'open', ...project }, { id: 'mix-p2', name: 'stopped', suspended: true, ...project }]);
		const issue = { createdAt: at(0), updatedAt: at(3), createdById: 'other', projectId: 'mix-p1' };
		await insert(MiFeedbackIssue, [
			...entries.map(([key, text], i) => ({ id: `issue-${key}`, title: `要望 ${i}`, description: text, number: i + 10, ...issue })),
			{ id: 'mix-i1', title: 'ｍｉｘ', description: '', number: 1, ...issue },
			{ id: 'mix-i2', title: 'mix', description: '', number: 2, category: 'security', ...issue },
			{ id: 'mix-i3', title: 'mix', description: '', number: 3, ...issue, projectId: 'mix-p2' },
		]);
		await insert(MiFeedbackComment, [{ id: 'mix-fc1', createdAt: at(4), feedbackId: 'issue-ascii', userId: 'other', text: 'mix' }]);
	});

	function search(query: string, options: { sql?: string; me?: string; app?: HatagoesSearchApp; offset?: number; limit?: number; access?: boolean; staff?: boolean } = {}) {
		const { sql = HATAGOES_SEARCH_SQL, me = 'viewer', app = 'all', offset = 0, limit = 1000, access = true, staff = false } = options;
		const manager = { query: (_: string, params: unknown[]) => db.query(sql, params) };
		return new HatagoesSearchService({ manager } as never, { canAccess: async () => access, isStaff: async () => staff } as never)
			.search({ id: me } as MiUser, query, app, offset, limit);
	}

	const ids = async (query: string, options = {}) => (await search(query, options)).items.map(item => item.id);

	test('比べる相手は、絞り込みだけを戻した前の SQL', () => {
		expect(OLD_SQL).not.toBe(HATAGOES_SEARCH_SQL);
		expect(OLD_SQL).toContain('FROM sources WHERE normalize(search_text, NFKC) ILIKE $2\n), page AS (');
		expect(OLD_SQL).not.toContain('NORMALIZED');
	});

	test.each(QUERIES)('「%s」の結果・件数・並びが前の SQL と同じ', async query => {
		for (const me of ['viewer', 'other', 'blocked']) {
			for (const [access, staff] of [[false, false], [true, false], [true, true]]) {
				expect(await search(query, { me, access, staff })).toEqual(await search(query, { sql: OLD_SQL, me, access, staff }));
			}
		}
		for (const app of ['hatask', 'hatady', 'hatafeed'] as const) {
			for (const offset of [0, 3, 6]) {
				expect(await search(query, { app, offset, limit: 3 })).toEqual(await search(query, { sql: OLD_SQL, app, offset, limit: 3 }));
			}
		}
	});

	test('search_text は 1 行につき 1 回だけ作り、絞り込みはその列を読む', async () => {
		const plan = (await db.query(`EXPLAIN (VERBOSE, COSTS OFF) ${HATAGOES_SEARCH_SQL}`, ['viewer', '%a%', 0, 20, 'all', true, false]) as { 'QUERY PLAN': string }[]).map(row => row['QUERY PLAN']);
		const filters = plan.filter(line => line.includes('NORMALIZED'));
		expect(filters).toHaveLength(1);
		expect(filters[0]).not.toContain('concat_ws');
		expect(filters[0]).toMatch(/search_text IS NFKC NORMALIZED/);
	});

	test('1 行ずつの判定も、空と NULL を含めて前と同じ', async () => {
		const texts = [...Object.values(TEXTS), null];
		for (const query of QUERIES.filter(query => query.trim() !== '')) {
			const rows = await db.query(`
				SELECT t.search_text, normalize(t.search_text, NFKC) ILIKE $2 AS old,
					CASE WHEN t.search_text IS NFKC NORMALIZED THEN t.search_text ELSE normalize(t.search_text, NFKC) END ILIKE $2 AS new
				FROM unnest($1::text[]) t(search_text)`, [texts, `%${query.normalize('NFKC').replace(/([\\%_])/g, '\\$1')}%`]);
			expect(rows).toHaveLength(texts.length);
			for (const row of rows) expect(row.new, `${query} / ${row.search_text}`).toBe(row.old);
		}
	});

	test('表記の違いと ILIKE の特別な字を、字のとおりに探せる', async () => {
		const logs = async (query: string) => (await ids(query, { app: 'hatady' })).filter(id => id.startsWith('log:log-')).map(id => id.slice(8)).sort();
		expect(await logs('ａｂｃ')).toEqual(['ascii', 'fullwidth']);
		expect(await logs('ｶﾞｯｷ')).toEqual(['decomposed', 'halfKana', 'kana']);
		expect(await logs('がく')).toEqual(['hiragana', 'hiraganaDecomposed']);
		expect(await logs('CAFE\u0301')).toEqual(['latin', 'latinDecomposed']);
		expect(await logs('㈱')).toEqual(['compat', 'compatPlain']);
		expect(await logs('🔥')).toEqual(['emoji']);
		expect(await logs('50%')).toEqual(['percent', 'percentFull']);
		expect(await logs('e_c')).toEqual(['underscore']);
		expect(await logs('\\')).toEqual(['backslash', 'backslashFull']);
		expect(await search('   ')).toMatchObject({ items: [], total: 0 });
	});

	test('公開範囲・ブロック・ミュート・HataFeed の権限は変わらない', async () => {
		const own = ['comment:mix-fc1', 'issue:mix-i1', 'project:mix-p1', 'registry:moods:r2:1', 'hatady-comment:mix-c1', 'log:mix-own', 'log:mix-friend'];
		expect(await ids('mix')).toEqual(own);
		// 凍結・削除した利用者の Hatady の記録とコメントは他人に出ず、本人には出る
		expect(await ids('mix', { me: 'suspended', app: 'hatady' })).toEqual(expect.arrayContaining(['log:mix-suspended', 'hatady-comment:mix-c3', 'hatady-comment:mix-c4']));
		// 凍結・削除した利用者の予定も同じ（他人に出ないことは上の own で見ている）
		for (const me of ['suspended', 'deleted']) expect((await ids('mix', { me, app: 'hatask' })).filter(id => id.startsWith('event:'))).toEqual([`event:mix-${me}`]);
		expect(await search('mix', { limit: 2 })).toMatchObject({ total: 7, counts: { hatask: 1, hatady: 3, hatafeed: 3 }, hasMore: true });
		expect(await ids('mix', { access: false })).toEqual(own.slice(3));
		expect((await ids('mix', { staff: true, app: 'hatafeed' })).sort()).toEqual(['comment:mix-fc1', 'issue:mix-i1', 'issue:mix-i2', 'issue:mix-i3', 'project:mix-p1', 'project:mix-p2']);
	});
});
