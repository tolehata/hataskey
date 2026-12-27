/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { UtilityService } from '@/core/UtilityService.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- DB を使わず、取りに行く URL と保存するピン留めだけを見る。 */

const origin = 'https://remote.test';
const actorUri = `${origin}/users/alice`;
const featuredUri = `${actorUri}/featured`;

function fixture(items: unknown[], options: { featured?: string; owners?: Record<string, string> } = {}) {
	const resolved: string[] = [];
	const registered: string[] = [];
	const pins: string[] = [];
	let cleared = 0;
	const resolver = {
		resolveCollection: async (uri: string) => { resolved.push(uri); return { type: 'OrderedCollection', orderedItems: items }; },
		resolve: async (value: any) => {
			if (typeof value !== 'string') return value;
			resolved.push(value);
			return { type: 'Note', id: value };
		},
	};
	const manager = {
		delete: async () => { cleared++; },
		insert: async (_: unknown, row: { noteId: string }) => { pins.push(row.noteId); },
	};
	const service: ApPersonService = Object.assign(Object.create(ApPersonService.prototype), {
		utilityService: new UtilityService({ host: 'local.test', url: 'https://local.test' } as never, {} as never),
		logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		usersRepository: { findOneByOrFail: async () => ({ id: 'alice', host: 'remote.test', uri: actorUri, featured: options.featured ?? featuredUri }) },
		userEntityService: { isRemoteUser: () => true },
		apNoteService: {
			resolveNote: async (item: { id: string }) => {
				registered.push(item.id);
				return { id: item.id, userId: options.owners?.[item.id] ?? 'alice' };
			},
		},
		idService: { gen: () => 'id' },
		db: { transaction: async (run: (m: typeof manager) => Promise<void>) => await run(manager) },
	});
	return { run: () => service.updateFeatured('alice', resolver as never), service, resolved, registered, pins, cleared: () => cleared };
}

const noteUri = (name: string) => `${origin}/notes/${name}`;

describe('ピン留めに使えるのは本人のノートだけ', () => {
	test('本人のノートは、URL でも中身ごとでも、並びのとおりにピン留めになる', async () => {
		const f = fixture([noteUri('a'), { type: 'Note', id: noteUri('b') }, noteUri('c')]);
		await f.run();
		expect(f.resolved).toEqual([featuredUri, noteUri('a'), noteUri('c')]);
		expect(f.pins).toEqual([noteUri('a'), noteUri('b'), noteUri('c')]);
	});

	test('ほかのサーバーのノートと、読めない項目は、取りに行かずに飛ばす', async () => {
		const other = 'https://other.test/notes/x';
		const f = fixture(['https://local.test/notes/1', other, { type: 'Note', id: other }, { type: 'Note' }, null, 'nothing', noteUri('a')]);
		await f.run();
		expect(f.resolved).toEqual([featuredUri, noteUri('a')]);
		expect(f.registered).toEqual([noteUri('a')]);
		expect(f.pins).toEqual([noteUri('a')]);
	});

	test('同じサーバーのほかの人のノートは、ピン留めにしない', async () => {
		const f = fixture([noteUri('a'), noteUri('bob'), noteUri('c')], { owners: { [noteUri('bob')]: 'bob' } });
		await f.run();
		expect(f.pins).toEqual([noteUri('a'), noteUri('c')]);
	});

	test('保存済みの一覧の URL がほかのサーバーにあるときは、取りに行かず、ピン留めも書き換えない', async () => {
		const f = fixture([noteUri('a')], { featured: 'https://other.test/featured' });
		await f.run();
		expect([f.resolved, f.pins, f.cleared()]).toEqual([[], [], 0]);
	});

	test('ピン留めどうしの引用が残るように、古い順に登録して、並びは一覧のとおりにする', async () => {
		const note = (name: string, published: string) => ({ type: 'Note', id: noteUri(name), published });
		const f = fixture([note('new', '2026-12-03T00:00:00Z'), note('old', '2026-12-01T00:00:00Z'), note('middle', '2026-12-02T00:00:00Z')]);
		await f.run();
		expect(f.registered).toEqual(['old', 'middle', 'new'].map(noteUri));
		expect(f.pins).toEqual(['new', 'old', 'middle'].map(noteUri));
	});
});

describe('利用者を取り込むときの一覧の URL', () => {
	const validate = (featured: unknown) => (fixture([]).service as any).validateActor({
		'@context': 'https://www.w3.org/ns/activitystreams', id: actorUri, type: 'Person', preferredUsername: 'alice', inbox: `${actorUri}/inbox`, featured,
	}, actorUri).featured;

	test('本人と同じサーバーにあれば、そのまま使う', () => {
		expect(validate(featuredUri)).toBe(featuredUri);
		expect(validate({ type: 'OrderedCollection', id: featuredUri })).toEqual({ type: 'OrderedCollection', id: featuredUri });
		expect(validate(undefined)).toBeUndefined();
	});

	test.each([['https://other.test/featured'], ['nothing'], [{ type: 'OrderedCollection' }]])('違うとき（%j）は一覧だけを捨て、利用者は拒まない', featured => {
		expect(validate(featured)).toBeUndefined();
	});
});
