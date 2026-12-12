/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * PostgreSQL check for Hatask Recap statistics (HataskRecapStatsService) and its migration.
 * Run with installed backend dependencies, from this repository:
 *   HATASK_RECAP_VERIFY_SOCKET=/tmp/hatask-recap-verify-socket node packages/backend/test/hatask-recap-postgres.mjs
 *   HATASK_RECAP_VERIFY_SOCKET=... HATASK_RECAP_VERIFY_SCHEMA_DB=<db> node packages/backend/test/hatask-recap-postgres.mjs
 *
 * Use ONLY a disposable PostgreSQL 15+ instance with network disabled, exposing its Unix socket at
 * the explicit verification path above. No TCP/default database fallback exists.
 * Scene A (default): database hatask_recap_verify; creates a unique schema with minimal tables and
 * fixed fixtures, checks exact numbers (including the Asia/Tokyo year boundary), and drops the schema.
 * Scene B (HATASK_RECAP_VERIFY_SCHEMA_DB): a database holding a schema-only copy of a real database;
 * runs the migration up/down/up and the queries on empty tables, to catch column name mismatches.
 * Fixture IDs are synthetic. Production connections and production data are forbidden.
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { transformSync } from '@swc/core';
import pg from 'pg';

const base = fileURLToPath(new URL('../', import.meta.url));
const socket = process.env.HATASK_RECAP_VERIFY_SOCKET;
if (!socket?.startsWith('/') || !socket.includes('hatask-recap-verify')) throw new Error('Set HATASK_RECAP_VERIFY_SOCKET to an isolated test socket directory containing hatask-recap-verify.');
const schemaDb = process.env.HATASK_RECAP_VERIFY_SCHEMA_DB;
const scriptStartedAt = Date.now();

// 本物の aidx と同じ形（時刻 8 + 個体 4 + 数 4）
const TIME2000 = 946684800000;
let counter = 0;
const genAidx = t => (t - TIME2000).toString(36).padStart(8, '0').slice(-8) + 'test' + (++counter).toString(36).padStart(4, '0').slice(-4);
const parseAidx = id => ({ date: new Date(parseInt(id.slice(0, 8), 36) + TIME2000) });

const work = mkdtempSync(join(tmpdir(), 'hatask-recap-verify-'));
const compile = (src, dest, replace = s => s) => {
	const s = replace(readFileSync(`${base}/${src}`, 'utf8'));
	writeFileSync(join(work, dest), transformSync(s, { filename: src, jsc: { parser: { syntax: 'typescript', decorators: true }, target: 'es2022', transform: { legacyDecorator: true, decoratorMetadata: true } }, module: { type: 'es6' } }).code);
};
const local = s => s.replace("'@/misc/parse-rfc3339-date.js'", "'./parse.mjs'").replace("'@/misc/hatask-recap.js'", "'./recap.mjs'").replace("'@/misc/hatask-recap-title.js'", "'./title.mjs'").replace("'@/misc/hatask-flower-catalog.js'", "'./catalog.mjs'");
compile('src/misc/parse-rfc3339-date.ts', 'parse.mjs');
compile('src/misc/hatask-recap.ts', 'recap.mjs', local);
compile('src/misc/hatask-recap-title.ts', 'title.mjs', local);
compile('src/misc/hatask-flower-catalog.ts', 'catalog.mjs');
const nest = s => local(s)
	.replace("import { Inject, Injectable } from '@nestjs/common';", 'const Inject = () => () => {}, Injectable = () => v => v;')
	.replace("import { DI } from '@/di-symbols.js';", 'const DI = { db: Symbol(), meta: Symbol(), redis: Symbol() };')
	.replace("import { IdService } from '@/core/IdService.js';", 'class IdService {}');
compile('src/core/HataskRecapStatsService.ts', 'stats.mjs', nest);
compile('src/core/HataskRecapService.ts', 'service.mjs', s => nest(s)
	.replace("import * as Redis from 'ioredis';", 'const Redis = {};')
	.replace("import { MetaService } from '@/core/MetaService.js';", 'class MetaService {}')
	.replace("import { RoleService } from '@/core/RoleService.js';", 'class RoleService {}')
	.replace("import { HataskRecapStatsService } from '@/core/HataskRecapStatsService.js';", 'class HataskRecapStatsService {}'));
