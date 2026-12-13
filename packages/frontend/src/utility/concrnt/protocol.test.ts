/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as sdk from '@concrnt/client';
import { ComputeCCID, LoadKey, Sign, ValidateSignature } from '@concrnt/client';
import {
	CONCRNT_REQUIRED_ENDPOINTS, ConcrntApi, ConcrntProtocolError, createAnonymousConcrntApi, createConcrntApi, isConcrntNotFound,
	normalizeConcrntDomain, parseConcrntSubkey, probeConcrntDomain, verifyConcrntCredential,
} from './protocol.js';
import type { Document, Server, SignedDocument } from '@concrnt/client';

vi.mock('@concrnt/client', async importOriginal => {
	const actual = await importOriginal<typeof import('@concrnt/client')>();
	return { ...actual, LoadSubKey: vi.fn(actual.LoadSubKey) };
});

// Public, deterministic test scalars. Never contact a server or use a real account.
const master = '0'.repeat(63) + '1';
const subkey = '0'.repeat(63) + '2';
const ccid = ComputeCCID(LoadKey(master)!.publickey);
const domain = 'social.example';
const secret = `concrnt-subkey ${subkey} ${ccid}@${domain}`;
const credential = parseConcrntSubkey(secret);
const rootURI = `cckv://${ccid}`;
const keyURI = `${rootURI}/keys/${credential.ckid}`;
const messageURI = `${rootURI}/world/main/messages/fixture`;
const csid = 'ccs1w508d6qejxtdg4y5r3zarvary0c5xw7kp9c78e';

function server(): Server & { softwareInfo: { version: string } } {
	return {
		version: '2.0', domain, csid, layer: 'test',
		softwareInfo: { version: 'unknown' },
		endpoints: {
			'net.concrnt.core.resolve': '/api/v2/resolve?uri={uri}',
			'net.concrnt.core.query': '/api/v2/query{?prefix,since,until,limit,order}',
			'net.concrnt.core.commit': '/api/v2/commit',
			'net.concrnt.core.associations': '/api/v2/associations{?uri,until,limit}',
			'net.concrnt.core.association-counts': '/api/v2/association-counts{?uri}',
			'net.concrnt.world.register': '/api/v2/register',
			'net.concrnt.world.timeline.recent': '/api/v2/timeline/recent{?uris,until,limit}',
			'net.concrnt.storage.presign': '/storage/presign',
		},
	};
}

function signed(document: Document<unknown>, uri: string, signingKey = master): SignedDocument {
	const text = JSON.stringify(document);
	return { cckv: uri, ccfs: `ccfs://${ccid}/concrnt/fixture`, document: text, proof: { type: 'concrnt-ecrecover-direct', signature: Sign(signingKey, text) } };
}

function entity(home = domain): SignedDocument {
	return signed({ kind: 'entity', author: ccid, schema: 'https://schema.concrnt.net/entity.json', value: { domain: home, alias: '', alias_proof_type: '' }, createdAt: new Date('2026-10-20T00:00:00Z') }, rootURI);
}

function enact(schema = 'https://schema.concrnt.net/subkey.json', signingKey = master): SignedDocument {
	return signed({ kind: 'record', author: ccid, key: keyURI, schema, value: { ckid: credential.ckid }, createdAt: new Date('2026-10-20T00:00:00Z') }, keyURI, signingKey);
}

