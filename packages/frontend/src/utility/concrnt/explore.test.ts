/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { composeConcrntSearchQuery, isConcrntMainnet, parseConcrntSearchQuery, searchConcrnt } from './explore.js';
import type { ConcrntCommunityHit, ConcrntPostHit, ConcrntUserHit } from './explore.js';

const fixtures = vi.hoisted(() => ({ consent: true }));
vi.mock('./consent.js', () => ({ hasConcrntConsent: () => fixtures.consent }));
vi.mock('./service.js', () => ({
	safeConcrntHost: (value: unknown) => typeof value === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value) ? value : undefined,
}));

const base = { q: 'x', sort: 'relevance' as const, limit: 20, offset: 0 };

function respond(body: unknown, init: { status?: number } = {}) {
	return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status: init.status ?? 200 }));
}

describe('検索語の分け方と組み立て', () => {
	test('author・in 以外と空の値は本文に残し、同じ札は先のものだけ残す', () => {
		expect(parseConcrntSearchQuery('IN:cckv://a author:con1x 写真 in:cckv://a foo:bar')).toEqual({
			filters: [{ kind: 'in', value: 'cckv://a' }, { kind: 'author', value: 'con1x' }],
			text: '写真 foo:bar',
		});
		expect(parseConcrntSearchQuery('author: in:').text).toBe('author: in:');
	});

	test('組み立ては札、本文の順。投稿でなければ in を落とす', () => {
		const filters = [{ kind: 'in' as const, value: 'cckv://a' }, { kind: 'author' as const, value: 'con1x' }];
		expect(composeConcrntSearchQuery(filters, '写真', 'communities')).toBe('author:con1x 写真');
		expect(composeConcrntSearchQuery(filters, '写真', 'users')).toBe('author:con1x 写真');
		expect(composeConcrntSearchQuery(filters, '写真', 'posts')).toBe('in:cckv://a author:con1x 写真');
		expect(composeConcrntSearchQuery([], '', 'posts')).toBe('');
	});
});

