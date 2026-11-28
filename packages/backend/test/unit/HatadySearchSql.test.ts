/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// 旗鯖fork(2026-11-27 実機で見つけた不具合): Hatady の横断検索（hata/hatady/search）が 500
// （column session.worksnapshot does not exist）。TypeORM は where の文字列の「別名.プロパティ名」を列名に置き換えるが、
// 直後が `::`（型の変換）だと置き換えず、そのまま Postgres に渡る。引用符の無い camelCase は小文字にされて列が見つからない。
// （log.details::text などは列名が小文字なので偶然動いていた）
const source = readFileSync(resolve(process.cwd(), 'src/core/HatadyService.ts'), 'utf8');

describe('Hatady の横断検索の SQL', () => {
	test('記録（映画・ゲーム）の作品の写し workSnapshot は、引用符つきの列名で文字列にして探す', () => {
		const search = source.slice(source.indexOf('public async search('), source.indexOf('public async getStatsDetail('));
		expect(search).toContain('"session"."workSnapshot"::text ILIKE :q');
		expect(search).not.toContain('session.workSnapshot::text');
	});

	test('このファイルの where の文字列に、引用符の無い camelCase の列名を `::` で型変換する書き方が残っていない', () => {
		// 「別名.camelCase::」（例：session.workSnapshot::text）。小文字だけの列名（log.details::text）は Postgres の小文字化と一致するので対象外
		const unquoted = [...source.matchAll(/['(\s]([a-z][a-zA-Z]*)\.([a-z]+[A-Z][a-zA-Z]*)::[a-z]+/gu)].map(match => `${match[1]}.${match[2]}`);
		expect(unquoted).toEqual([]);
	});
});