function json(value: unknown, status = 200): Response {
	return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

function fixture(options: { server?: Server; entity?: SignedDocument; enact?: SignedDocument; registration?: unknown } = {}) {
	const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const url = new URL(String(input));
		if (url.hostname !== domain) throw new Error('Fixture forbids external communication');
		if (url.pathname === '/.well-known/concrnt') return json(options.server ?? server());
		if (url.pathname === '/api/v2/resolve') {
			const uri = url.searchParams.get('uri');
			if (uri === rootURI) return json(options.entity ?? entity());
			if (uri === keyURI) return json(options.enact ?? enact());
			return json(signed({ kind: 'record', key: messageURI, author: ccid, schema: 'test', value: {}, createdAt: new Date(0) }, messageURI));
		}
		if (url.pathname === '/api/v2/register') return json(options.registration ?? { status: 'ok', content: { ccid, meta: {} } });
		if (url.pathname === '/api/v2/commit') {
			const submitted = JSON.parse(String(init?.body));
			return json({ ...submitted, cckv: messageURI, ccfs: `ccfs://${ccid}/concrnt/result` });
		}
		if (url.pathname === '/data') return json({ view: new Headers(init?.headers).has('authorization') ? 'member' : 'guest' });
		throw new Error('Unexpected fixture route');
	});
	vi.stubGlobal('fetch', fetcher);
	return fetcher;
}

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('接続情報の検証', () => {
	test.each([' ', '\n', '\u3000'])('公式のサブキーコピー形式の末尾区切り %s を正規化する', separator => {
		const input = `${secret}${separator}-`;
		expect(sdk.LoadSubKey(input)?.ckid).toBe(credential.ckid);
		expect(parseConcrntSubkey(input, domain)).toEqual(credential);
	});

	test.each([' suffix', ' - -', ' --', ' -foo', ' - suffix'])('公式コピー形式以外の末尾を拒否する: %s', suffix => {
		expect(() => parseConcrntSubkey(`${secret}${suffix}`, domain)).toThrow(expect.objectContaining({ code: 'invalid-input', inputIssue: 'export-format' }));
	});

	test.each(['\u00a0', '\u3000'])('SDKが受理するUnicode空白区切り %s を正規化する', separator => {
		const input = secret.replaceAll(' ', separator);
		expect(sdk.LoadSubKey(input)?.ckid).toBe(credential.ckid);
		expect(parseConcrntSubkey(input, domain)).toEqual(credential);
	});

	test.each([
		['export-format', `prefix ${secret}`, domain],
		['owner-id', secret.replace(ccid, `${ccid.slice(0, -1)}q`), domain],
		['private-key', secret.replace(subkey, '0'.repeat(64)), domain],
		['private-key', secret.replace(subkey, 'f'.repeat(64)), domain],
		['domain', secret.replace(domain, 'social.example/path'), domain],
		['domain', secret, 'http://social.example'],
		['domain-mismatch', secret, 'other.example'],
		['master-key', secret.replace(subkey, master), domain],
	])('入力エラー %s を値を含まない理由で区別する', (inputIssue, input, expectedDomain) => {
		let caught: unknown;
		try { parseConcrntSubkey(input, expectedDomain); } catch (error) { caught = error; }
		expect(caught).toMatchObject({ code: 'invalid-input', inputIssue });
		const serialized = `${String(caught)}${JSON.stringify(caught)}`;
		for (const privateValue of [input, subkey, master, ccid, expectedDomain]) expect(serialized).not.toContain(privateValue);
	});

	describe('つながらないときと時間切れの見分け（cause）', () => {
		test('fetch が答えの前に TypeError で落ちたら unreachable', async () => {
			vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
			await expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'network', cause: 'unreachable' });
		});

		test('こちらの時間切れは timeout', async () => {
			vi.useFakeTimers();
			try {
				vi.stubGlobal('fetch', vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
				})));
				const result = expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'network', cause: 'timeout' });
				await vi.advanceTimersByTimeAsync(61_000);
				await result;
			} finally {
				vi.useRealTimers();
			}
		});

		test('呼び手が中止したら aborted で、unreachable にしない', async () => {
			const controller = new AbortController();
			vi.stubGlobal('fetch', vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
				init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
			})));
			const result = probeConcrntDomain(domain, controller.signal);
			controller.abort();
			await expect(result).rejects.toMatchObject({ code: 'aborted' });
			await expect(result).rejects.not.toMatchObject({ cause: 'unreachable' });
		});

		test('答えが来たあとに本文の読み取りが落ちても、unreachable にしない', async () => {
			const body = new ReadableStream({ pull() { throw new TypeError('network error'); } });
			vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200 })));
			const result = probeConcrntDomain(domain);
			await expect(result).rejects.toMatchObject({ code: 'network' });
			await expect(result).rejects.not.toMatchObject({ cause: 'unreachable' });
		});

		test('200 で JSON でない本文でも、unreachable にしない', async () => {
			vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
			const result = probeConcrntDomain(domain);
			await expect(result).rejects.toMatchObject({ code: 'network' });
			await expect(result).rejects.not.toMatchObject({ cause: 'unreachable' });
		});

		test('サーバーの 5xx は status のまま（cause を付けない）', async () => {
			vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 503 })));
			await expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'network', status: 503, cause: undefined });
		});
	});

	test('SDKの鍵導出失敗をコピー形式の不正や主鍵として扱わない', () => {
		const load = vi.mocked(sdk.LoadSubKey);
		for (const failure of [null, new Error(secret)]) {
			if (failure instanceof Error) load.mockImplementationOnce(() => { throw failure; });
			else load.mockReturnValueOnce(null);
			let caught: unknown;
			try { parseConcrntSubkey(secret, domain); } catch (error) { caught = error; }
			expect(caught).toMatchObject({ code: 'invalid-input', inputIssue: 'key-derivation' });
			expect(`${String(caught)}${JSON.stringify(caught)}`).not.toContain(secret);
		}
	});

	test('HTTPSのDNS名を正規化し、正しいサブキーを読み取る', () => {
		expect(normalizeConcrntDomain(' https://SOCIAL.EXAMPLE/ ')).toBe(domain);
		expect(parseConcrntSubkey(`  ${secret}\n`, domain)).toEqual(credential);
		expect(credential.ccid).toBe('con1w508d6qejxtdg4y5r3zarvary0c5xw7ktdsum3');
	});

	test.each(['http://social.example', 'https://user:pass@social.example', 'social.example:8443', 'social.example/path', 'social.example?x', 'social.example#x', 'social.example\\@evil.example', 'localhost', 'test.local', '127.0.0.1', '2130706433', '[::1]', 'social.example.'])('不正な接続先を拒否: %s', input => {
		expect(() => normalizeConcrntDomain(input)).toThrow(expect.objectContaining({ code: 'invalid-input' }));
	});

	test.each(['', ' -'])('末尾 %s でも前後の混入、所有者チェックサム、秘密鍵範囲、主鍵、ドメイン不一致を拒否する', suffix => {
		for (const input of [
			`prefix ${secret}`, `${secret} suffix`, secret.replace(ccid, `${ccid.slice(0, -1)}q`),
			secret.replace(subkey, '0'.repeat(64)), secret.replace(subkey, 'f'.repeat(64)),
			secret.replace(subkey, master),
		]) expect(() => parseConcrntSubkey(`${input}${suffix}`)).toThrow(expect.objectContaining({ code: 'invalid-input' }));
		expect(() => parseConcrntSubkey(`${secret}${suffix}`, 'other.example')).toThrow(expect.objectContaining({ code: 'invalid-input' }));
		expect(() => createConcrntApi({ ...credential, ckid: ccid })).toThrow(expect.objectContaining({ code: 'invalid-input' }));
	});
});

