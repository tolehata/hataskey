/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { sign } from 'node:crypto';
import httpSignature from '@peertube/http-signature';
import { UnrecoverableError, type Job } from 'bullmq';
import jsonld, { type Options } from 'jsonld';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HttpRequestService } from '@/core/HttpRequestService.js';
import { JsonLdService } from '@/core/activitypub/JsonLdService.js';
import { UtilityService } from '@/core/UtilityService.js';
import type { IActivity } from '@/core/activitypub/type.js';
import { genRsaKeyPair } from '@/misc/gen-key-pair.js';
import type { InboxJobData } from '@/queue/types.js';
import { InboxProcessorService } from '@/queue/processors/InboxProcessorService.js';

describe('Inbox LD signature verification', () => {
	const actor = 'https://actor.example/users/alice';
	const relay = 'https://relay.example/users/relay';
	const send = vi.fn();
	const jsonLdService = new JsonLdService({ send } as unknown as HttpRequestService);
	let signedActivity: IActivity;
	let publicKey: string;

	beforeAll(async () => {
		const keyPair = await genRsaKeyPair();
		publicKey = keyPair.publicKey;
		signedActivity = await jsonLdService.use().signRsaSignature2017({
			'@context': 'https://www.w3.org/ns/activitystreams',
			type: 'Announce',
			id: 'https://actor.example/activities/1',
			actor,
			object: 'https://actor.example/notes/1',
		}, keyPair.privateKey, `${actor}#main-key`);
	});

	beforeEach(() => {
		send.mockReset().mockRejectedValue(new Error('Unexpected remote context'));
	});

	function createInbox() {
		vi.spyOn(httpSignature, 'verifySignature').mockReturnValue(true);
		const performActivity = vi.fn();
		const inbox = new InboxProcessorService(...[
			{ enableStatsForFederatedInstances: false },
			{
				toPuny: (host: string) => host,
				isFederationAllowedHost: () => true,
				extractDbHost: (uri: string) => new URL(uri).hostname,
			},
			{ performActivity },
			{ fetch: vi.fn().mockResolvedValue(null) },
			{},
			jsonLdService,
			{ resolvePerson: vi.fn().mockResolvedValue(null) },
			{
				getAuthUserFromKeyId: async (keyId: string) => {
					const uri = keyId.split('#')[0];
					return { user: { uri, host: new URL(uri).hostname }, key: { keyPem: publicKey } };
				},
			},
			{},
			{ inbox: vi.fn() },
			{ inbox: vi.fn() },
			{ logger: { createSubLogger: () => ({ debug: vi.fn(), isLevelEnabled: () => false }) } },
		] as unknown as ConstructorParameters<typeof InboxProcessorService>);
		return { inbox, performActivity };
	}

	function createJob(): Job<InboxJobData> {
		return {
			data: {
				activity: structuredClone(signedActivity),
				signature: { keyId: `${relay}#main-key` },
			},
		} as Job<InboxJobData>;
	}

	// 旗鯖fork: 署名者自身のサーバーにある context だけを取りに行くので、URL は actor と同じホストにする
	test.each([2, 3])('fails without retry when the shared deadline expires after the second of %i remote contexts', async count => {
		const { inbox, performActivity } = createInbox();
		const job = createJob();
		job.data.activity['@context'] = [
			'https://www.w3.org/ns/activitystreams',
			...['https://actor.example/contexts/first', 'https://actor.example/contexts/second', 'https://actor.example/contexts/third'].slice(0, count),
		];
		let now = 0;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		for (const elapsed of [3000, 5000]) {
			send.mockResolvedValueOnce({
				ok: true,
				json: async () => {
					now = elapsed;
					return { '@context': {} };
				},
			});
		}

		await expect(inbox.process(job)).rejects.toThrow(UnrecoverableError);
		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[1][1].timeout).toBe(2000);
		expect(performActivity).not.toHaveBeenCalled();
	});

	test('accepts a relayed activity with a remote context resolved within the deadline', async () => {
		const { inbox, performActivity } = createInbox();
		const job = createJob();
		job.data.activity['@context'] = 'https://actor.example/contexts/activitystreams';
		send.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ '@context': 'https://www.w3.org/ns/activitystreams' }),
		});

		await expect(inbox.process(job)).resolves.toBe('ok');
		expect(send).toHaveBeenCalledTimes(1);
		expect(performActivity).toHaveBeenCalledTimes(1);
	});

	test.each([
		['signature options', 1],
		['activity document', 2],
	] as const)('fails without retry when canonicalizing %s exceeds the deadline', async (_stage, expectedCalls) => {
		const { inbox, performActivity } = createInbox();
		const deadline = new AbortController();
		const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
		const normalize = vi.spyOn(jsonld, 'normalize');
		if (expectedCalls === 2) normalize.mockResolvedValueOnce('');
		normalize.mockImplementationOnce(async (_data, options?: Options.Normalize & { canonizeOptions?: { signal?: AbortSignal } }) => {
			if (options?.canonizeOptions?.signal !== deadline.signal) {
				throw new Error('Canonicalization did not receive the verification deadline');
			}
			deadline.abort(new DOMException('Verification deadline expired', 'TimeoutError'));
			throw new Error('Canonicalization aborted');
		});

		await expect(inbox.process(createJob())).rejects.toThrow(UnrecoverableError);
		expect(deadline.signal.aborted).toBe(true);
		expect(performActivity).not.toHaveBeenCalled();
		expect(timeout).toHaveBeenCalledExactlyOnceWith(5000);
		expect(normalize).toHaveBeenCalledTimes(expectedCalls);
		for (const [, options] of normalize.mock.calls) {
			expect(options).toMatchObject({ canonizeOptions: { signal: deadline.signal } });
		}

		timeout.mockRestore();
		normalize.mockRestore();
		await expect(inbox.process(createJob())).resolves.toBe('ok');
		expect(performActivity).toHaveBeenCalledTimes(1);
	});
});

