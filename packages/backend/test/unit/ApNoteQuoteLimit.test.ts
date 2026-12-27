/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { Resolver } from '@/core/activitypub/ApResolverService.js';
import { FetchAllowSoftFailMask } from '@/core/activitypub/misc/check-against-url.js';
import type { IPost } from '@/core/activitypub/type.js';
import { UtilityService } from '@/core/UtilityService.js';
import { StatusError } from '@/misc/status-error.js';
import type { MiNote } from '@/models/Note.js';
import type { MiRemoteUser } from '@/models/User.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- 本物の Resolver と ApNoteService を、通信と保存だけ差し替えて動かす。 */

const origin = 'https://remote.test';
const author = { id: 'author', username: 'author', host: 'remote.test', uri: `${origin}/users/author`, isSuspended: false } as MiRemoteUser;
const uriOf = (path: string) => `${origin}/notes/${path}`;
/** Resolver の上限は 256。履歴の数が上限を超えてから止まるので、取りに行くのは 257 件まで */
const FETCH_LIMIT = 257;

type Reply = Partial<IPost> | Error;

function fixture(reply: (path: string) => Reply) {
	const config = { host: 'local.test', url: 'https://local.test' };
	const meta = { federation: 'all', federationHosts: [], blockedHosts: [], mediaSilencedHosts: [], signToActivityPubGet: false };
	const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	const utilityService = new UtilityService(config as never, meta as never);
	const fetched: string[] = [];
	const saved = new Map<string, any>();
	const locks = new Map<string, Promise<void>>();
	const http = {
		getActivityJson: async (url: string) => {
			fetched.push(url);
			const body = reply(url.slice(uriOf('').length));
			if (body instanceof Error) throw body;
			return { '@context': 'https://www.w3.org/ns/activitystreams', type: 'Note', id: url, attributedTo: author.uri, content: 'body', ...body };
		},
	};
	const service: ApNoteService = Object.assign(Object.create(ApNoteService.prototype), {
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
		apResolverService: {
			createResolver: () => new Resolver(config as never, meta as never, {} as never, {} as never, {} as never, {} as never, {} as never,
				utilityService, {} as never, {} as never, http as never, {} as never, {} as never, { getLogger: () => logger } as never),
		},
		apDbResolverService: { getNoteFromApId: async (value: string | { id: string }) => saved.get(typeof value === 'string' ? value : value.id) ?? null },
		apMfmService: { htmlToMfm: (html: string) => html },
		apMentionService: { extractApMentionObjects: () => [], extractApMentions: async () => [] },
		apQuestionService: { extractPollFromQuestion: async () => undefined },
		apPersonService: { fetchPerson: async () => author, resolvePerson: async () => author },
		apAudienceService: { parseAudience: async () => ({ visibility: 'public', visibleUsers: [] }) },
		noteEntityService: { isVisibleForMe: async () => true },
		noteCreateService: {
			checkProhibitedWordsContain: () => false,
			create: async (_: unknown, data: any) => {
				const note = { ...data, id: data.uri, userHost: author.host, localOnly: false } as MiNote;
				saved.set(data.uri, note);
				return note;
			},
		},
	});
	const receive = (note: Partial<IPost>) => service.createNote({ id: uriOf('root'), type: 'Note', attributedTo: author.uri, content: 'root', ...note } as IPost, author);
	return { service, receive, fetched, saved };
}

const next = (path: string) => uriOf(String(Number(path) + 1));