writeFileSync(join(work, 'package.json'), JSON.stringify({ type: 'module' }));
const { HataskRecapStatsService } = await import(pathToFileURL(join(work, 'stats.mjs')).href);
const { HataskRecapService, HataskRecapError } = await import(pathToFileURL(join(work, 'service.mjs')).href);
const { hataskRecapRange } = await import(pathToFileURL(join(work, 'recap.mjs')).href);
const { HATASK_FLOWER_CATALOG } = await import(pathToFileURL(join(work, 'catalog.mjs')).href);
const { HataskRecap1797037200000 } = await import(pathToFileURL(`${base}/migration/1797037200000-hatask-recap.js`).href);

const schema = `hatask_recap_verify_${process.pid}_${Date.now()}`;
const pool = new pg.Pool(schemaDb
	? { host: socket, user: 'postgres', database: schemaDb }
	: { host: socket, user: 'postgres', database: 'hatask_recap_verify', options: `-c search_path=${schema}` });
const query = async (s, p) => (await pool.query(s, p)).rows;
const db = { query };
const stats = new HataskRecapStatsService(db, { gen: t => genAidx(t), parse: parseAidx });
const migration = new HataskRecap1797037200000();
const now = new Date('2026-12-20T03:00:00Z');
const range = hataskRecapRange(2026, now);
const noon = d => new Date(`${d}T03:00:00Z`); // Asia/Tokyo の昼
const sec = iso => Date.parse(iso) / 1000;

async function sceneB() {
	const [existing] = await query("SELECT to_regclass('hatask_recap') IS NOT NULL AS exists");
	if (existing.exists) await migration.down({ query });
	await migration.up({ query });
	await migration.down({ query });
	await migration.up({ query });
	console.log('PASS migration up/down/up on the schema copy');
	const global = await stats.collectGlobal(2026, range, now);
	assert.equal(global.notes.total, 0);
	assert.deepEqual(global.activePeak, { count: 0, at: null, hours: Array(24).fill(0) });
	assert.deepEqual(global.reactions, []);
	assert.deepEqual(global.flowers, { harvested: 0, drops: 0, festivalsBloomed: 0 });
	assert.equal(global.newcomers, 0);
	const nobody = genAidx(Date.parse('2025-06-01T00:00:00Z'));
	const personal = await stats.collectPersonal(nobody, 2026, range);
	assert.equal(personal.notes.total, 0);
	assert.deepEqual(personal.features, []);
	assert.deepEqual(personal.login, { days: 0, longestStreak: 0, countedDays: 354 });
	assert.deepEqual(personal.title, { id: 'mypace', value: null });
	console.log('PASS queries run on the real schema and return zeros for an empty year');
}