describe('匿名のドメイン確認', () => {
	test('公開情報のHTTP拒否を認証情報なしのserver段階として返す', async () => {
		const fetcher = fixture();
		fetcher.mockResolvedValueOnce(json({ error: 'browser_signature_banned' }, 403));
		await expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'auth', status: 403, phase: 'server' });
		expect(fetcher).toHaveBeenCalledOnce();
		expect(new Headers(fetcher.mock.calls[0][1]?.headers).has('authorization')).toBe(false);
	});

	test('全機能descriptorを確認し、資格情報は送らない', async () => {
		const fetcher = fixture();
		await expect(probeConcrntDomain(domain)).resolves.toMatchObject({ domain, csid });
		expect(fetcher).toHaveBeenCalledOnce();
		const [, init] = fetcher.mock.calls[0];
		// 転送の決まりは「転送（requestJSON）」の試しで見る（GET は同じオリジンの中だけ受ける。裁定 37）。
		expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
		expect(new Headers(init?.headers).has('authorization')).toBe(false);
	});

	test('確認済みdescriptorに表示用nicknameとlogoだけを保持する', async () => {
		const fetcher = fixture({ server: { ...server(), meta: { nickname: '交流の場所', logo: 'https://cdn.example/server.png', other: 'discard-this-field' } } });
		const descriptor = await probeConcrntDomain(domain);
		expect(descriptor.meta).toEqual({ nickname: '交流の場所', logo: 'https://cdn.example/server.png' });
		expect(Object.isFrozen(descriptor.meta)).toBe(true);
		expect(fetcher).toHaveBeenCalledOnce();
	});

	test.each(CONCRNT_REQUIRED_ENDPOINTS)('必須機能 %s がなければ接続成功にしない', async missing => {
		const desc = server();
		delete desc.endpoints[missing];
		fixture({ server: desc });
		await expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'capability' });
	});

	test('v1、domain不一致、不正CSID、別originのendpointを拒否する', async () => {
		for (const desc of [
			{ ...server(), version: '1.0' }, { ...server(), domain: 'other.example' },
			{ ...server(), csid: `${csid.slice(0, -1)}q` },
			{ ...server(), endpoints: { ...server().endpoints, 'net.concrnt.core.resolve': 'https://other.example/resolve?uri={uri}' } },
		]) {
			fixture({ server: desc });
			await expect(probeConcrntDomain(domain)).rejects.toMatchObject({ code: 'capability' });
		}
	});
});

