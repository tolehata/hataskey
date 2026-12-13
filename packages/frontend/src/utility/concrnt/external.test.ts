/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { NotFoundError } from '@concrnt/client';
import { describe, expect, test, vi } from 'vitest';
import { resolveConcrntExternal } from './external.js';
import type { ConcrntService } from './service.js';

function serviceOf(handler: (endpoint: string, args: Record<string, string>) => unknown) {
	const callConcrntApi = vi.fn(async (_host: string, endpoint: string, args: Record<string, string>) => {
		const result = handler(endpoint, args);
		if (result instanceof Error) throw result;
		return result;
	});
	return { service: { api: { callConcrntApi }, domain: 'home.example' } as unknown as ConcrntService, callConcrntApi };
}

const apRef = (n = 1) => ({ origin: 'ap' as const, noteUrl: `https://m.example/notes/${n}` });

describe('AP の中身', () => {
	test('MFM の元・CW・センシティブ・画像の flag を取る', async () => {
		const { service, callConcrntApi } = serviceOf(() => ({
			_misskey_content: '$[x2 a]', content: '<p>a</p>', summary: '注意', sensitive: true,
			published: '2026-12-13T00:00:00Z',
			attachment: [{ type: 'Document', url: 'https://m.example/a.png', mediaType: 'image/png', name: '説明' }],
		}));
		const post = await resolveConcrntExternal(service, apRef(1));
		expect(callConcrntApi).toHaveBeenCalledWith('home.example', 'net.concrnt.activitypub.resolve', { uri: 'https://m.example/notes/1' });
		expect(post).toMatchObject({ origin: 'ap', mfm: '$[x2 a]', text: 'a', summary: '注意', sensitive: true, createdAt: '2026-12-13T00:00:00Z' });
		expect(post?.media).toEqual([expect.objectContaining({ url: 'https://m.example/a.png', type: 'image/png', alt: '説明', flag: 'warn' })]);
	});

	test('_misskey_content が無いときは HTML を字にして mfm は無し', async () => {
		const { service } = serviceOf(() => ({ content: '<p>a<br>b &amp; <script>x</script><b>c</b></p><p>d</p>' }));
		const post = await resolveConcrntExternal(service, apRef(2));
		expect(post?.mfm).toBeUndefined();
		expect(post?.text).not.toContain('<');
		expect(post?.text).toContain('a');
		expect(post?.text).toContain('b & ');
		expect(post?.sensitive).toBe(false);
	});

	test('安全でない URL の画像は落とす', async () => {
		const { service } = serviceOf(() => ({ content: 'x', attachment: [{ type: 'Image', url: 'http://m.example/a.png' }, { type: 'Image', url: 'https://m.example/b.png' }] }));
		const post = await resolveConcrntExternal(service, apRef(3));
		expect(post?.media.map(m => m.url)).toEqual(['https://m.example/b.png']);
	});

	test('書き手は actorUrl から取り、取れなくても投稿は返す', async () => {
		const { service } = serviceOf((_e, args) => args.uri === 'https://m.example/u/a'
			? { name: 'あ', preferredUsername: 'a', id: 'https://m.example/u/a', icon: { url: 'https://m.example/i.png' } }
			: { content: 'x' });
		const post = await resolveConcrntExternal(service, { ...apRef(4), actorUrl: 'https://m.example/u/a' });
		expect(post).toMatchObject({ authorName: 'あ', authorHandle: '@a@m.example', authorAvatarUrl: 'https://m.example/i.png' });
		const bad = serviceOf((_e, args) => args.uri === 'https://m.example/u/a' ? new Error('x') : { content: 'x' });
		expect((await resolveConcrntExternal(bad.service, { ...apRef(5), actorUrl: 'https://m.example/u/a' }))?.text).toBe('x');
	});
});

describe('Bluesky の中身', () => {
	test('ラベルのある画像に flag を付ける', async () => {
		const { service, callConcrntApi } = serviceOf(() => ({
			uri: 'at://did:plc:x/app.bsky.feed.post/abc', cid: 'c',
			author: { did: 'did:plc:x', handle: 'a.bsky.social', displayName: 'あ', avatar: 'https://cdn.bsky.app/a.jpg' },
			record: { text: 'こんにちは', createdAt: '2026-12-13T01:00:00Z' },
			embed: { images: [{ thumb: 'https://cdn.bsky.app/t@jpeg', fullsize: 'https://cdn.bsky.app/f@jpeg', alt: 'ア' }] },
			labels: [{ val: 'porn' }],
		}));
		const post = await resolveConcrntExternal(service, { origin: 'bluesky', did: 'did:plc:x', atUri: 'at://did:plc:x/app.bsky.feed.post/abc' });
		expect(callConcrntApi).toHaveBeenCalledWith('home.example', 'world.concrnt.atproto.resolve', { uri: 'at://did:plc:x/app.bsky.feed.post/abc' });
		expect(post).toMatchObject({ origin: 'bluesky', text: 'こんにちは', authorName: 'あ', authorHandle: '@a.bsky.social', sensitive: true, url: 'https://bsky.app/profile/a.bsky.social/post/abc' });
		expect(post?.media).toEqual([expect.objectContaining({ url: 'https://cdn.bsky.app/f@jpeg', type: 'image/jpeg', thumbnailUrl: 'https://cdn.bsky.app/t@jpeg', alt: 'ア', flag: 'porn' })]);
	});
});

describe('取れないとき・覚え', () => {
	test('404 は null で、続けて呼んでも取り直さない（本物の NotFoundError と network の 404）', async () => {
		const real = serviceOf(() => new NotFoundError('404', 'u'));
		expect(await resolveConcrntExternal(real.service, apRef(10))).toBeNull();
		expect(await resolveConcrntExternal(real.service, apRef(10))).toBeNull();
		expect(real.callConcrntApi).toHaveBeenCalledTimes(1);
		const net = serviceOf(() => Object.assign(new Error('404'), { code: 'network', status: 404 }));
		await resolveConcrntExternal(net.service, apRef(13));
		await resolveConcrntExternal(net.service, apRef(13));
		expect(net.callConcrntApi).toHaveBeenCalledTimes(1);
	});

	test('同じ noteUrl は同時にも続けても api を 1 回だけ呼ぶ', async () => {
		const { service, callConcrntApi } = serviceOf(() => ({ content: 'x' }));
		const [a, b] = await Promise.all([resolveConcrntExternal(service, apRef(11)), resolveConcrntExternal(service, apRef(11))]);
		await resolveConcrntExternal(service, apRef(11));
		expect(a).toEqual(b);
		expect(callConcrntApi).toHaveBeenCalledTimes(1);
	});

	test('つながらない失敗は覚えず、次に取り直せる', async () => {
		let down = true;
		const { service, callConcrntApi } = serviceOf(() => down ? new Error('offline') : { content: 'x' });
		expect(await resolveConcrntExternal(service, apRef(12))).toBeNull();
		down = false;
		expect((await resolveConcrntExternal(service, apRef(12)))?.text).toBe('x');
		expect(callConcrntApi).toHaveBeenCalledTimes(2);
	});
});