describe('引用をたどって取りに行く数の上限', () => {
	test('一直線に続く引用は上限で止まり、取れた分は引用の付いた投稿として残る', async () => {
		// 直す前の実装でも試しが終わるように、600 件で閉じる
		const f = fixture(path => Number(path) < 599 ? { quoteUrl: next(path) } : {});
		const note = await f.receive({ quoteUrl: uriOf('0') }) as any;
		expect(f.fetched).toHaveLength(FETCH_LIMIT);
		expect(f.saved.size).toBe(FETCH_LIMIT + 1);
		expect(note.renote.uri).toBe(uriOf('0'));
		expect(f.saved.get(uriOf(String(FETCH_LIMIT - 1))).renote).toBeUndefined();
		expect(f.saved.get(uriOf(String(FETCH_LIMIT - 2))).renote.uri).toBe(uriOf(String(FETCH_LIMIT - 1)));
	}, 30000);

	test('2 つの引用の欄で枝分かれしても、合わせた数で止まる', async () => {
		// 直す前の実装でも試しが終わるように、深さ 10（全部で 2046 件）で閉じる
		const f = fixture(path => path.length < 10 ? { _misskey_quote: uriOf(`${path}0`), quoteUrl: uriOf(`${path}1`) } : {});
		const note = await f.receive({ _misskey_quote: uriOf('0'), quoteUrl: uriOf('1') }) as any;
		expect(f.fetched).toHaveLength(FETCH_LIMIT);
		expect(note.renote.uri).toBe(uriOf('0'));
	}, 30000);

	test('引用された投稿の返信先が上限を超えて続くときは、引用なしで保存する', async () => {
		const f = fixture(path => ({ inReplyTo: next(path) }));
		const note = await f.receive({ quoteUrl: uriOf('0') }) as any;
		expect(f.fetched).toHaveLength(FETCH_LIMIT);
		expect(note.renote).toBeUndefined();
		expect([...f.saved.keys()]).toEqual([uriOf('root')]);
	}, 30000);

	test('互いに引用し合う投稿でも、取りに行くのは 1 回ずつで終わる', async () => {
		const f = fixture(path => ({ quoteUrl: uriOf(path === '0' ? '1' : '0') }));
		// 本物の鍵は 30 秒で切れる。ここでは待たない
		(f.service as any).appLockService.getApLock = async () => () => {};
		const note = await f.receive({ quoteUrl: uriOf('0') }) as any;
		expect(f.fetched).toEqual([uriOf('0'), uriOf('1')]);
		expect([note.renote.uri, note.renote.renote.uri, note.renote.renote.renote]).toEqual([uriOf('0'), uriOf('1'), undefined]);
	});

	test('照合をゆるめて取得した内容は、引用の登録に使わない', async () => {
		const f = fixture(() => ({}));
		const resolver = (f.service as any).apResolverService.createResolver();
		await resolver.resolve(uriOf('0'), FetchAllowSoftFailMask.CrossOrigin);
		await f.service.createNote({ id: uriOf('root'), type: 'Note', attributedTo: author.uri, content: 'root', quoteUrl: uriOf('0') } as IPost, author, resolver);
		expect(f.saved.get(uriOf('root')).renote).toBeUndefined();
	});

	test('取得済みの内容にも、取りに行ったときと同じ検証をする', async () => {
		const f = fixture(() => ({ attributedTo: 'https://other.test/users/a' }));
		const resolver = (f.service as any).apResolverService.createResolver();
		await resolver.resolve(uriOf('0'));
		await f.service.createNote({ id: uriOf('root'), type: 'Note', attributedTo: author.uri, content: 'root', quoteUrl: uriOf('0') } as IPost, author, resolver).catch(() => {});
		expect(f.saved.has(uriOf('0'))).toBe(false);
	});

	test('投稿者のピン留めが、登録の途中の投稿を引用していても、引用が残る', async () => {
		const f = fixture(() => ({}));
		(f.service as any).appLockService.getApLock = async () => () => {};
		let known = false;
		let pinned: any;
		Object.assign((f.service as any).apPersonService, {
			fetchPerson: async () => known ? author : null,
			resolvePerson: async (_: string, resolver: Resolver) => {
				known = true;
				pinned = await f.service.resolveNote({ id: uriOf('pin'), type: 'Note', attributedTo: author.uri, content: 'pin', quoteUrl: uriOf('0') } as IPost, { resolver, sentFrom: new URL(author.uri!) });
				return author;
			},
		});
		await f.service.resolveNote(uriOf('0'));
		expect(f.fetched).toEqual([uriOf('0')]);
		expect(pinned.renote.uri).toBe(uriOf('0'));
	});

	test('同じ処理で取得済みの URL は取り直さず、取得済みの内容で引用を付ける', async () => {
		const f = fixture(() => ({}));
		const resolver = (f.service as any).apResolverService.createResolver();
		await resolver.resolve(uriOf('0'));
		await f.service.createNote({ id: uriOf('root'), type: 'Note', attributedTo: author.uri, content: 'root', quoteUrl: uriOf('0') } as IPost, author, resolver);
		expect(f.fetched).toEqual([uriOf('0')]);
		expect(f.saved.get(uriOf('root')).renote.uri).toBe(uriOf('0'));
	});
});

describe('ふつうの引用と返信', () => {
	test('引用の引用・返信と引用が同じ投稿でも、これまでどおり関係が残る', async () => {
		const f = fixture(path => path === '0' ? { quoteUrl: uriOf('1') } : {});
		const note = await f.receive({ inReplyTo: uriOf('0'), _misskey_quote: uriOf('0'), quoteUrl: uriOf('0') }) as any;
		expect(f.fetched).toEqual([uriOf('0'), uriOf('1')]);
		expect([note.reply.uri, note.renote.uri, note.renote.renote.uri]).toEqual([uriOf('0'), uriOf('0'), uriOf('1')]);
	});

	test('引用の片方がもう片方を引用していても、両方の関係が残る', async () => {
		const f = fixture(path => path === '0' ? { quoteUrl: uriOf('1') } : {});
		const note = await f.receive({ _misskey_quote: uriOf('0'), quoteUrl: uriOf('1') }) as any;
		expect([note.renote.uri, note.renote.renote.uri]).toEqual([uriOf('0'), uriOf('1')]);
		expect(f.fetched).toHaveLength(2);
	});

	test('引用先が一時的に取れないときは、これまでどおり保存せずにやり直しへ回す', async () => {
		const f = fixture(() => new StatusError('unavailable', 503));
		await expect(f.receive({ quoteUrl: uriOf('0') })).rejects.toThrow('quote resolve failed');
		expect(f.saved.size).toBe(0);
	});

	test('引用先が無くなっているときは、これまでどおり引用なしで保存する', async () => {
		const f = fixture(() => new StatusError('gone', 410));
		expect((await f.receive({ quoteUrl: uriOf('0') }) as any).renote).toBeUndefined();
	});
});