describe('署名と本人確認', () => {
	test.each([undefined, null, [], { nickname: {}, logo: 'http://cdn.example/icon.png' }])('任意の表示metadata不備で正常な本人確認を失敗させない: %j', async meta => {
		const fetcher = fixture({ server: { ...server(), meta } });
		const api = await verifyConcrntCredential(credential);
		const count = fetcher.mock.calls.length;
		expect((await api.getServer(domain, { cache: 'cache-only' })).meta).toEqual({ nickname: domain });
		expect(fetcher).toHaveBeenCalledTimes(count);
		expect(api.self?.document).toBe(entity().document);
		api.dispose();
	});

	test('本人確認後の表示用descriptor取得は通信を増やさない', async () => {
		const fetcher = fixture({ server: { ...server(), meta: { nickname: '交流の場所', logo: 'https://cdn.example/server.png' } } });
		const api = await verifyConcrntCredential(credential);
		const count = fetcher.mock.calls.length;
		expect((await api.getServer(domain, { cache: 'cache-only' })).meta).toEqual({ nickname: '交流の場所', logo: 'https://cdn.example/server.png' });
		expect(fetcher).toHaveBeenCalledTimes(count);
		api.dispose();
	});

	test.each([
		{ missing: ['cckv'] }, { missing: ['ccfs'] }, { missing: ['cckv', 'ccfs'] },
	])('v2で省略可能なURIメタデータ $missing なしでも署名本文を検証する', async ({ missing }) => {
		const self = entity();
		const key = enact();
		for (const sd of [self, key]) for (const field of missing) Reflect.deleteProperty(sd, field);
		fixture({ entity: self, enact: key });
		const api = await verifyConcrntCredential(credential);
		expect(api.self).toEqual(self);
		await expect(api.getEntity(ccid)).resolves.toMatchObject({ kind: 'entity', author: ccid, value: { domain } });
		api.dispose();
	});

	test('本人確認のラップでも入力エラーの固定理由を保持する', async () => {
		vi.spyOn(ConcrntApi.prototype, 'getServer').mockRejectedValue(new ConcrntProtocolError('invalid-input', undefined, undefined, 'domain'));
		await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'invalid-input', phase: 'server', inputIssue: 'domain' });
	});

	test.each(['identity', 'subkey'])('URIメタデータがあっても %s の識別子不一致や型不正を拒否する', async phase => {
		for (const [field, value, code] of [['cckv', `${rootURI}/other`, 'auth'], ['cckv', null, 'capability'], ['ccfs', null, 'capability']] as const) {
			const sd = phase === 'identity' ? entity() : enact();
			Reflect.set(sd, field, value);
			const fetcher = fixture(phase === 'identity' ? { entity: sd } : { enact: sd });
			await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code, phase });
			expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/api/v2/register'))).toBe(false);
		}
	});

	test('URIメタデータ省略時も署名・所属ドメイン・サブキー文書の内容を検証する', async () => {
		const tampered = entity();
		tampered.proof.signature = '0'.repeat(130);
		const changedKey = JSON.parse(enact().document) as Document<{ ckid: string }>;
		changedKey.value.ckid = ccid;
		for (const [phase, sd] of [['identity', tampered], ['identity', entity('other.example')], ['subkey', enact(undefined, subkey)], ['subkey', signed(changedKey, keyURI)]] as const) {
			Reflect.deleteProperty(sd, 'cckv');
			Reflect.deleteProperty(sd, 'ccfs');
			const fetcher = fixture(phase === 'identity' ? { entity: sd } : { enact: sd });
			await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'auth', phase });
			expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/api/v2/register'))).toBe(false);
		}
	});

	test('本人確認中の失敗段階を公開情報・entity・subkey・登録情報で区別する', async () => {
		for (const phase of ['server', 'identity', 'subkey', 'registration']) {
			const fetcher = fixture();
			const fixtureFetch = fetcher.getMockImplementation()!;
			fetcher.mockImplementation(async (input, init) => {
				const url = new URL(String(input));
				const matches = phase === 'server' ? url.pathname === '/.well-known/concrnt'
					: phase === 'identity' ? url.searchParams.get('uri') === rootURI
						: phase === 'subkey' ? url.searchParams.get('uri') === keyURI : url.pathname === '/api/v2/register';
				return matches ? json({ error: secret }, 503) : fixtureFetch(input, init);
			});
			await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'network', status: 503, phase });
		}
	});

	test('主鍵署名entity/enactを確認してから、正しいJWTで本人専用registerを読む', async () => {
		const fetcher = fixture();
		const api = await verifyConcrntCredential(credential);
		const register = fetcher.mock.calls.find(([url]) => String(url).endsWith('/api/v2/register'))!;
		const token = new Headers(register[1]?.headers).get('authorization')!.slice(7);
		const [headerPart, claimPart, signaturePart] = token.split('.');
		const decode = (part: string) => atob(part.replaceAll('-', '+').replaceAll('_', '/'));
		expect(JSON.parse(decode(headerPart))).toMatchObject({ alg: 'CONCRNT', typ: 'JWT', kid: keyURI });
		expect(JSON.parse(decode(claimPart))).toMatchObject({ iss: `${rootURI}@${domain}`, aud: domain, sub: 'concrnt' });
		const hex = [...decode(signaturePart)].map(char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
		expect(ValidateSignature(`${headerPart}.${claimPart}`, hex, credential.ckid)).toBe(true);
		for (const [url, init] of fetcher.mock.calls.filter(([url]) => !String(url).endsWith('/api/v2/register'))) {
			expect(new Headers(init?.headers).has('authorization'), String(url)).toBe(false);
		}
		expect(api.self?.cckv).toBe(rootURI);
		api.dispose();
	});

	test('公開entityの所属domainが違えばJWTを送らない', async () => {
		const fetcher = fixture({ entity: entity('other.example') });
		await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'auth' });
		expect(fetcher.mock.calls.some(([, init]) => new Headers(init?.headers).has('authorization'))).toBe(false);
	});

	test('subkey署名enactと失効済みキーを認証成功にしない', async () => {
		for (const entry of [enact(undefined, subkey), enact('https://schema.concrnt.net/revoked-subkey.json')]) {
			const fetcher = fixture({ enact: entry });
			await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'auth' });
			expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/api/v2/register'))).toBe(false);
		}
	});

	test('HTTP成功でもregisterのstatus/CCIDが一致しなければ拒否する', async () => {
		for (const registration of [{ status: 'ok', content: { ccid: 'other' } }, { status: 'error', content: { ccid } }]) {
			fixture({ registration });
			await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'auth' });
		}
	});

	test('署名失敗を匿名通信へ落とさず、例外内の秘密情報もログに出さない', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		vi.spyOn(api.authProvider, 'signSub').mockRejectedValue(new Error(secret));
		await expect(api.fetchWithCredential(domain, '/data')).rejects.toMatchObject({ code: 'auth' });
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/data'))).toBe(false);
		expect(console.error).not.toHaveBeenCalled();
		expect(console.log).not.toHaveBeenCalled();
		api.dispose();
	});
});

