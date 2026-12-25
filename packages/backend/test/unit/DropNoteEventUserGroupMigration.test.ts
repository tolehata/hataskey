/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { DropNoteEventUserGroup1797900000000 } from '../../migration/1797900000000-drop-note-event-user-group.js';

async function run(direction: 'up' | 'down'): Promise<string[]> {
	const query = vi.fn();
	await new DropNoteEventUserGroup1797900000000()[direction]({ query });
	return query.mock.calls.map(call => String(call[0]));
}

const indexOf = (sql: string[], pattern: RegExp): number => {
	const index = sql.findIndex(statement => pattern.test(statement));
	expect(index, String(pattern)).toBeGreaterThanOrEqual(0);
	return index;
};

describe('DropNoteEventUserGroup1797900000000', () => {
	test('古い DM の外部キーを外してからグループを消し、DM・ノートの行は消さない', async () => {
		const sql = await run('up');
		expect(indexOf(sql, /"messaging_message" DROP CONSTRAINT/)).toBeLessThan(indexOf(sql, /DROP TABLE IF EXISTS "user_group"$/));
		// 行を消すのは、対象が「グループ」のアンテナだけ
		expect(sql.filter(statement => /DELETE FROM|TRUNCATE|CASCADE/.test(statement))).toEqual([`DELETE FROM "antenna" WHERE "src"::"text" = 'group'`]);
	});

	test('対象が「グループ」のアンテナを消してから、enum を作り直す', async () => {
		const sql = await run('up');
		expect(indexOf(sql, /DELETE FROM "antenna"/)).toBeLessThan(indexOf(sql, /CREATE TYPE "public"\."antenna_src_enum"/));
		expect(sql.find(statement => statement.startsWith('CREATE TYPE "public"."antenna_src_enum"'))).not.toContain(`'group'`);
	});

	test('Hatask の行事の表には触れない', async () => {
		for (const direction of ['up', 'down'] as const) expect((await run(direction)).join('\n')).not.toMatch(/hatask|hata_/);
	});

	test('down は、参照される表から作り直し、残っている DM を確かめずに外部キーを付け直す', async () => {
		const sql = await run('down');
		expect(indexOf(sql, /CREATE TABLE "user_group" /)).toBeLessThan(indexOf(sql, /CREATE TABLE "user_group_joining"/));
		expect(indexOf(sql, /CREATE TABLE "user_group_joining"/)).toBeLessThan(indexOf(sql, /"FK_ccbf5a8c0be4511133dcc50ddeb"/));
		expect(sql[indexOf(sql, /"messaging_message" ADD CONSTRAINT/)]).toMatch(/NOT VALID$/);
	});
});
