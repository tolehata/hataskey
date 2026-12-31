/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const calls = vi.hoisted(() => ({ commit: vi.fn(), api: vi.fn(), actions: vi.fn(), alert: vi.fn(), success: vi.fn(), allowed: vi.fn((_host: string) => true) }));
vi.mock('@/preferences.js', () => {
	const state: Record<string, unknown> = {};
	return { prefer: { s: state, commit: (key: string, value: unknown) => { calls.commit(key, value); state[key] = value; } } };
});
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/utility/id.js', () => ({ genId: () => 'session-1' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: calls.api }));
vi.mock('@/os.js', () => ({ actions: calls.actions, alert: calls.alert, success: calls.success }));
vi.mock('@/utility/external-api.js', () => ({ isAllowedExternalHost: calls.allowed }));

const { completeMiAuth, startMiAuth } = await import('./external-miauth.js');
const { prefer } = await import('@/preferences.js');

const START_HREF = 'http://localhost:3000/settings/link/external';
let href = START_HREF;

beforeEach(() => {
	Object.values(calls).forEach(call => call.mockReset());
	calls.allowed.mockReturnValue(true);
	calls.api.mockResolvedValue(undefined);
	calls.actions.mockResolvedValue({ canceled: false, result: 'ok' });
	for (const key of Object.keys(prefer.s)) delete (prefer.s as Record<string, unknown>)[key];
	href = START_HREF;
	// 画面ごと移る代わりに、行き先だけを控える
	vi.spyOn(window, 'location', 'get').mockReturnValue({
		get href() { return href; },
		set href(value: string) { href = value; },
		origin: 'http://localhost:3000',
	} as Location);
	localStorage.clear();
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe('startMiAuth', () => {
	test('免責に同意すると、接続先とセッションを保存し、戻り先を付けて相手のサーバーへ移る', async () => {
		expect(await startMiAuth('misskey.hatachanoima.net', '/settings/link/external')).toBe(true);
		expect(calls.actions).toHaveBeenCalledOnce();
		expect(localStorage.getItem('miauth_session')).toBe('session-1');
		expect(localStorage.getItem('miauth_host')).toBe('misskey.hatachanoima.net');
		expect(prefer.s['external.host']).toBe('misskey.hatachanoima.net');
		const url = new URL(href);
		expect(url.origin + url.pathname).toBe('https://misskey.hatachanoima.net/miauth/session-1');
		expect(url.searchParams.get('callback')).toBe('http://localhost:3000/settings/link/external?miauth=session-1');
		expect(url.searchParams.get('permission')).toBe('read:account,read:following,write:notes,write:reactions,read:notifications,write:notifications,write:drive');
	});

	test('戻り先を渡さなければ、以前の設定画面へ戻る', async () => {
		await startMiAuth('mi.les-requin.net');
		expect(new URL(href).searchParams.get('callback')).toBe('http://localhost:3000/settings/external-account?miauth=session-1');
	});

	test('移る前に片付けることがキャンセルされたら、何も保存せず、移らない', async () => {
		const beforeLeave = vi.fn(async () => false);
		expect(await startMiAuth('misskey.hatachanoima.net', '/settings/link/external', beforeLeave)).toBe(false);
		expect(beforeLeave).toHaveBeenCalledOnce();
		expect(href).toBe(START_HREF);
		expect(localStorage.getItem('miauth_session')).toBeNull();
		expect(calls.commit).not.toHaveBeenCalled();
	});

	test('免責をキャンセルしたら、片付けることも聞かない', async () => {
		calls.actions.mockResolvedValue({ canceled: false, result: 'cancel' });
		const beforeLeave = vi.fn(async () => true);
		expect(await startMiAuth('misskey.hatachanoima.net', '/settings/link/external', beforeLeave)).toBe(false);
		expect(beforeLeave).not.toHaveBeenCalled();
		expect(href).toBe(START_HREF);
	});

	test('許していない接続先では、何もしない', async () => {
		calls.allowed.mockReturnValue(false);
		expect(await startMiAuth('evil.example', '/settings/link/external')).toBe(false);
		expect(calls.actions).not.toHaveBeenCalled();
		expect(href).toBe(START_HREF);
	});
});

describe('completeMiAuth', () => {
	function begin(): void {
		localStorage.setItem('miauth_session', 's1');
		localStorage.setItem('miauth_host', 'social.example');
	}

	test('?miauth= が無ければ、何もしない', async () => {
		const fetcher = vi.fn();
		vi.stubGlobal('fetch', fetcher);
		begin();
		expect(await completeMiAuth(new URLSearchParams('tab=account'))).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
		expect(calls.commit).not.toHaveBeenCalled();
		expect(localStorage.getItem('miauth_session')).toBe('s1');
	});

	test('token・userId・username・avatarUrl・利用を保存し、同意を記録する', async () => {
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: true, token: 'tok', user: { id: 'u1', username: 'alice', avatarUrl: 'https://social.example/a.png' } })));
		vi.stubGlobal('fetch', fetcher);
		begin();
		expect(await completeMiAuth(new URLSearchParams('miauth=s1'))).toBe(true);
		expect(fetcher).toHaveBeenCalledWith('https://social.example/api/miauth/s1/check', { method: 'POST' });
		expect(prefer.s).toMatchObject({
			'external.host': 'social.example', 'external.token': 'tok', 'external.userId': 'u1', 'external.username': 'alice',
			'external.avatarUrl': 'https://social.example/a.png', 'external.enabled': true, 'hataConsent.externalTl': true,
		});
		expect(calls.api).toHaveBeenCalledWith('hata/consent/update', { type: 'externalTl', agree: true });
		expect(localStorage.getItem('miauth_session')).toBeNull();
		expect(localStorage.getItem('miauth_host')).toBeNull();
		expect(calls.success).toHaveBeenCalledOnce();
	});

	test('この端末で始めた連携と合わなければ、受けずに控えを消す', async () => {
		const fetcher = vi.fn();
		vi.stubGlobal('fetch', fetcher);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		begin();
		expect(await completeMiAuth(new URLSearchParams('miauth=other'))).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
		expect(calls.commit).not.toHaveBeenCalled();
		expect(localStorage.getItem('miauth_session')).toBeNull();
	});

	test('控えが無ければ、受けない', async () => {
		const fetcher = vi.fn();
		vi.stubGlobal('fetch', fetcher);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await completeMiAuth(new URLSearchParams('miauth=s1'))).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
	});

	test('控えた接続先が今は許されていなければ、受けない', async () => {
		const fetcher = vi.fn();
		vi.stubGlobal('fetch', fetcher);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		calls.allowed.mockReturnValue(false);
		begin();
		expect(await completeMiAuth(new URLSearchParams('miauth=s1'))).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
	});

	test('相手が断ったら、何も保存せず知らせる。トークンは知らせに出さない', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false, token: 'leak' }))));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		begin();
		expect(await completeMiAuth(new URLSearchParams('miauth=s1'))).toBe(false);
		expect(calls.commit).not.toHaveBeenCalled();
		expect(calls.alert).toHaveBeenCalledOnce();
		expect(JSON.stringify(calls.alert.mock.calls)).not.toContain('leak');
	});

	test('2 か所から同時に受けても、問い合わせは 1 回', async () => {
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ ok: true, token: 'tok', user: { id: 'u1', username: 'alice' } })));
		vi.stubGlobal('fetch', fetcher);
		begin();
		const results = await Promise.all([completeMiAuth(new URLSearchParams('miauth=s1')), completeMiAuth(new URLSearchParams('miauth=s1'))]);
		expect(results).toEqual([true, true]);
		expect(fetcher).toHaveBeenCalledOnce();
	});
});