describe('通信とキャンセルの境界', () => {
	test('別origin/プロトコル相対URLと外部から渡された認証ヘッダーを拒否する', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		for (const path of ['https://other.example/data', '//other.example/data', '/\\other.example/data']) {
			await expect(api.fetchWithCredential(domain, path)).rejects.toMatchObject({ code: 'capability' });
		}
		await expect(api.fetchHost(domain, '/data', { headers: { Authorization: secret } })).rejects.toMatchObject({ code: 'invalid-input' });
		expect(fetcher.mock.calls.every(([url]) => new URL(String(url)).pathname === '/.well-known/concrnt')).toBe(true);
		api.dispose();
	});

	test('匿名読取は認証キャッシュと合流せず、匿名クライアントでは書き込めない', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		const anonymous = createAnonymousConcrntApi(domain);
		expect(anonymous.cache).not.toBe(api.cache);
		await expect(api.fetchWithCache(domain, '/data', 'same')).resolves.toEqual({ view: 'member' });
		await expect(api.fetchWithCache(domain, '/data', 'same', { auth: 'no-auth', cache: 'force-cache' })).rejects.toMatchObject({ code: 'network' });
		await expect(api.fetchWithCache(domain, '/data', 'same', { auth: 'no-auth' })).resolves.toEqual({ view: 'guest' });
		await expect(anonymous.fetchWithCache(domain, '/data', 'same')).resolves.toEqual({ view: 'guest' });
		await expect(anonymous.fetchHost(domain, '/data', { method: 'POST' })).rejects.toMatchObject({ code: 'auth' });
		expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/data'))).toHaveLength(3);
		api.dispose(); anonymous.dispose();
	});

	test('中止済みのAPIはキャッシュにも通信にも戻らない', async () => {
		const fetcher = fixture();
		const controller = new AbortController();
		const api = createConcrntApi(credential, controller.signal);
		await api.fetchWithCache(domain, '/data', 'same');
		controller.abort();
		const before = fetcher.mock.calls.length;
		await expect(api.fetchWithCache(domain, '/data', 'same', { cache: 'force-cache' })).rejects.toMatchObject({ code: 'aborted' });
		await expect(api.getServer(domain)).rejects.toMatchObject({ code: 'aborted' });
		expect(fetcher).toHaveBeenCalledTimes(before);
		expect(api.authProvider.canSignSub()).toBe(false);
		expect(api.tokens).toEqual({});
	});

	test('進行中のfetchを中止し、遅れて成功しても認証済みに戻らない', async () => {
		const controller = new AbortController();
		let release!: (response: Response) => void;
		let ready!: () => void;
		const started = new Promise<void>(resolve => { ready = resolve; });
		const fetcher = vi.fn((_input: unknown, init: RequestInit) => {
			expect(init.signal).toBeDefined();
			ready();
			return new Promise<Response>(resolve => { release = resolve; });
		});
		vi.stubGlobal('fetch', fetcher);
		const result = verifyConcrntCredential(credential, controller.signal);
		await started;
		controller.abort();
		release(json(server()));
		await expect(result).rejects.toMatchObject({ code: 'aborted' });
		expect(fetcher).toHaveBeenCalledOnce();
	});

	test('署名待ちの間に中止したら、生成済みJWTを送信しない', async () => {
		const fetcher = fixture();
		const controller = new AbortController();
		const api = createConcrntApi(credential, controller.signal);
		let release!: (result: [string, string]) => void;
		let ready!: () => void;
		const started = new Promise<void>(resolve => { ready = resolve; });
		vi.spyOn(api.authProvider, 'signSub').mockImplementation(() => { ready(); return new Promise(resolve => { release = resolve; }); });
		const result = api.fetchWithCredential(domain, '/data');
		await started;
		controller.abort();
		release(['0'.repeat(130), credential.ckid]);
		await expect(result).rejects.toMatchObject({ code: 'aborted' });
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/data'))).toBe(false);
		expect(api.tokens).toEqual({});
	});

	test.each([[403, 'auth'], [404, 'network'], [503, 'network']] as const)('HTTP %s を安全な %s エラーへ分ける', async (status, code) => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		await api.getServer(domain);
		fetcher.mockResolvedValueOnce(json({ error: secret }, status));
		const error = await api.fetchHost(domain, '/data').catch(value => value);
		expect(error).toMatchObject({ code, status });
		expect(String(error)).not.toContain(secret);
		expect(console.error).not.toHaveBeenCalled();
		api.dispose();
	});
});

