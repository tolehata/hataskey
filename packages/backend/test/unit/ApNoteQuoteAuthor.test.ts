/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { Resolver } from '@/core/activitypub/ApResolverService.js';
import { ApMentionService } from '@/core/activitypub/models/ApMentionService.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { StatusError } from '@/misc/status-error.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 本物の Resolver・ApNoteService・updateFeatured を、通信と保存だけ差し替えて動かす。 */

const home = 'https://remote.test';
const alice = `${home}/users/alice`;
const other = 'https://other.test';
const bob = `${other}/users/bob`;

/** alice は登録済み、bob はまだ知らない人。bob は、取得できたときに登録される */
function fixture(reply: (url: string) => object | Error) {
	const config = { host: 'local.test', url: 'https://local.test' };
	const meta = { federation: 'all', federationHosts: [], blockedHosts: [], mediaSilencedHosts: [], signToActivityPubGet: false };
	const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	const utilityService = new UtilityService(config as never, meta as never);
	const fetched: string[] = [];
	const saved = new Map<string, any>();
	const persons = new Map<string, any>([[alice, { id: 'alice', uri: alice, host: 'remote.test', username: 'alice' }]]);
	const locks = new Map<string, Promise<void>>();
	const http = {
		getActivityJson: async (url: string) => {
			fetched.push(url);
			await new Promise(resolve => setTimeout(resolve, 5));
			const body = reply(url);
			if (body instanceof Error) throw body;
			return { '@context': 'https://www.w3.org/ns/activitystreams', id: url, ...body };
		},
	};
	const createResolver = () => new Resolver(config as never, meta as never, {} as never, {} as never, {} as never, {} as never, {} as never,
		utilityService, {} as never, {} as never, http as never, {} as never, {} as never, { getLogger: () => logger } as never);
	const pins: string[] = [];
	const personService: any = Object.assign(Object.create(ApPersonService.prototype), {
		utilityService, logger,
		usersRepository: { findOneByOrFail: async () => ({ id: 'alice', host: 'remote.test', uri: alice, featured: `${alice}/featured` }) },
		userEntityService: { isRemoteUser: () => true },
		apResolverService: { createResolver },
		idService: { gen: () => 'id' },
		db: { transaction: async (run: any) => await run({ delete: async () => {}, insert: async (_: unknown, row: any) => { pins.push(row.noteId); } }) },
	});
	Object.defineProperty(personService, 'fetchPerson', { value: async (uri: string) => persons.get(uri) ?? null });
	Object.defineProperty(personService, 'createPerson', {
		value: async (uri: string, resolver: Resolver) => {
			await resolver.resolve(uri);
			const person = { id: uri, uri, host: 'other.test', username: 'bob' };
			persons.set(uri, person);
			return person;
		},
	});
	const noteService: any = Object.assign(Object.create(ApNoteService.prototype), {
		config, meta, logger, utilityService,
		idService: { isSafeT: () => true },
		appLockService: {
			getApLock: async (uri: string) => {
				while (locks.has(uri)) await locks.get(uri);
				const { promise, resolve } = Promise.withResolvers<void>();
				locks.set(uri, promise);
				return () => { locks.delete(uri); resolve(); };
			},
		},
		apResolverService: { createResolver },
		apDbResolverService: { getNoteFromApId: async (value: any) => saved.get(typeof value === 'string' ? value : value.id) ?? null },
		apMfmService: { htmlToMfm: (html: string) => html },
		apMentionService: new ApMentionService(personService),
		apQuestionService: { extractPollFromQuestion: async () => undefined },
		apPersonService: personService,
		apAudienceService: { parseAudience: async () => ({ visibility: 'public', visibleUsers: [] }) },
		noteEntityService: { isVisibleForMe: async () => true },
		noteCreateService: {
			checkProhibitedWordsContain: () => false,
			create: async (author: any, data: any) => {
				const note = { ...data, id: data.uri, userId: author.id, userHost: author.host, localOnly: false };
				saved.set(data.uri, note);
				return note;
			},
		},
	});
	personService.apNoteService = noteService;
	/** bob にメンションし、bob の投稿を引用した alice の投稿を受け取る */
	const receive = () => noteService.createNote({
		id: `${home}/notes/n`, type: 'Note', attributedTo: alice, content: 'n', quoteUrl: `${other}/notes/1`,
		tag: [{ type: 'Mention', href: bob, name: '@bob' }],
	}, persons.get(alice), createResolver());
	return { personService, saved, pins, fetched, receive };
}

const quoted = { type: 'Note', attributedTo: bob, content: 'quoted' };

describe('まだ知らない人の投稿の引用', () => {
	test('ピン留めの 2 件が、同じ人の別々の投稿を引用していても、両方の引用が残る', async () => {
		const pin = (i: number) => ({ type: 'Note', id: `${home}/notes/${i}`, attributedTo: alice, content: 'pin', quoteUrl: `${other}/notes/${i}` });
		const f = fixture(url => url.endsWith('/featured') ? { type: 'OrderedCollection', orderedItems: [pin(1), pin(2)] } : url.includes('/notes/') ? quoted : { type: 'Person' });
		await f.personService.updateFeatured('alice');
		expect(f.pins).toEqual([1, 2].map(i => `${home}/notes/${i}`));
		expect(f.pins.map(uri => f.saved.get(uri).renote?.uri)).toEqual([1, 2].map(i => `${other}/notes/${i}`));
		// bob を取りに行くのは 1 回だけ
		expect(f.fetched).toEqual([`${alice}/featured`, `${other}/notes/1`, bob, `${other}/notes/2`]);
	});

	test.each([
		['503', new StatusError('unavailable', 503)],
		['429', new StatusError('too many requests', 429)],
		['通信の失敗', new Error('socket hang up')],
	])('メンションした人の取得が一時的に失敗したら（%s）、引用なしで保存せずにやり直しへ回す', async (_, error) => {
		let failed = false;
		const f = fixture(url => {
			if (url.includes('/notes/')) return quoted;
			if (failed) return { type: 'Person' };
			failed = true;
			return error;
		});
		await expect(f.receive()).rejects.toThrow('quote resolve failed');
		expect(f.saved.size).toBe(0);
		// 失敗した URL を、同じ処理の中で取り直さない
		expect(f.fetched).toEqual([bob, `${other}/notes/1`]);

		// やり直しでは引用が付く
		expect((await f.receive()).renote.uri).toBe(`${other}/notes/1`);
	});

	test('メンションした人がもういないときは、やり直さずに引用なしで保存する', async () => {
		const f = fixture(url => url.includes('/notes/') ? quoted : new StatusError('gone', 410));
		expect((await f.receive()).renote).toBeUndefined();
		expect(f.fetched).toEqual([bob, `${other}/notes/1`]);
	});
});