// 旗鯖fork: keyId のホストではなく、署名を確かめた送り主のホストで遮断を判定する
describe('Federation policy is applied to the authenticated signer', () => {
	const signer = 'https://sender.example/users/alice';
	const jsonLdService = new JsonLdService({
		send: vi.fn().mockRejectedValue(new Error('Unexpected remote context')),
	} as unknown as HttpRequestService);
	let keys: { publicKey: string; privateKey: string };
	let otherKeys: { publicKey: string; privateKey: string };

	beforeAll(async () => {
		// 前の describe が差し替えた verifySignature を戻し、本物の署名で確かめる
		vi.restoreAllMocks();
		[keys, otherKeys] = await Promise.all([genRsaKeyPair(), genRsaKeyPair()]);
	});

	async function run(options: { keyId: string; meta?: object; ld?: boolean; actor?: string; id?: string }) {
		const actor = options.actor ?? signer;
		const performActivity = vi.fn();
		const authUser = { user: { uri: actor, host: new URL(actor).host }, key: { keyPem: keys.publicKey } };
		const relayUser = { user: { uri: 'https://relay.example/actor', host: 'relay.example' }, key: { keyPem: otherKeys.publicKey } };
		const meta = { federation: 'all', federationHosts: [], blockedHosts: [], enableStatsForFederatedInstances: false, ...options.meta };
		const inbox = new InboxProcessorService(...[
			meta,
			new UtilityService({ host: 'local.example', url: 'https://local.example' } as never, meta as never),
			{ performActivity },
			{ fetch: vi.fn().mockResolvedValue(null) },
			{},
			jsonLdService,
			{ resolvePerson: vi.fn().mockResolvedValue(null) },
			{
				getAuthUserFromKeyId: async (keyId: string) => keyId === `${actor}#main-key` ? authUser : keyId === 'https://relay.example/actor#main-key' ? relayUser : null,
				getAuthUserFromApId: async () => authUser,
			},
			{},
			{ inbox: vi.fn() },
			{ inbox: vi.fn() },
			{ logger: { createSubLogger: () => ({ debug: vi.fn(), warn: vi.fn(), isLevelEnabled: () => false }) } },
		] as unknown as ConstructorParameters<typeof InboxProcessorService>);

		let activity = {
			'@context': 'https://www.w3.org/ns/activitystreams', type: 'Follow', id: options.id ?? `${new URL(actor).origin}/follows/1`, actor, object: 'https://local.example/users/bob',
		} as unknown as IActivity;
		if (options.ld) activity = await jsonLdService.use().signRsaSignature2017(activity, keys.privateKey, `${actor}#main-key`);

		const date = new Date().toUTCString();
		const signingString = `(request-target): post /inbox\nhost: local.example\ndate: ${date}`;
		const value = sign('sha256', Buffer.from(signingString), options.ld ? otherKeys.privateKey : keys.privateKey).toString('base64');
		const signature = httpSignature.parseRequest({
			method: 'POST', url: '/inbox', httpVersion: '1.1',
			headers: { host: 'local.example', date, signature: `keyId="${options.keyId}",algorithm="rsa-sha256",headers="(request-target) host date",signature="${value}"` },
		} as never, { headers: ['(request-target)', 'host', 'date'], authorizationHeaderName: 'signature' });
		const result = await inbox.process({ data: { activity, signature } } as unknown as Job<InboxJobData>)
			.catch(err => { expect(err).toBeInstanceOf(UnrecoverableError); return err.message as string; });
		return { result, performed: performActivity.mock.calls.length };
	}

	const relayKeyId = 'https://relay.example/actor#main-key';
	const otherKeyId = 'https://other.example/key';

	test.each([
		['a normal key id', { keyId: `${signer}#main-key` }],
		['a key id on another host', { keyId: otherKeyId }],
		['a relayed activity with an LD signature', { keyId: relayKeyId, ld: true }],
		['an allowed sender with a port', { keyId: 'https://sender.example:8443/users/alice#main-key', actor: 'https://sender.example:8443/users/alice', meta: { federation: 'specified', federationHosts: ['sender.example'] } }],
	])('accepts %s', async (_, options) => {
		expect(await run(options)).toEqual({ result: 'ok', performed: 1 });
	});

	test.each([
		['a normal key id', { keyId: `${signer}#main-key` }],
		['a key id on another host', { keyId: otherKeyId }],
		['an LD signature sent by an allowed relay', { keyId: relayKeyId, ld: true }],
	])('rejects a blocked signer using %s without retrying', async (_, options) => {
		expect(await run({ ...options, meta: { blockedHosts: ['sender.example'] } })).toEqual({ result: 'Blocked request: sender.example', performed: 0 });
	});

	// 旗鯖fork: ポートの無い登録でも、ポート付きの登録でも、ポート付きの送り主を断る
	test.each([['sender.example'], ['sender.example:8443']])('rejects a sender with a port when %s is blocked', async blocked => {
		const actor = 'https://sender.example:8443/users/alice';
		for (const keyId of [otherKeyId, `${actor}#main-key`]) {
			expect(await run({ keyId, actor, meta: { blockedHosts: [blocked] } })).toEqual({ result: 'Blocked request: sender.example:8443', performed: 0 });
		}
	});

	test('rejects an activity id on another host even if both hosts have a port', async () => {
		const actor = 'https://sender.example:8443/users/alice';
		expect(await run({ keyId: `${actor}#main-key`, actor, id: 'https://victim.example:9443/follows/1' })).toMatchObject({ result: expect.stringContaining('!== activity.id host(victim.example:9443'), performed: 0 });
	});

	test('rejects a signer outside the allow list even if the key id host is on it', async () => {
		const meta = { federation: 'specified', federationHosts: ['other.example'] };
		expect(await run({ keyId: otherKeyId, meta })).toEqual({ result: 'Blocked request: sender.example', performed: 0 });
	});
});