describe('書込み・ページングの結果', () => {
	test('自分の本文を自homeへ一度だけ送信し、SDKの本文ログを出さない', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		const doc: Document<unknown> = { kind: 'record', key: messageURI, author: ccid, schema: 'test', value: { text: 'sample' }, createdAt: new Date(0) };
		const receipt = await api.commit(doc, domain);
		expect(receipt.document).toBe(JSON.stringify(doc));
		const sends = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST');
		expect(sends).toHaveLength(1);
		expect(sends[0][0]).toBe(`https://${domain}/api/v2/commit`);
		const submitted = JSON.parse(String(sends[0][1]?.body));
		expect(ValidateSignature(submitted.document, submitted.proof.signature, credential.ckid)).toBe(true);
		expect(submitted.proof.key).toBe(keyURI);
		expect(submitted.references[rootURI].cckv).toBe(rootURI);
		expect(new Headers(sends[0][1]?.headers).has('authorization')).toBe(false);
		expect(console.log).not.toHaveBeenCalled();
		api.dispose();
	});

	test('本文の送信先違いと範囲削除を送信前に拒否する', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		const doc: Document<unknown> = { kind: 'record', key: messageURI, author: ccid, schema: 'test', value: {}, createdAt: new Date(0) };
		await expect(api.commit(doc, 'other.example')).rejects.toMatchObject({ code: 'invalid-input' });
		await expect(api.delete(`${rootURI}/*`)).rejects.toMatchObject({ code: 'invalid-input' });
		expect(fetcher.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
		api.dispose();
	});

	test('2ページ目のエラーと繰り返すカーソルを部分成功で隠さない', async () => {
		const api = createConcrntApi(credential);
		const sd = enact();
		const query = vi.spyOn(api, 'query');
		query.mockResolvedValueOnce({ items: [sd], next: 'cursor', prev: null }).mockRejectedValueOnce(new Error('second page'));
		await expect(api.queryAll({ prefix: rootURI })).rejects.toThrow('second page');
		query.mockResolvedValue({ items: [sd], next: 'cursor', prev: null });
		await expect(api.queryAll({ prefix: rootURI })).rejects.toMatchObject({ code: 'capability' });
		api.dispose();
	});

	test('一覧ではccfsのない項目を重複扱いで黙って落とさない', async () => {
		const api = createConcrntApi(credential);
		const sd = enact();
		Reflect.deleteProperty(sd, 'ccfs');
		vi.spyOn(api, 'query').mockResolvedValue({ items: [sd], next: null, prev: null });
		await expect(api.queryAll({ prefix: rootURI })).rejects.toMatchObject({ code: 'capability' });
		api.dispose();
	});

	test('repositoryの直接fetch経路とアカウント登録変更を許可しない', async () => {
		const fetcher = fixture();
		const api = createConcrntApi(credential);
		await expect(api.dumpRepository()).rejects.toMatchObject({ code: 'capability' });
		await expect(api.unregister()).rejects.toMatchObject({ code: 'capability' });
		expect(fetcher).not.toHaveBeenCalled();
		api.dispose();
	});
});

/**
 * ブラウザの fetch がする転送のまね。redirect が 'error' なら転送の前で TypeError、'follow' なら最後の答えに
 * redirected と url（最後の URL）が付く（Response のこの 2 つは読み取り専用なので、作った答えに書き足す）。
 */
function redirectedFetch(final: string, body: unknown) {
	return vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const url = new URL(String(input));
		if (url.pathname === '/.well-known/concrnt') return json(server());
		if (init?.redirect === 'error') throw new TypeError('Failed to fetch');
		const response = json(body);
		Object.defineProperty(response, 'redirected', { value: true });
		Object.defineProperty(response, 'url', { value: final });
		return response;
	});
}

