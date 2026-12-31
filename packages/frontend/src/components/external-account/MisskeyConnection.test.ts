/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import MisskeyConnection from './MisskeyConnection.vue';
import type { ConnectionTab } from './connection-tabs.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { clearExternalAccountSuspension } from '@/utility/external-account-suspension.js';

const calls = vi.hoisted(() => ({ commit: vi.fn(), restart: vi.fn(), confirm: vi.fn(), clearCache: vi.fn(), getFavorites: vi.fn(), setFavorites: vi.fn(), removeFavorite: vi.fn(), api: vi.fn(), actions: vi.fn(), alert: vi.fn(), openAccount: vi.fn() }));
vi.mock('@/preferences.js', async () => {
	const { reactive, computed } = await import('vue');
	const state = reactive<Record<string, unknown>>({});
	return { prefer: {
		s: state,
		model: (key: string) => computed({ get: () => state[key], set: value => { calls.commit(key, value); state[key] = value; } }),
		commit: (key: string, value: unknown) => { calls.commit(key, value); state[key] = value; },
	} };
});
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@@/js/config.js', () => ({ hostname: 'test.example', instanceName: 'fallback.example', lang: 'ja-JP' }));
// 旗鯖fork: 連携先のサーバーのアイコンはメディアプロキシ経由で読む（ConcrntServerIdentity）。
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`, getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}` }));
vi.mock('@/utility/id.js', () => ({ genId: vi.fn(() => 'test-session') }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: calls.api }));
vi.mock('@/os.js', () => ({ confirm: calls.confirm, success: vi.fn(), actions: calls.actions, alert: calls.alert, popup: vi.fn() }));
vi.mock('@/utility/external-notification-stream.js', () => ({ restartExternalNotificationStream: calls.restart }));
vi.mock('@/utility/external-api.js', () => ({
	getExternalFavoriteEmojis: calls.getFavorites, setExternalFavoriteEmojis: calls.setFavorites,
	removeExternalFavoriteEmoji: calls.removeFavorite, clearExternalEmojiCache: calls.clearCache,
	getExternalCustomEmojis: vi.fn(async () => []), isAllowedExternalHost: vi.fn(() => true),
}));

const cleanups: Array<() => void> = [];
const copy = i18n.ts._hata._externalAccount;

async function flush() { for (let tick = 0; tick < 5; tick++) { await Promise.resolve(); await nextTick(); } }

function button(target: HTMLElement, label: string) {
	const found = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === label || item.getAttribute('aria-label') === label);
	expect(found, `button: ${label}`).toBeDefined();
	return found!;
}

async function mountCard(section: ConnectionTab = 'account', props: Record<string, unknown> = {}) {
	const target = window.document.createElement('main'); window.document.body.append(target);
	const app = createApp({ render: () => h(MisskeyConnection, { section, onOpenAccount: calls.openAccount, ...props }) });
	app.component('MkA', { props: ['to'], setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()) });
	app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); });
	await flush(); return target;
}

beforeEach(() => {
	clearExternalAccountSuspension();
	Object.values(calls).forEach(call => call.mockReset());
	calls.confirm.mockResolvedValue({ canceled: false });
	calls.api.mockResolvedValue(undefined);
	calls.getFavorites.mockReturnValue(['🙂', ':custom:']);
	Object.keys(prefer.s).forEach(key => { delete prefer.s[key]; });
	Object.assign(prefer.s, { 'external.enabled': true, 'external.host': 'social.example', 'external.token': 'test-token', 'external.userId': 'test-user', 'external.username': 'linked-user', 'external.avatarUrl': null, 'external.enableOHTL': true, 'external.enableOLTL': true, 'external.disableNotificationToast': false, 'hataConsent.externalTl': true });
	// 旗鯖fork: 既定では取得に失敗させる（失敗は接続先の表示キャッシュに残らないので、試しの順番に左右されない）。
	vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); localStorage.clear(); });

