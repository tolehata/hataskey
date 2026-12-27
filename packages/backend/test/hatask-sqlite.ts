/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * サービスの SQL をメモリの SQLite で実行し、選ばれる行を確かめる。配列の引数は JSON にして渡す。
 * 型の指定・配列・時刻だけを置き換えるので、PostgreSQL のロックや計画は対象にしない。
 */
export function hataskSqlite(schema: string) {
	const sql = new DatabaseSync(':memory:');
	sql.exec(schema);
	const translate = (statement: string) => statement
		.replace('SELECT $1,unnest($2::varchar[]),$3 ON', 'SELECT $1,value,$3 FROM json_each($2) WHERE true ON')
		.replace(/unnest\((\$\d+)::varchar\[\]\) (\w+)\(id\)/g, '(SELECT value AS id FROM json_each($1)) $2')
		.replace(/ANY\((\$\d+)::varchar\[\]\)/g, '(SELECT value FROM json_each($1))')
		.replace(/=\(SELECT value/g, ' IN (SELECT value')
		.replace(/ OFFSET /g, ' LIMIT -1 OFFSET ')
		.replace(/::\w+/g, '');
	const bind = (value: unknown): SQLInputValue => value instanceof Date ? value.toISOString() : Array.isArray(value) ? JSON.stringify(value) : value as SQLInputValue;
	const query = (statement: string, params: unknown[] = []): Record<string, unknown>[] => {
		const rows = sql.prepare(translate(statement)).all(Object.fromEntries(params.map((value, i) => ['$' + (i + 1), bind(value)])));
		return rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, /At$/.test(key) && typeof value === 'string' ? new Date(value) : value])));
	};
	return { sql, query };
}