describe('検索サービスへの問い合わせ', () => {
	beforeEach(() => { fixtures.consent = true; });
	afterEach(() => { vi.unstubAllGlobals(); });

	test('同意が無いときは fetch を呼ばず null', async () => {
		fixtures.consent = false;
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await expect(searchConcrnt('communities', base)).resolves.toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test('資格情報・リファラーを送らず、検索語・件数・位置・並びだけを付ける', async () => {
		const fetchMock = respond({ hits: [], estimatedTotalHits: 0 });
		vi.stubGlobal('fetch', fetchMock);
		await searchConcrnt('posts', { ...base, q: '写真 in:cckv://a', sort: 'createdAt:desc', ccid: 'con1me' });
		const [url, init] = fetchMock.mock.calls[0];
		const parsed = new URL(url);
		expect(parsed.origin + parsed.pathname).toBe('https://crawler.concrnt.net/api/v1/search/posts');
		expect(parsed.searchParams.get('q')).toBe('in:cckv://a 写真');
		expect(parsed.searchParams.get('sort')).toBe('createdAt:desc');
		expect(parsed.searchParams.get('limit')).toBe('20');
		expect(parsed.searchParams.get('offset')).toBe('0');
		expect(parsed.searchParams.has('viewer')).toBe(false);
		expect(url).not.toContain('con1me');
		expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
		expect(init?.signal).toBeInstanceOf(AbortSignal);
	});

	test('コミュニティ・ユーザーの検索では、呼び出し側が残した in: もここで落とす', async () => {
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await searchConcrnt('communities', { ...base, q: 'in:cckv://a author:con1x 写真' });
		expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('q')).toBe('author:con1x 写真');
	});

	test('件数の上限・長い字・CCID でない投稿者を抑える', async () => {
		vi.stubGlobal('fetch', respond({ estimatedTotalHits: 99999999, hits: [
			{ ccid: 'con1u', username: 'u'.repeat(300), description: 'd'.repeat(2000) },
		] }));
		const users = await searchConcrnt<ConcrntUserHit>('users', base);
		expect(users?.estimatedTotalHits).toBe(10000);
		expect(users?.hits[0].username).toHaveLength(100);
		expect(users?.hits[0].description).toHaveLength(500);
		vi.stubGlobal('fetch', respond({ hits: [{ cckv: 'cckv://con1a/p/1', author: 'bad author!', schema: 's', createdAt: 'x' }] }));
		expect((await searchConcrnt<ConcrntPostHit>('posts', base))?.hits).toEqual([]);
	});

	test('答えが大きすぎる（コンカレのサーバーの読みと同じ 8 MiB を超える）ときは読まずに null', async () => {
		const huge = JSON.stringify({ hits: [], pad: 'x'.repeat(8 * 1024 * 1024) });
		vi.stubGlobal('fetch', vi.fn(async () => new Response(huge)));
		await expect(searchConcrnt('posts', base)).resolves.toBeNull();
		// 上限の内なら読む。
		vi.stubGlobal('fetch', respond({ hits: [{ cckv: 'cckv://con1a/p/1', author: 'con1a', schema: 's', createdAt: 'x' }], estimatedTotalHits: 1 }));
		expect((await searchConcrnt('posts', base))?.hits).toHaveLength(1);
	});

	test('relevance は sort を送らない', async () => {
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await searchConcrnt('users', base);
		expect(new URL(fetchMock.mock.calls[0][0]).searchParams.has('sort')).toBe(false);
	});

	test('followee のときだけ viewer を付け、q と sort は送らない', async () => {
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await searchConcrnt('communities', { ...base, sort: 'followee', ccid: 'con1me' });
		const parsed = new URL(fetchMock.mock.calls[0][0]);
		expect(parsed.searchParams.get('viewer')).toBe('con1me');
		expect(parsed.searchParams.has('q')).toBe(false);
		expect(parsed.searchParams.has('sort')).toBe(false);
	});

	test('followee で CCID が無い・形が違うときは何も送らず null', async () => {
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await expect(searchConcrnt('communities', { ...base, sort: 'followee' })).resolves.toBeNull();
		await expect(searchConcrnt('communities', { ...base, sort: 'followee', ccid: 'con1&x=1' })).resolves.toBeNull();
		await expect(searchConcrnt('users', { ...base, sort: 'followee', ccid: 'con1me' })).resolves.toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test('limit は 1〜50、offset は 0 以上に丸める', async () => {
		const fetchMock = respond({ hits: [] });
		vi.stubGlobal('fetch', fetchMock);
		await searchConcrnt('users', { ...base, limit: 9999, offset: -5 });
		await searchConcrnt('users', { ...base, limit: 0, offset: 7.9 });
		await searchConcrnt('users', { ...base, limit: Number.NaN, offset: Number.NaN });
		const params = fetchMock.mock.calls.map(call => new URL(call[0]).searchParams);
		expect([params[0].get('limit'), params[0].get('offset')]).toEqual(['50', '0']);
		expect([params[1].get('limit'), params[1].get('offset')]).toEqual(['1', '7']);
		expect([params[2].get('limit'), params[2].get('offset')]).toEqual(['20', '0']);
	});

	test('通信が落ちた・2xx 以外は null', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
		await expect(searchConcrnt('communities', base)).resolves.toBeNull();
		vi.stubGlobal('fetch', respond({ hits: [] }, { status: 500 }));
		await expect(searchConcrnt('communities', base)).resolves.toBeNull();
		vi.stubGlobal('fetch', respond('nope'));
		await expect(searchConcrnt('communities', base)).resolves.toBeNull();
		vi.stubGlobal('fetch', respond({ hits: 'x' }));
		await expect(searchConcrnt('communities', base)).resolves.toBeNull();
	});

	test('コミュニティの画像は safeConcrntMediaUrl を通し、通らなければ外す。壊れた hit は落とす', async () => {
		vi.stubGlobal('fetch', respond({
			estimatedTotalHits: 3,
			hits: [
				{ cckv: 'cckv://con1a/concrnt.world/communities/x', name: '写真部', banner: 'javascript:alert(1)', icon: 'https://cdn.example/i.png', sourceServer: 'a.example', postCount30d: 12, activityHistory: { posts: [1, 'x', 3] }, topAuthors: ['con1b', 5] },
				{ cckv: 42, name: 'bad' },
				{ cckv: 'https://evil.example/', name: 'bad2' },
				null,
				{ cckv: 'cckv://con1a/c/y', name: 'ホスト不正', sourceServer: 'evil.example/path', owner: 'con1a' },
			],
		}));
		const result = await searchConcrnt<ConcrntCommunityHit>('communities', base);
		expect(result?.estimatedTotalHits).toBe(3);
		expect(result?.hits).toEqual([
			{ cckv: 'cckv://con1a/concrnt.world/communities/x', name: '写真部', icon: 'https://cdn.example/i.png', sourceServer: 'a.example', postCount30d: 12, activityHistory: { posts: [1, 3] }, topAuthors: ['con1b'] },
			{ cckv: 'cckv://con1a/c/y', name: 'ホスト不正', owner: 'con1a' },
		]);
	});

	test('ユーザーと投稿の hit も形を確かめる', async () => {
		vi.stubGlobal('fetch', respond({ hits: [
			{ ccid: 'con1u', username: 'ゆーざー', avatar: 'http://cdn.example/a.png', banner: 'https://cdn.example/b.png', description: 'こんにちは' },
			{ ccid: 'bad id', username: 'x' },
			{ username: 'no ccid' },
		] }));
		const users = await searchConcrnt<ConcrntUserHit>('users', base);
		expect(users?.hits).toEqual([{ ccid: 'con1u', username: 'ゆーざー', banner: 'https://cdn.example/b.png', description: 'こんにちは' }]);

		vi.stubGlobal('fetch', respond({ hits: [
			{ cckv: 'cckv://con1a/concrnt.world/profiles/main/posts/1', author: 'con1a', schema: 'https://schema.concrnt.world/m/markdown.json', createdAt: '2026-12-13T00:00:00Z' },
			{ cckv: 'cckv://con1a/p/2', author: 'con1a', createdAt: '2026-12-13T00:00:00Z' },
		] }));
		const posts = await searchConcrnt<ConcrntPostHit>('posts', base);
		expect(posts?.hits).toHaveLength(1);
		expect(posts?.estimatedTotalHits).toBe(1);
	});
});

describe('isConcrntMainnet', () => {
	test('接続先の layer が concrnt-mainnet のときだけ true', async () => {
		const make = (layer: string | Error) => ({
			domain: 'a.example',
			api: { getServer: vi.fn(async () => { if (layer instanceof Error) throw layer; return { layer }; }) },
		}) as never;
		await expect(isConcrntMainnet(make('concrnt-mainnet'))).resolves.toBe(true);
		await expect(isConcrntMainnet(make('concrnt-testnet'))).resolves.toBe(false);
		await expect(isConcrntMainnet(make(new Error('x')))).resolves.toBe(false);
	});
});