// 旗鯖fork: 本物のサーバーは、TL の参照の項目の resolve に、同じオリジンの resolve（uri が投稿）への転送で答える（W2・裁定 37）。
describe('転送（requestJSON）', () => {
	const post = `${rootURI}/concrnt.world/profiles/main/posts/real`;
	const postDocument = signed({ kind: 'record', key: post, author: ccid, schema: 'https://schema.concrnt.world/m/markdown.json', value: { body: '本文' }, createdAt: new Date(0) }, post);
	const sameOrigin = `https://${domain}/api/v2/resolve?uri=${encodeURIComponent(post)}`;

	test('GET は同じオリジンの中の転送を受け、最後の答えを返す', async () => {
		const fetcher = redirectedFetch(sameOrigin, postDocument);
		vi.stubGlobal('fetch', fetcher);
		const api = createAnonymousConcrntApi(domain);
		await expect(api.fetchHost(domain, '/api/v2/resolve?uri=item')).resolves.toEqual(postDocument);
		expect(fetcher.mock.calls.at(-1)?.[1]).toMatchObject({ redirect: 'follow', credentials: 'omit', cache: 'no-store' });
		api.dispose();
	});

	test('GET でも、別のオリジンへの転送と、行き先の分からない転送は拒む', async () => {
		for (const final of ['https://other.example/api/v2/resolve?uri=x', `http://${domain}/api/v2/resolve?uri=x`, '']) {
			vi.stubGlobal('fetch', redirectedFetch(final, postDocument));
			const api = createAnonymousConcrntApi(domain);
			await expect(api.fetchHost(domain, '/api/v2/resolve?uri=item'), final).rejects.toMatchObject({ code: 'network' });
			api.dispose();
		}
	});

	test('POST は今どおり転送を拒む（転送するなと頼み、転送の答えが来ても受けない）', async () => {
		const fetcher = redirectedFetch(sameOrigin, postDocument);
		vi.stubGlobal('fetch', fetcher);
		const api = createConcrntApi(credential);
		await expect(api.fetchHost(domain, '/data', { method: 'POST', body: '{}' })).rejects.toMatchObject({ code: 'network' });
		expect(fetcher.mock.calls.at(-1)?.[1]).toMatchObject({ method: 'POST', redirect: 'error' });
		// redirect: 'error' を守らない fetch が転送の答えを返しても、受け取らない。
		fetcher.mockImplementation(async () => {
			const response = json(postDocument);
			Object.defineProperty(response, 'redirected', { value: true });
			Object.defineProperty(response, 'url', { value: sameOrigin });
			return response;
		});
		await expect(api.fetchHost(domain, '/data', { method: 'POST', body: '{}' })).rejects.toMatchObject({ code: 'network' });
		api.dispose();
	});

	test('参照の項目を getDocument で読むと、転送の先の投稿の文書が返る', async () => {
		const item = `${rootURI}/concrnt.world/profiles/main/home-timeline/item`;
		const fetcher = fixture();
		const route = fetcher.getMockImplementation()!;
		fetcher.mockImplementation(async (input, init) => {
			const url = new URL(String(input));
			if (url.pathname !== '/api/v2/resolve' || url.searchParams.get('uri') !== item) return route(input, init);
			if (init?.redirect === 'error') throw new TypeError('Failed to fetch');
			const response = json(postDocument);
			Object.defineProperty(response, 'redirected', { value: true });
			Object.defineProperty(response, 'url', { value: sameOrigin });
			return response;
		});
		const api = createAnonymousConcrntApi(domain);
		await expect(api.getDocument(item)).resolves.toMatchObject({ key: post, schema: 'https://schema.concrnt.world/m/markdown.json' });
		api.dispose();
	});
});

// 旗鯖fork: 本物のサーバーは、delete の commit に、送った文書ではなく消した記録の署名つき文書で答える（W1・裁定 36）。
describe('消す commit の答え', () => {
	const target = `${rootURI}/concrnt.world/profiles/main/lists/1797178881967`;
	const deletedRecord = signed({ kind: 'record', key: target, author: ccid, schema: 'https://schema.concrnt.world/s/list.json', value: { name: '試し' }, createdAt: new Date(0) }, target);

	function answering(answer: (submitted: { document: string }) => Response) {
		const fetcher = fixture();
		const route = fetcher.getMockImplementation()!;
		fetcher.mockImplementation(async (input, init) => new URL(String(input)).pathname === '/api/v2/commit' ? answer(JSON.parse(String(init?.body))) : route(input, init));
		return fetcher;
	}

	test('消した記録の署名つき文書（鍵が消した値）で答えても、成功にしてその答えを返す', async () => {
		answering(() => json(deletedRecord));
		const api = createConcrntApi(credential);
		await expect(api.commit({ kind: 'delete', author: ccid, schema: 'https://schema.concrnt.net/delete.json', value: target, createdAt: new Date(0) })).resolves.toEqual(deletedRecord);
		await expect(api.delete(target)).resolves.toBeUndefined();
		// 鍵が無く cckv だけが消した値でも同じ。
		const keyless = { ...deletedRecord, document: JSON.stringify({ ...JSON.parse(deletedRecord.document), key: undefined }) };
		answering(() => json(keyless));
		await expect(api.delete(target)).resolves.toBeUndefined();
		api.dispose();
	});

	test('送った delete の文書で答えても成功にする', async () => {
		answering(submitted => json({ ...submitted, cckv: '', ccfs: `ccfs://${ccid}/concrnt/delete` }));
		const api = createConcrntApi(credential);
		const receipt = await api.commit({ kind: 'delete', author: ccid, schema: 'https://schema.concrnt.net/delete.json', value: target, createdAt: new Date(0) });
		expect(JSON.parse(receipt.document)).toMatchObject({ kind: 'delete', value: target });
		api.dispose();
	});

	test('2xx なら、ほかの答え・本文の無い答えでも成功にする（@concrnt/client の api.delete も答えを見ない）', async () => {
		for (const answer of [() => json({ status: 'ok' }), () => json(enact()), () => new Response(null, { status: 204 })]) {
			answering(answer);
			const api = createConcrntApi(credential);
			await expect(api.delete(target)).resolves.toBeUndefined();
			api.dispose();
		}
	});

	test('消すのでも 2xx でなければ今どおり失敗にする', async () => {
		answering(() => json({ error: 'boom' }, 500));
		const api = createConcrntApi(credential);
		await expect(api.delete(target)).rejects.toMatchObject({ code: 'network', status: 500 });
		api.dispose();
	});

	test('記録の commit は、今どおり送った文書と同じ答えのときだけ成功にする', async () => {
		answering(() => json(deletedRecord));
		const api = createConcrntApi(credential);
		await expect(api.commit({ kind: 'record', key: target, author: ccid, schema: 'https://schema.concrnt.world/s/list.json', value: { name: '別' }, createdAt: new Date(0) })).rejects.toMatchObject({ code: 'network' });
		api.dispose();
	});
});