async function sceneA() {
	await query(`CREATE SCHEMA ${schema}`);
	await query(`
		CREATE TABLE "user" (id varchar(32) PRIMARY KEY, host varchar(128), "isBot" boolean NOT NULL DEFAULT false, "isDeleted" boolean NOT NULL DEFAULT false);
		CREATE TABLE meta (id varchar(32) PRIMARY KEY);
		CREATE TABLE system_account (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, type varchar NOT NULL);
		CREATE TABLE user_profile ("userId" varchar(32) PRIMARY KEY, "loggedInDates" varchar(32)[] NOT NULL DEFAULT '{}');
		CREATE TABLE "__chart__notes" (id serial PRIMARY KEY, date integer NOT NULL UNIQUE, "___local_inc" integer NOT NULL DEFAULT 0, "___local_diffs_renote" integer NOT NULL DEFAULT 0, "___local_diffs_reply" integer NOT NULL DEFAULT 0);
		CREATE TABLE "__chart__per_user_notes" (id serial PRIMARY KEY, date integer NOT NULL, "group" varchar(128) NOT NULL, "___inc" smallint NOT NULL DEFAULT 0, "___diffs_renote" smallint NOT NULL DEFAULT 0, "___diffs_reply" smallint NOT NULL DEFAULT 0);
		CREATE TABLE "__chart__per_user_reaction" (id serial PRIMARY KEY, date integer NOT NULL, "group" varchar(128) NOT NULL, "___local_count" smallint NOT NULL DEFAULT 0, "___remote_count" smallint NOT NULL DEFAULT 0);
		CREATE TABLE "__chart__active_users" (id serial PRIMARY KEY, date integer NOT NULL UNIQUE, "___read" integer NOT NULL DEFAULT 0);
		CREATE TABLE note_reaction (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "noteId" varchar(32) NOT NULL, reaction varchar(260) NOT NULL);
		CREATE TABLE emoji (id varchar(32) PRIMARY KEY, name varchar(128) NOT NULL, host varchar(128));
		CREATE TABLE utage_session (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, status varchar NOT NULL, "resolvedAt" timestamptz, "interruptedByUserId" varchar(32));
		CREATE TABLE hatask_flower (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "harvestedAt" timestamptz NOT NULL);
		CREATE TABLE hatask_flower_harvest (id varchar(64) PRIMARY KEY, "userId" varchar(32) NOT NULL, "speciesId" varchar(80) NOT NULL, season varchar(8) NOT NULL, entry jsonb NOT NULL);
		CREATE TABLE hatask_flower_request ("userId" varchar(32) REFERENCES "user"(id) ON DELETE CASCADE, id varchar(128), target varchar(16) NOT NULL, PRIMARY KEY("userId", id));
		CREATE TABLE hatask_flower_festival (id varchar(32) PRIMARY KEY, "bloomedAt" timestamptz);
		CREATE TABLE registry_item (id varchar(32) PRIMARY KEY, "updatedAt" timestamptz NOT NULL, "userId" varchar(32) NOT NULL, key varchar NOT NULL, scope varchar[] NOT NULL, domain varchar, value jsonb);
		CREATE TABLE hatask_drop_ledger ("userId" varchar(32), source varchar(16) NOT NULL, "sourceId" varchar(128) NOT NULL, day varchar(10) NOT NULL, PRIMARY KEY("userId", source, "sourceId"));
		CREATE TABLE hatady_log (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "studiedAt" timestamptz NOT NULL, "durationMinutes" integer NOT NULL, kind varchar NOT NULL);
		CREATE TABLE hatady_book (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, status varchar NOT NULL, "finishedAt" timestamptz);
		CREATE TABLE hatask_recipe (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "createdAt" timestamptz NOT NULL);
		CREATE TABLE hatask_cooking_record (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "cookedAt" timestamptz NOT NULL);
		CREATE TABLE feedback_issue (id varchar(32) PRIMARY KEY, "createdById" varchar(32), "createdAt" timestamptz NOT NULL, status varchar NOT NULL, closed boolean NOT NULL DEFAULT false);
		CREATE TABLE feedback_comment (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "createdAt" timestamptz NOT NULL);
		CREATE TABLE feedback_agree (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "createdAt" timestamptz NOT NULL);
		CREATE TABLE feedback_emoji_request (id varchar(32) PRIMARY KEY, "requestedById" varchar(32) NOT NULL, "createdAt" timestamptz NOT NULL, status varchar NOT NULL, "resubmitOfId" varchar(32));
		CREATE TABLE hatask_rsvp (id varchar(32) PRIMARY KEY, "userId" varchar(32) NOT NULL, "respondedAt" timestamptz NOT NULL);
	`);

	const u1 = genAidx(Date.parse('2025-06-01T00:00:00Z'));
	const u2 = genAidx(Date.parse('2026-03-01T00:00:00Z'));
	const u3 = genAidx(Date.parse('2026-04-01T00:00:00Z'));
	const sys = genAidx(Date.parse('2026-05-01T00:00:00Z'));
	const bot = genAidx(Date.parse('2026-05-02T00:00:00Z'));
	const del = genAidx(Date.parse('2026-05-03T00:00:00Z'));
	await query(`INSERT INTO "user"(id, host, "isBot", "isDeleted") VALUES ($1, NULL, false, false), ($2, NULL, false, false), ($3, 'remote.example', false, false), ($4, NULL, false, false), ($5, NULL, true, false), ($6, NULL, false, true)`, [u1, u2, u3, sys, bot, del]);
	await query(`INSERT INTO system_account(id, "userId", type) VALUES ('sa1', $1, 'actor')`, [sys]);
	await query("INSERT INTO meta(id) VALUES ('x')");

	// マイグレーションの前の注ぎ（時刻の列が無い）
	await query(`INSERT INTO hatask_flower_request("userId", id, target) VALUES ($1, 'r-self', 'self'), ($1, 'r-fest', 'festival')`, [u1]);
	await migration.up({ query });
	const backfilled = await query('SELECT "createdAt" FROM hatask_flower_request');
	assert.equal(backfilled.length, 2);
	for (const r of backfilled) assert(r.createdAt instanceof Date && Math.abs(r.createdAt.getTime() - scriptStartedAt) < 60_000, 'existing pours get the migration time');
	console.log('PASS migration fills existing pours with the time it ran');
	await query('UPDATE hatask_flower_request SET "createdAt" = $1', [noon('2026-06-10')]);
	await query(`INSERT INTO hatask_flower_request("userId", id, target, "createdAt") VALUES ($1, 'r-dec', 'festival', $3), ($2, 'r-old', 'self', $4)`, [u1, u2, noon('2026-12-15'), noon('2025-12-01')]);

	// 2026-05-10 の行は、前の年のリノートを消しただけの時間（増減の差だけが負になる）
	await query(`INSERT INTO "__chart__notes"(date, "___local_inc", "___local_diffs_renote", "___local_diffs_reply") VALUES ($1, 100, 0, 0), ($2, 5, 1, 2), ($3, 10, 2, 0), ($4, 50, 0, 0), ($5, 0, -2, -1)`,
		[sec('2025-12-31T14:00:00Z'), sec('2025-12-31T15:00:00Z'), sec('2026-08-24T13:00:00Z'), sec('2026-12-20T03:00:00Z'), sec('2026-05-10T03:00:00Z')]);
	await query(`INSERT INTO "__chart__active_users"(date, "___read") VALUES ($1, 7), ($2, 9), ($3, 9), ($4, 99)`,
		[sec('2026-08-24T13:00:00Z'), sec('2026-08-24T14:00:00Z'), sec('2026-09-01T00:00:00Z'), sec('2025-12-31T14:00:00Z')]);

	const may = Date.parse('2026-05-01T03:00:00Z');
	const reaction = (user, value, time = may) => query('INSERT INTO note_reaction(id, "userId", "noteId", reaction) VALUES ($1, $2, $3, $4)', [genAidx(time), user, genAidx(time), value]);
	for (const r of ['👍', ':hata:', ':gone:']) await reaction(u1, r);
	for (const r of ['👍', ':hata@.:', '🎉']) await reaction(u2, r);
	for (let i = 0; i < 5; i++) await reaction(u3, '😂');
	await reaction(u2, '🎉', Date.parse('2025-06-01T03:00:00Z'));
	await query(`INSERT INTO emoji(id, name, host) VALUES ('e1', 'hata', NULL), ('e2', 'hata', 'remote.example')`);

	await query(`INSERT INTO utage_session(id, "userId", status, "resolvedAt", "interruptedByUserId") VALUES
		('s1', $1, 'succeeded', $3, NULL), ('s2', $1, 'succeeded', $3, NULL), ('s3', $1, 'failed', $4, $2),
		('s4', $2, 'succeeded', $5, NULL), ('s5', $2, 'failed', $6, NULL), ('s6', $1, 'running', NULL, NULL)`,
	[u1, u2, noon('2026-06-20'), noon('2026-06-21'), noon('2026-07-01'), new Date('2025-12-31T14:00:00Z')]);

	await query(`INSERT INTO hatask_flower(id, "userId", "harvestedAt") VALUES ('f1', $1, $3), ('f2', $1, $3), ('f3', $1, $3), ('f4', $1, $4), ('f5', $2, $5)`,
		[u1, u2, noon('2026-04-01'), noon('2025-12-01'), noon('2026-05-01')]);
	const [a, b, c] = HATASK_FLOWER_CATALOG;
	const harvest = (id, species, time) => query(`INSERT INTO hatask_flower_harvest(id, "userId", "speciesId", season, entry) VALUES ($1, $2, $3, 'spring', $4)`, [id, u1, species, JSON.stringify({ harvestedAt: time.toISOString() })]);
	await harvest('h1', a.id, noon('2026-04-01'));
	await harvest('h2', a.id, noon('2026-04-02'));
	await harvest('h3', b.id, noon('2026-04-03'));
	await harvest('h4', 'legacy', noon('2026-04-04'));
	await harvest('h5', c.id, noon('2025-04-01'));
	await query(`INSERT INTO hatask_flower_festival(id, "bloomedAt") VALUES ('fe1', $1), ('fe2', NULL)`, [noon('2026-11-03')]);

	// 2026-05-10 の行は、前の年のリノート付きの返信を消しただけの時間
	await query(`INSERT INTO "__chart__per_user_notes"(date, "group", "___inc", "___diffs_renote", "___diffs_reply") VALUES ($1, $3, 20, 0, 10), ($2, $3, 15, 3, 2), ($2, $4, 9, 0, 0), ($5, $3, 0, -1, -1)`,
		[sec('2026-01-03T14:00:00Z'), sec('2026-03-04T14:00:00Z'), u1, u2, sec('2026-05-10T03:00:00Z')]);
	await query(`INSERT INTO "__chart__per_user_reaction"(date, "group", "___local_count", "___remote_count") VALUES ($1, $3, 3, 2), ($2, $3, 100, 0)`,
		[sec('2026-02-01T03:00:00Z'), sec('2025-12-31T14:00:00Z'), u1]);

	const scope = ['client', 'hatask'];
	const registry = (id, updatedAt, key, value, domain = null) => query('INSERT INTO registry_item(id, "updatedAt", "userId", key, scope, domain, value) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id, updatedAt, u1, key, scope, domain, JSON.stringify(value)]);
	await registry('ri1', noon('2026-01-01'), 'todos', []);
	await registry('ri2', noon('2026-06-01'), 'todos', [
		{ id: 't1', done: true, doneAt: '2026-03-01T00:00:00.000Z', createdAt: 1772294400000 },
		{ id: 't2', done: true, doneAt: '2025-12-31T14:00:00.000Z' },
	]);
	await registry('ri3', noon('2026-06-01'), 'events', [{ id: 'e1', createdAt: '2026-07-07T03:00:00.000Z' }]);
	await registry('ri4', noon('2026-06-01'), 'moods', [{ id: 'm1', date: '2026-02-03', note: 'ないしょ' }]);
	await registry('ri5', noon('2026-06-01'), 'meals', []);
	await registry('ri6', noon('2026-06-01'), 'todos', Array.from({ length: 100 }, (_, i) => ({ id: `o${i}`, done: true, doneAt: '2026-05-01T00:00:00.000Z' })), 'other');

	await query(`INSERT INTO hatask_drop_ledger("userId", source, "sourceId", day) VALUES ($1, 'todo', 's1', '2026-04-10'), ($1, 'hatady', 's2', '2026-04-11'), ($1, 'login', 's3', '2026-04-12')`, [u1]);
	await query(`INSERT INTO hatady_log(id, "userId", "studiedAt", "durationMinutes", kind) VALUES ('l1', $1, $2, 90, 'study'), ('l2', $1, $3, 30, 'cooking'), ('l3', $1, $4, 60, 'study')`,
		[u1, new Date('2026-04-11T01:00:00Z'), noon('2026-04-12'), noon('2025-06-01')]);
	await query(`INSERT INTO hatady_book(id, "userId", status, "finishedAt") VALUES ('b1', $1, 'finished', $2), ('b2', $1, 'reading', NULL)`, [u1, noon('2026-06-01')]);
	await query(`INSERT INTO hatask_recipe(id, "userId", "createdAt") VALUES ('rc1', $1, $2)`, [u1, noon('2026-05-05')]);
	await query(`INSERT INTO hatask_cooking_record(id, "userId", "cookedAt") VALUES ('ck1', $1, $2)`, [u1, noon('2026-05-06')]);
	await query(`INSERT INTO feedback_issue(id, "createdById", "createdAt", status, closed) VALUES ('i1', $1, $2, 'resolved', false), ('i2', $1, $3, 'open', true), ('i3', $1, $4, 'open', false)`,
		[u1, noon('2026-02-02'), noon('2026-02-03'), noon('2026-02-04')]);
	await query(`INSERT INTO feedback_comment(id, "userId", "createdAt") VALUES ('c1', $1, $2)`, [u1, noon('2026-02-02')]);
	await query(`INSERT INTO feedback_agree(id, "userId", "createdAt") VALUES ('ag1', $1, $2)`, [u1, noon('2026-02-05')]);
	// er4 は保留から出し直したので取り消しになった元の申請、er5 はその出し直し（承認）
	await query(`INSERT INTO feedback_emoji_request(id, "requestedById", "createdAt", status, "resubmitOfId") VALUES ('er1', $1, $2, 'rejected', NULL), ('er2', $1, $3, 'approved', 'er1'), ('er3', $1, $4, 'cancelled', NULL), ('er4', $1, $2, 'cancelled', NULL), ('er5', $1, $3, 'approved', 'er4')`,
		[u1, noon('2026-03-10'), noon('2026-03-11'), noon('2026-03-12')]);
	await query(`INSERT INTO hatask_rsvp(id, "userId", "respondedAt") VALUES ('rs1', $1, $2)`, [u1, noon('2026-07-08')]);
	await query(`INSERT INTO user_profile("userId", "loggedInDates") VALUES ($1, $2)`, [u1, ['2026/1/1', '2026/1/2', '2026/12/20']]);

	const global = await stats.collectGlobal(2026, range, now);
	assert.equal(global.version, 1);
	assert.equal(global.computedAt, now.toISOString());
	assert.equal(global.until, now.toISOString());
	assert.equal(global.notes.total, 12);
	assert.equal(global.notes.months[0], 4);
	assert.equal(global.notes.months[7], 8);
	assert.equal(global.notes.hours[0], 4);
	assert.equal(global.notes.hours[22], 8);
	assert.equal(global.notes.months[4], 0);
	console.log('PASS notes are cut at 1/1 0:00 Asia/Tokyo and before the hour of creation');
	const peakHours = Array(24).fill(0);
	peakHours[22] = 7;
	peakHours[23] = 9;
	assert.deepEqual(global.activePeak, { count: 9, at: '2026-08-24T14:00:00.000Z', hours: peakHours });
	assert.deepEqual(global.reactions, [{ reaction: ':hata:', count: 2 }, { reaction: '👍', count: 2 }, { reaction: '🎉', count: 1 }]);
	assert.deepEqual(global.utage, { succeeded: 3, failed: 1 });
	assert.deepEqual(global.flowers, { harvested: 4, drops: 3, festivalsBloomed: 1 });
	assert.equal(global.newcomers, 1);
	console.log('PASS global peak, reactions, utage, flowers and newcomers');
	const lastYear = await stats.collectGlobal(2025, hataskRecapRange(2025, now), now);
	assert.equal(lastYear.flowers.drops, 1);
	console.log('PASS pours are counted in their own year');

	const p1 = await stats.collectPersonal(u1, 2026, range);
	assert.equal(p1.registeredAt, '2025-06-01T00:00:00.000Z');
	assert.equal(p1.registeredThisYear, false);
	assert.equal(p1.notes.total, 32);
	assert.equal(p1.notes.renotes, 3);
	assert.equal(p1.notes.replies, 12);
	assert.equal(p1.notes.weekend, 20);
	assert.equal(p1.notes.months[0], 20);
	assert.equal(p1.notes.months[2], 12);
	assert.equal(p1.notes.hours[23], 32);
	assert.equal(p1.notes.months[4], 0);
	console.log('PASS hours that only delete older notes do not add notes or take away renotes and replies');
	assert.deepEqual(p1.reactions, { given: 3, top: { reaction: ':hata:', count: 1 }, received: 5 });
	assert.deepEqual(p1.utage, { succeeded: 2, failed: 1, blocked: 0 });
	assert.equal(p1.todosDone, 1);
	assert.deepEqual(p1.flowers, { harvested: 3, species: 2, drops: 3, dropsFestival: 2 });
	assert.deepEqual(p1.login, { days: 3, longestStreak: 2, countedDays: 354 });
	assert.deepEqual(p1.hatady, { minutes: 90, booksFinished: 1 });
	assert.deepEqual(p1.together, { issues: 3, issuesSolved: 2, emojiRequests: 2, emojiApproved: 2 });
	assert.deepEqual(p1.features, [
		{ key: 'hatafeed', days: 7 }, { key: 'garden', days: 3 }, { key: 'todo', days: 2 }, { key: 'cal', days: 2 },
		{ key: 'hatady', days: 2 }, { key: 'recipe', days: 2 }, { key: 'mood', days: 1 },
	]);
	assert.deepEqual(p1.title, { id: 'explorer', value: 7 });
	console.log('PASS personal numbers, feature days and title');
	const p2 = await stats.collectPersonal(u2, 2026, range);
	assert.equal(p2.utage.blocked, 1);
	assert.equal(p2.registeredThisYear, true);
	console.log('PASS blocked utage and newcomer flag');
	const next = await stats.collectPersonal(u1, 2027, hataskRecapRange(2027, new Date('2027-03-01T00:00:00Z')));
	assert.equal(next.notes.total, 0);
	assert.equal(next.flowers.drops, 0);
	assert.equal(next.login.days, 0);
	assert.deepEqual(next.features, []);
	console.log('PASS the next year starts from zero');

	const cache = new Map();
	const redis = { get: async key => cache.get(key) ?? null, set: async (key, value) => { cache.set(key, value); return 'OK'; } };
	const meta = { hataskRecap: { startsAt: '2026-12-15T00:00:00.000Z', endsAt: '2027-01-16T00:00:00.000Z', year: 2026 } };
	const recap = new HataskRecapService(meta, redis, db, {}, { getUserPolicies: async () => ({ hataRecapLimit: 2 }) }, { gen: t => genAidx(t) }, stats);
	const first = await recap.create(u1, now);
	assert.equal(first.used, 1);
	assert.equal(first.createdAt, now.toISOString());
	const later = new Date(now.getTime() + 60_000);
	const racing = await Promise.allSettled([recap.create(u1, later), recap.create(u1, later)]);
	assert.equal(racing.filter(r => r.status === 'fulfilled').length, 1);
	assert.equal(racing.find(r => r.status === 'fulfilled').value.used, 2);
	const refused = racing.find(r => r.status === 'rejected').reason;
	assert(refused instanceof HataskRecapError && refused.reason === 'limitReached', String(refused));
	const [saved] = await query('SELECT "makeCount", "createdAt", data FROM hatask_recap WHERE "userId" = $1 AND year = 2026', [u1]);
	assert.equal(saved.makeCount, 2);
	assert.equal(saved.createdAt.toISOString(), later.toISOString());
	const shown = await recap.show(u1, later);
	assert.deepEqual(shown.personal, saved.data);
	assert.equal(shown.used, 2);
	assert.equal(shown.personal.title.id, 'explorer');
	console.log('PASS the make count never passes the limit when two requests race on the real database');
}

try {
	if (schemaDb) await sceneB();
	else await sceneA();
} finally {
	if (!schemaDb) await query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
	await pool.end();
	rmSync(work, { recursive: true, force: true });
}