function unlink() { Object.assign(prefer.s, { 'external.token': null, 'external.userId': null, 'external.username': null }); }

describe('Misskey connection card', () => {
	test('retains the linked account identity under the service name', async () => {
		const target = await mountCard('account');
		expect(target.querySelector('.connection-service h2')?.textContent).toContain('Misskey');
		expect(target.textContent).toContain('@linked-user');
		expect(target.querySelector('.connection-status')?.textContent).toContain(copy.statusLinked);
	});
	test('each timeline switch commits to its original preference', async () => {
		const target = await mountCard('display');
		const inputs = target.querySelectorAll<HTMLInputElement>('input[role="switch"]');
		inputs[0].checked = false; inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
		inputs[1].checked = false; inputs[1].dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		expect(calls.commit).toHaveBeenCalledWith('external.enableOHTL', false);
		expect(calls.commit).toHaveBeenCalledWith('external.enableOLTL', false);
	});
	test('notification toggle saves its original setting and restarts the external stream', async () => {
		const target = await mountCard('notifications');
		const input = target.querySelector<HTMLInputElement>('input[role="switch"]')!;
		input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); await flush();
		await vi.dynamicImportSettled();
		expect(calls.commit).toHaveBeenCalledWith('external.disableNotificationToast', true);
		expect(calls.restart).toHaveBeenCalledOnce();
		expect(target.querySelector('a')?.getAttribute('href')).toBe('/my/external-notifications');
	});
	test('favorite removal and cache clearing keep their separate existing operations', async () => {
		const target = await mountCard('data');
		button(target, '🙂をお気に入りから削除').click(); await flush();
		expect(calls.removeFavorite).toHaveBeenCalledWith('🙂');
		button(target, copy.clearCache).click(); await flush();
		expect(calls.confirm).toHaveBeenCalledOnce();
		expect(calls.clearCache).toHaveBeenCalledOnce();
		expect(calls.setFavorites).not.toHaveBeenCalled();
	});
	test('unlink cancellation preserves credentials and confirmed unlink clears only the external account', async () => {
		calls.confirm.mockResolvedValueOnce({ canceled: true });
		const target = await mountCard('account');
		button(target, copy.unlink).click(); await flush();
		expect(prefer.s['external.token']).toBe('test-token');
		button(target, copy.unlink).click(); await flush();
		expect(calls.commit).toHaveBeenCalledWith('external.token', null);
		expect(calls.commit).toHaveBeenCalledWith('external.userId', null);
		expect(prefer.s['external.host']).toBe('social.example');
	});
	test('a suspended account is shown as suspended but stays linked and can be unlinked', async () => {
		prefer.s['external.token'] = 'suspended-token';
		vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/api/i/notifications') ? new Response(JSON.stringify({ error: { code: 'YOUR_ACCOUNT_SUSPENDED' } }), { status: 403 }) : new Response('{}', { status: 500 })));
		const target = await mountCard('account'); await flush();
		expect(target.querySelector('.connection-status')?.textContent).toContain(copy.statusSuspended);
		expect(target.textContent).toContain(copy.suspendedTitle);
		expect(button(target, copy.unlink)).toBeDefined();
		expect(prefer.s['external.token']).toBe('suspended-token');
		expect(calls.commit).not.toHaveBeenCalled();
	});
	test('an enabled but unlinked account offers linking without changing the preference', async () => {
		unlink();
		const target = await mountCard('account');
		expect(target.querySelector('.connection-status')?.textContent).toContain(copy.statusUnlinked);
		expect(button(target, copy.link)).toBeDefined();
		expect(calls.commit).not.toHaveBeenCalled();
	});
	test('a paused linked account stays linked and keeps its unlink action', async () => {
		prefer.s['external.enabled'] = false;
		const target = await mountCard('account');
		expect(target.querySelector('.connection-status')?.textContent).toContain(copy.paused);
		expect(button(target, copy.unlink)).toBeDefined();
		expect(calls.commit).not.toHaveBeenCalled();
	});
	test('choosing a destination starts only after the link button', async () => {
		unlink(); prefer.s['external.host'] = '';
		const fetcher = vi.fn(async () => new Response('{}', { status: 500 }));
		vi.stubGlobal('fetch', fetcher);
		const target = await mountCard('account');
		expect(target.querySelectorAll('input[type="radio"]').length).toBe(0);
		expect(fetcher).not.toHaveBeenCalled();
		button(target, copy.link).click(); await flush();
		expect(target.querySelectorAll('input[type="radio"]').length).toBe(4);
		expect(fetcher).toHaveBeenCalledTimes(4);
		const hosts = fetcher.mock.calls.map(call => String((call as unknown[])[0]));
		for (const host of ['misskey.hatachanoima.net', 'mi.les-requin.net', 'ddoskey.com', 'yugure.hata.blog']) {
			expect(hosts).toContain(`https://${host}/api/meta`);
		}
		button(target, copy.cancel).click(); await flush();
		expect(target.querySelectorAll('input[type="radio"]').length).toBe(0);
		expect(prefer.s['external.enabled']).toBe(true);
		expect(calls.commit).not.toHaveBeenCalled();
	});
	test('opening the destinations focuses the selected server and canceling returns to the link button', async () => {
		unlink();
		const target = await mountCard('account');
		expect(window.document.activeElement).toBe(window.document.body);
		button(target, copy.link).click(); await flush();
		const selected = target.querySelector<HTMLInputElement>('input[type="radio"]:checked');
		expect(selected?.value).toBe('misskey.hatachanoima.net');
		expect(window.document.activeElement).toBe(selected);
		button(target, copy.cancel).click(); await flush();
		expect(window.document.activeElement).toBe(button(target, copy.link));
	});
	test('while a link is starting (the disclaimer and beforeLeave), the link action cannot be pressed again', async () => {
		unlink();
		calls.actions.mockResolvedValue({ canceled: false, result: 'ok' });
		const leaving = Promise.withResolvers<boolean>();
		const beforeLeave = vi.fn(() => leaving.promise);
		const target = await mountCard('account', { beforeLeave });
		button(target, copy.link).click(); await flush();
		const start = button(target, copy.linkAction);
		start.click(); await flush();
		expect(beforeLeave).toHaveBeenCalledOnce();
		expect(start.disabled).toBe(true);
		expect(button(target, copy.cancel).disabled).toBe(true);
		start.click(); await flush();
		expect(calls.actions).toHaveBeenCalledOnce();
		expect(beforeLeave).toHaveBeenCalledOnce();
		leaving.resolve(false); await flush();
		expect(start.disabled).toBe(false);
		expect(start.textContent?.trim()).toBe(copy.linkAction);
		expect(localStorage.getItem('miauth_session')).toBeNull();
	});
	test('two cards on one page share neither ids nor the radio group', async () => {
		unlink();
		const target = window.document.createElement('main'); window.document.body.append(target);
		const app = createApp({ render: () => [h(MisskeyConnection, { section: 'account' }), h(MisskeyConnection, { section: 'account' })] });
		app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); });
		await flush();
		for (const opener of Array.from(target.querySelectorAll<HTMLButtonElement>('.hy-primary'))) opener.click();
		await flush();
		const sections = Array.from(target.querySelectorAll('section'));
		expect(sections).toHaveLength(2);
		expect(new Set(sections.map(item => item.querySelector('h2')!.id)).size).toBe(2);
		for (const item of sections) expect(item.getAttribute('aria-labelledby')).toBe(item.querySelector('h2')!.id);
		const groups = sections.map(item => new Set(Array.from(item.querySelectorAll<HTMLInputElement>('input[type="radio"]'), input => input.name)));
		expect(groups.map(group => group.size)).toEqual([1, 1]);
		expect([...groups[0]][0]).not.toBe([...groups[1]][0]);
	});
	test('a linked account keeps the introduction inside the destination details', async () => {
		const target = await mountCard('account');
		const details = target.querySelector('details.connection-details');
		expect(details?.querySelector('p.connection-description')?.textContent).toBe(copy.introduction);
	});
	test('a successful MiAuth return links and turns the integration on', async () => {
		unlink(); prefer.s['external.enabled'] = false;
		window.history.replaceState({}, '', '/settings/external-account?tab=account&miauth=s1');
		localStorage.setItem('miauth_session', 's1'); localStorage.setItem('miauth_host', 'social.example');
		vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, token: 't', user: { id: 'u', username: 'a' } }))));
		await mountCard('account'); await flush();
		expect(prefer.s['external.token']).toBe('t');
		expect(prefer.s['external.enabled']).toBe(true);
		expect(window.location.search).toBe('?tab=account');
	});
	test('a failed MiAuth return leaves the integration as it was', async () => {
		unlink(); prefer.s['external.enabled'] = false;
		window.history.replaceState({}, '', '/settings/external-account?tab=account&miauth=s1');
		localStorage.setItem('miauth_session', 's1'); localStorage.setItem('miauth_host', 'social.example');
		vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false }))));
		await mountCard('account'); await flush();
		expect(calls.commit).not.toHaveBeenCalledWith('external.enabled', expect.anything());
		expect(calls.commit).not.toHaveBeenCalledWith('external.token', expect.anything());
		expect(calls.alert).toHaveBeenCalledWith(expect.objectContaining({ text: copy.completeFailed }));
		expect(prefer.s['external.enabled']).toBe(false);
	});
	test('cache clearing stays available without a link', async () => {
		unlink();
		const target = await mountCard('data');
		expect(target.textContent).not.toContain('🙂');
		button(target, copy.clearCache).click(); await flush();
		expect(calls.clearCache).toHaveBeenCalledOnce();
		expect(button(target, copy.goToAccount)).toBeDefined();
		button(target, copy.goToAccount).click();
		expect(calls.openAccount).toHaveBeenCalledOnce();
	});
	test('a disabled linked account shows the link guidance instead of the timeline items', async () => {
		prefer.s['external.enabled'] = false;
		const target = await mountCard('display');
		expect(target.querySelectorAll('input[role="switch"]').length).toBe(0);
		expect(target.textContent).toContain(copy.resumeToUse);
		expect(target.textContent).not.toContain(copy.linkToUse);
		expect(calls.commit).not.toHaveBeenCalled();
	});
	test('an unlinked account on the display tab is asked to link', async () => {
		unlink();
		const target = await mountCard('display');
		expect(target.textContent).toContain(copy.linkToUse);
		expect(target.textContent).not.toContain(copy.resumeToUse);
	});
	test('renders nothing on the login tab', async () => {
		const target = await mountCard('login');
		expect(target.querySelectorAll('.connection-card').length).toBe(0);
	});
});

describe('Misskey server identity', () => {
	test('shows the linked server by its published name and icon instead of the host name', async () => {
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ name: 'ソーシャル検証', iconUrl: 'https://cdn.social.example/icon.png' })));
		vi.stubGlobal('fetch', fetcher);
		// A host no earlier test has looked up, so the display cache starts empty.
		Object.assign(prefer.s, { 'external.host': 'meta.example' });
		const target = await mountCard('account');
		await vi.waitFor(() => expect(target.querySelector('.connection-identity .connection-server-name')?.textContent).toBe('ソーシャル検証'));
		expect(fetcher).toHaveBeenCalledWith('https://meta.example/api/meta', expect.objectContaining({ method: 'POST', credentials: 'omit' }));
		expect(target.querySelector<HTMLImageElement>('.connection-identity img.connection-server-icon')?.getAttribute('src')).toBe(`https://proxy.example/avatar?url=${encodeURIComponent('https://cdn.social.example/icon.png')}`);
		// The host stays only as the secondary line under the name.
		expect(target.querySelector('.connection-identity .connection-server-domain')?.textContent).toBe('meta.example');
	});
});
