/* SPDX-License-Identifier: AGPL-3.0-only */
import * as http from 'node:http';
import * as https from 'node:https';
import { Socket } from 'node:net';
import { afterEach, describe, expect, test, vi } from 'vitest';
import fetch, { Response } from 'node-fetch';
import { ApPersonService } from '@/core/activitypub/models/ApPersonService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { UtilityService } from '@/core/UtilityService.js';

vi.mock('node-fetch', async importOriginal => ({ ...await importOriginal<typeof import('node-fetch')>(), default: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers(); });

/** 相手の人の登録と更新だけを、DB の代わりを付けて動かす */
function setupPerson(getJson: unknown, resolve: unknown) {
	const saved: Record<string, unknown>[] = [];
	const save = async (row: Record<string, unknown>) => { saved.push(row); return row; };
	const service: ApPersonService = Object.assign(Object.create(ApPersonService.prototype), {
		config: { url: 'https://local.example', host: 'local.example' }, meta: {},
		utilityService: new UtilityService({ host: 'local.example' } as never, {} as never),
		httpRequestService: { getJson }, logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, idService: { gen: () => 'alice' },
		cacheService: { uriPersonCache: new Map() }, apNoteService: { extractEmojis: async () => [] },
		db: { transaction: (run: (manager: unknown) => unknown) => run({ save }) },
		usersRepository: {
			findOneBy: async () => ({ id: 'alice', host: 'remote.example', movedToUri: null }), findOneByOrFail: async () => ({ id: 'alice' }),
			update: async (_: unknown, row: Record<string, unknown>) => { saved.push(row); return { affected: 1 }; },
		},
		userProfilesRepository: { update: vi.fn() }, followingsRepository: { update: vi.fn() }, userEntityService: { isRemoteUser: () => false },
		avatarDecorationService: { remoteUserUpdate: async () => undefined }, usersChart: { update: vi.fn() },
		hashtagService: { updateUsertags: vi.fn() }, globalEventService: { publishInternalEvent: vi.fn() },
	});
	const resolver = { resolve, resolveCollection: async (value: unknown) => value };
	return async (method: 'createPerson' | 'updatePerson') => {
		saved.length = 0;
		await service[method]('https://remote.example/alice', resolver as never);
		return { followersCount: saved[0].followersCount, followingCount: saved[0].followingCount, notesCount: saved[0].notesCount };
	};
}

describe('remote actor collection statistics', () => {
	// 旗鯖fork: followers と following の件数は、公開かどうかを見るために ActivityPub の resolver で取った応答から読む。getJson を使うのは outbox だけ
	test.each(['createPerson', 'updatePerson'] as const)('%s fetches each same-host URL once through protected HTTP and tolerates unavailable counts', async method => {
		const urls = { followers: 'https://remote.example/followers', following: 'https://remote.example/following', outbox: 'https://remote.example/outbox' };
		const actor = { id: 'https://remote.example/alice', type: 'Person', preferredUsername: 'alice', inbox: 'https://remote.example/inbox' };
		let person: object = { ...actor, ...urls };
		const getJson = vi.fn().mockResolvedValue({ totalItems: 12 });
		const resolve = vi.fn(async (url: string): Promise<object> => url === actor.id ? person : { type: 'Collection', totalItems: url === urls.followers ? 10 : 11 });
		const run = setupPerson(getJson, resolve);
		expect(await run(method)).toEqual({ followersCount: 10, followingCount: 11, notesCount: 12 });
		expect(getJson.mock.calls).toEqual([[urls.outbox, 'application/json']]);
		expect(resolve.mock.calls.map(([url]) => url)).toEqual([actor.id, urls.following, urls.followers]);
		getJson.mockRejectedValue(new Error('Blocked address'));
		resolve.mockImplementation(async url => { if (url === actor.id) return person; throw new Error('Blocked address'); });
		expect(await run(method)).toEqual({ followersCount: undefined, followingCount: undefined, notesCount: undefined });
		getJson.mockClear();
		person = { ...actor, followers: { type: 'Collection', id: urls.followers, totalItems: 9 } };
		expect(await run(method)).toEqual({ followersCount: 9, followingCount: undefined, notesCount: undefined });
		expect(getJson).not.toHaveBeenCalled();
	});

	test.each(['http:', 'https:'])('every redirected %s connection uses the private-address guard', async protocol => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.useFakeTimers();
		const service = new HttpRequestService({ userAgent: 'test', allowedPrivateNetworks: [] } as never);
		const initial = new URL('https://remote.example/followers');
		const redirected = new URL(`${protocol}//127.0.0.1/private`);
		const selected: string[] = [];
		vi.mocked(fetch).mockImplementation(async (_url, options) => {
			for (const url of [initial, redirected]) {
				const agent = (options!.agent as (url: URL) => http.Agent)(url);
				selected.push(url.href);
				const socket = new Socket();
				Object.defineProperty(socket, 'remoteAddress', { value: url === initial ? '93.184.216.34' : '127.0.0.1' });
				const destroy = vi.spyOn(socket, 'destroy').mockReturnValue(socket);
				const base = vi.spyOn(url.protocol === 'https:' ? https.Agent.prototype : http.Agent.prototype, 'createConnection').mockReturnValue(socket);
				try {
					agent.createConnection({}); socket.emit('connect');
					if (url === initial) expect(destroy).not.toHaveBeenCalled();
					else {
						expect(destroy).toHaveBeenCalledWith(expect.objectContaining({ message: 'Blocked address: 127.0.0.1' }));
						throw destroy.mock.calls[0][0];
					}
				} finally { base.mockRestore(); }
			}
			return new Response('{}');
		});
		await expect(service.getJson(initial.href, 'application/json')).rejects.toThrow('Blocked address');
		expect(selected).toEqual([initial.href, redirected.href]);
	});

	test('limits response bodies and aborts stalled collection fetches', async () => {
		vi.useFakeTimers();
		const service = new HttpRequestService({ userAgent: 'test' } as never);
		vi.mocked(fetch).mockImplementation(async (_url, options) => {
			const responseOptions = { status: 200, size: options!.size };
			return new Response(JSON.stringify({ padding: 'x'.repeat(256 * 1024) }), responseOptions);
		});
		await expect(service.getJson('https://remote.example/followers')).rejects.toThrow(/max-size|over limit/i);
		vi.mocked(fetch).mockImplementation((_url, options) => new Promise((_resolve, reject) => options!.signal!.addEventListener('abort', () => reject(new Error('aborted')))));
		const request = expect(service.getJson('https://remote.example/followers')).rejects.toThrow('aborted');
		await vi.advanceTimersByTimeAsync(5000);
		await request;
	});
});
