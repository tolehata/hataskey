/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import type * as Redis from 'ioredis';
import { GlobalModule } from '@/GlobalModule.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import { SCORE_QUOTE_RENOTE, SCORE_REACTION, SCORE_RENOTE, TrendingService } from '@/core/TrendingService.js';
import type { MiNote, MiUser, NoteReactionsRepository, NotesRepository, UsersRepository } from '@/models/_.js';

const HOUR = 1000 * 60 * 60;
const NOW = Date.UTC(2026, 5, 15, 9, 30);
const KEYS = Array.from({ length: 9 }, (_, i) => `trending:notes:${new Date(NOW - i * 24 * HOUR).toISOString().slice(0, 10)}`);

describe('TrendingService.rebuildFromHistory', () => {
	let app: TestingModule;
	let service: TrendingService;
	let idService: IdService;
	let redis: Redis.Redis;
	let users: UsersRepository;
	let notes: NotesRepository;
	let reactions: NoteReactionsRepository;
	let author: MiUser['id'];
	let reader: MiUser['id'];
	let bot: MiUser['id'];
	let suspended: MiUser['id'];

	const at = (time: number) => { vi.setSystemTime(time); };

	async function createUser(username: string, data: Partial<MiUser> = {}) {
		const id = idService.gen();
		await users.insert({ id, username, usernameLower: username.toLowerCase(), ...data });
		return id;
	}

	async function createNote(userId: string, data: Partial<MiNote> = {}) {
		const id = idService.gen();
		await notes.insert({ id, userId, userHost: null, text: 'note', visibility: 'public', ...data });
		return id;
	}

	/** リアクションを入れ、普段の加点もする（counted が false なら加点されないもの） */
	async function react(userId: string, noteId: string, counted = true) {
		await reactions.insert({ id: idService.gen(), userId, noteId, reaction: '👍' });
		if (counted) await service.addToRanking(noteId, SCORE_REACTION);
	}

	async function renote(userId: string, renoteId: string, score: number, data: Partial<MiNote> = {}) {
		await createNote(userId, { text: null, renoteId, ...data });
		if (score > 0) await service.addToRanking(renoteId, score);
	}

	const dump = async () => Object.fromEntries(await Promise.all(KEYS.map(async key => {
		const raw = await redis.zrange(key, 0, -1, 'WITHSCORES');
		return [key, Object.fromEntries(Array.from({ length: raw.length / 2 }, (_, i) => [raw[i * 2], Number(raw[i * 2 + 1])]))];
	})));

	beforeAll(async () => {
		app = await Test.createTestingModule({ imports: [GlobalModule], providers: [TrendingService, IdService] }).compile();
		await app.init();
		service = app.get(TrendingService);
		idService = app.get(IdService);
		redis = app.get(DI.redis);
		users = app.get(DI.usersRepository);
		notes = app.get(DI.notesRepository);
		reactions = app.get(DI.noteReactionsRepository);
	});

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: NOW - 30 * 24 * HOUR });
		await users.createQueryBuilder().delete().execute();
		await redis.del(...KEYS);
		author = await createUser('author');
		reader = await createUser('reader');
		bot = await createUser('bot', { isBot: true });
		suspended = await createUser('suspended', { isSuspended: true });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	afterAll(async () => {
		await users.createQueryBuilder().delete().execute();
		await redis.del(...KEYS);
		await app.close();
	});

	test('普段の加点と、日ごとの点数まで同じになる', async () => {
		const popular = await createNote(author);
		const quoted = await createNote(author);
		const reply = await createNote(author, { replyId: popular });
		const home = await createNote(author, { visibility: 'home' });
		const hidden = await createNote(suspended);

		// 範囲より前（7 日前の日付）
		at(Date.UTC(2026, 5, 8, 23, 59));
		await react(bot, popular, false);
		// 範囲の最初の日
		at(Date.UTC(2026, 5, 9, 0, 1));
		await react(reader, popular);
		await renote(reader, popular, SCORE_RENOTE);
		// 数えないもの
		await react(reader, reply, false);
		await react(reader, home, false);
		await react(reader, hidden, false);
		await renote(author, popular, 0);
		await renote(bot, popular, 0);
		// 日をまたぐ所
		at(Date.UTC(2026, 5, 12, 23, 59, 59));
		await react(author, popular);
		at(Date.UTC(2026, 5, 13, 0, 0, 1));
		await react(author, quoted);
		await renote(reader, quoted, SCORE_QUOTE_RENOTE, { text: 'quote' });
		await renote(reader, quoted, SCORE_QUOTE_RENOTE, { cw: 'cw' });
		await renote(reader, quoted, SCORE_QUOTE_RENOTE, { hasPoll: true });
		await renote(reader, quoted, SCORE_QUOTE_RENOTE, { fileIds: ['file'] });
		await renote(reader, quoted, SCORE_QUOTE_RENOTE, { replyId: popular });
		// 今日
		at(NOW - HOUR);
		await react(reader, quoted);

		at(NOW);
		const usual = await dump();
		const ranking = await service.getTopNoteIds();
		expect(ranking).toEqual([quoted, popular]);
		expect(usual[KEYS[2]][quoted]).toBe(SCORE_REACTION + SCORE_QUOTE_RENOTE * 5);

		// Redis が消えたとき
		await redis.del(...KEYS);
		await service.rebuildFromHistory();
		expect(await dump()).toEqual(usual);
		expect(await service.getTopNoteIds()).toEqual(ranking);

		// 稼働中に続けて実行しても、二重に数えない
		await service.rebuildFromHistory();
		expect(await dump()).toEqual(usual);

		// バケットの寿命は、普段の加点で作ったときの残りと同じ
		expect(await redis.ttl(KEYS[0])).toBeGreaterThan(60 * 60 * 24 * 8 - 60);
		expect(await redis.ttl(KEYS[6])).toBeLessThanOrEqual(60 * 60 * 24 * 2);
	});

	test('対象が 1 件も無いときは Redis に触らない', async () => {
		at(NOW);
		await service.addToRanking('kept', 1);
		await service.rebuildFromHistory();
		expect((await dump())[KEYS[0]]).toEqual({ kept: 1 });
	});
});
