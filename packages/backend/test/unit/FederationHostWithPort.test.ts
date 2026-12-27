/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { Resolver } from '@/core/activitypub/ApResolverService.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { UtilityService } from '@/core/UtilityService.js';

function fixture(meta: { federation?: string; federationHosts?: string[]; blockedHosts?: string[] }) {
	const config = { host: 'local.test', url: 'https://local.test' };
	const fullMeta = { federation: 'all', federationHosts: [], blockedHosts: [], signToActivityPubGet: false, ...meta };
	const utilityService = new UtilityService(config as never, fullMeta as never);
	const getActivityJson = vi.fn(async (url: string) => ({ '@context': 'https://www.w3.org/ns/activitystreams', type: 'Note', id: url }));
	const resolver = new Resolver(config as never, fullMeta as never, {} as never, {} as never, {} as never, {} as never, {} as never,
		utilityService, {} as never, {} as never, { getActivityJson } as never, {} as never, {} as never, { getLogger: () => ({}) } as never);
	const getApLock = vi.fn(async () => () => {});
	const noteService: ApNoteService = Object.assign(Object.create(ApNoteService.prototype), {
		utilityService, appLockService: { getApLock }, apDbResolverService: { getNoteFromApId: async () => ({ id: 'known' }) },
	});
	return { utilityService, resolver, noteService, getActivityJson, getApLock };
}

describe('ポート付きの URL の遮断', () => {
	test.each([
		['https://remote.test:8443/notes/1', 'remote.test'],
		['https://sub.remote.test:8443/notes/1', 'remote.test'],
		['https://REMOTE.test:8443/notes/1', 'remote.test:8443'],
		['https://日本.test:8443/notes/1', 'xn--wgv71a.test'],
		['https://remote.test/notes/1', 'remote.test'],
		// 末尾の点は、同じサーバーの別の書き方
		['https://remote.test./notes/1', 'remote.test'],
		['https://remote.test.:8443/notes/1', 'remote.test'],
		['https://sub.remote.test./notes/1', 'remote.test'],
	])('%s は、%s の遮断で取りに行かない', async (uri, blocked) => {
		const f = fixture({ blockedHosts: [blocked] });
		await expect(f.resolver.resolve(uri)).rejects.toThrow('Instance is blocked');
		await expect(f.noteService.resolveNote(uri, { resolver: f.resolver })).rejects.toMatchObject({ statusCode: 451 });
		expect(f.getActivityJson).not.toHaveBeenCalled();
		expect(f.getApLock).not.toHaveBeenCalled();
	});

	test.each([
		['https://notremote.test:8443/notes/1'],
		['https://remote.test.example:8443/notes/1'],
		// ポート付きの登録は、そのポートだけに当たる
		['https://port.test/notes/1'],
		['https://port.test:9443/notes/1'],
	])('遮断していない %s は、これまでどおり取りに行く', async uri => {
		const f = fixture({ blockedHosts: ['remote.test', 'port.test:8443'] });
		await expect(f.resolver.resolve(uri)).resolves.toMatchObject({ id: uri });
		await expect(f.noteService.resolveNote(uri, { resolver: f.resolver })).resolves.toEqual({ id: 'known' });
	});

	test('連合先を指定しているときは、指定したサーバーならポート付きでも通す', () => {
		const { utilityService } = fixture({ federation: 'specified', federationHosts: ['remote.test'] });
		expect(utilityService.isFederationAllowedUri('https://remote.test:8443/inbox')).toBe(true);
		expect(utilityService.isFederationAllowedUri('https://other.test:8443/inbox')).toBe(false);
	});

	test('DB に入っているポート付きのホストも、遮断したサーバーとみなす', () => {
		const { utilityService } = fixture({});
		expect(utilityService.isBlockedHost(['remote.test'], 'remote.test:8443')).toBe(true);
		expect(utilityService.isBlockedHost(['remote.test'], '[::1]:8443')).toBe(false);
	});

	test('サイレンスとメディアのサイレンスも、ポートと末尾の点を除いて比べる', () => {
		const { utilityService } = fixture({});
		for (const host of ['remote.test', 'REMOTE.test', 'remote.test:8443', 'remote.test.', 'remote.test.:8443']) {
			expect(utilityService.isSilencedHost(['remote.test'], host)).toBe(true);
			expect(utilityService.isMediaSilencedHost(['remote.test'], host)).toBe(true);
		}
		expect(utilityService.isSilencedHost(['remote.test'], 'sub.remote.test:8443')).toBe(true);
		expect(utilityService.isMediaSilencedHost(['remote.test'], 'sub.remote.test:8443')).toBe(false);
		expect(utilityService.isSilencedHost(['remote.test'], 'notremote.test')).toBe(false);
	});
});

test('ポート付きの別々のサーバーを、同じホストとみなさない', () => {
	const { utilityService } = fixture({});
	expect(utilityService.extractDbHost('https://a.test:8443/x')).toBe('a.test:8443');
	expect(utilityService.extractDbHost('https://日本.test:8443/x')).toBe('xn--wgv71a.test:8443');
	expect(utilityService.extractDbHost('https://A.test:443/x')).toBe('a.test');
});