describe('コミュニティのURI', () => {
	test('サーバーのドメインが持ち主のコミュニティTLを読み、正規形でない持ち主は拒否する', async () => {
		const fetcher = fixture();
		const api = createAnonymousConcrntApi(domain);
		await expect(api.getDocument(`cckv://${domain}/concrnt.world/communities/flowers`)).resolves.toMatchObject({ kind: 'record' });
		const resolved = fetcher.mock.calls.map(([input]) => new URL(String(input))).find(url => url.pathname === '/api/v2/resolve');
		expect(resolved?.searchParams.get('uri')).toBe(`cckv://${domain}/concrnt.world/communities/flowers`);
		for (const owner of [domain.toUpperCase(), 'localhost', '127.0.0.1', 'not_a_domain']) {
			await expect(api.getDocument(`cckv://${owner}/concrnt.world/communities/flowers`)).rejects.toMatchObject({ code: 'invalid-input' });
		}
		api.dispose();
	});
});

describe('他のユーザーのentity', () => {
	function unsigned(author = ccid, home = domain): SignedDocument {
		const text = JSON.stringify({ kind: 'entity', key: rootURI, value: { domain: home }, author, schema: 'https://schema.concrnt.net/entity.json', createdAt: '2025-06-02T17:52:00.976672Z' });
		return { document: text, proof: { type: 'none' } } as unknown as SignedDocument;
	}

	test('v1から移行した署名なしのentityでも所属サーバーを引ける', async () => {
		fixture({ entity: unsigned() });
		const api = createAnonymousConcrntApi(domain);
		await expect(api.getEntity(ccid)).resolves.toMatchObject({ kind: 'entity', author: ccid, value: { domain } });
		await expect(api.getDocument(messageURI)).resolves.toMatchObject({ key: messageURI, author: ccid });
		api.dispose();
	});

	test('署名なしでも作者が違えば拒否し、付いている署名は検証する', async () => {
		const forged = entity();
		forged.proof.signature = '0'.repeat(130);
		for (const sd of [unsigned('con13yvjv8q96evepw2derwzgcz7yrmp984ldq0exp'), forged]) {
			fixture({ entity: sd });
			const api = createAnonymousConcrntApi(domain);
			await expect(api.getEntity(ccid)).rejects.toMatchObject({ code: 'auth' });
			api.dispose();
		}
	});

	test('自分の連携確認では署名なしのentityを受け入れない', async () => {
		const fetcher = fixture({ entity: unsigned() });
		await expect(verifyConcrntCredential(credential)).rejects.toMatchObject({ code: 'auth', phase: 'identity' });
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/api/v2/register'))).toBe(false);
	});
});

describe('isConcrntNotFound（404 の見分け。service と external の共通）', () => {
	test('@concrnt/client の NotFoundError と、transport の network の 404 だけを「無い」とみる', () => {
		expect(isConcrntNotFound(new sdk.NotFoundError('404', 'cckv://x'))).toBe(true);
		expect(isConcrntNotFound(new ConcrntProtocolError('network', 404))).toBe(true);
		expect(isConcrntNotFound(Object.assign(new Error('nf'), { code: 'network', status: 404 }))).toBe(true);
	});

	test('名前が NotFoundError なだけの別の型・ほかの失敗は「無い」とみない（constructor.name に頼らない）', () => {
		class NotFoundError extends Error {}
		for (const error of [
			new NotFoundError('lookalike'), new ConcrntProtocolError('network', 403), new ConcrntProtocolError('network'),
			new ConcrntProtocolError('auth', 404), Object.assign(new Error('x'), { status: 404 }), Object.assign(new Error('x'), { code: 'network', status: '404' }),
			{ code: 'network', status: 404 }, null, undefined, '404',
		]) expect(isConcrntNotFound(error), String(error)).toBe(false);
	});
});
