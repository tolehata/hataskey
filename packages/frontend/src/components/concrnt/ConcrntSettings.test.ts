/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, ref } from 'vue';
import ConcrntSettings from './ConcrntSettings.vue';
import type { ConnectionTab } from '@/components/external-account/connection-tabs.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { instance } from '@/instance.js';

const calls = vi.hoisted(() => ({
	initialize: vi.fn(), checkDomain: vi.fn(), link: vi.fn(), update: vi.fn(),
	unlink: vi.fn(), recheck: vi.fn(), clearCache: vi.fn(), consent: vi.fn(), openAccount: vi.fn(),
}));

vi.mock('@/utility/concrnt/consent.js', () => ({ requestConcrntConsent: calls.consent }));

vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({
			initialized: true, busy: false, status: 'unlinked', connection: null, server: null,
			settings: { enabled: true, save: 'device', profile: 'main', notifications: true, popups: true },
			profiles: [], error: null,
		}),
		initializeConcrnt: calls.initialize, checkConcrntDomain: calls.checkDomain, linkConcrnt: calls.link,
		updateConcrntSettings: calls.update, unlinkConcrnt: calls.unlink,
		recheckConcrnt: calls.recheck, clearConcrntCache: calls.clearCache,
	};
});
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`, getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}` }));
vi.mock('@/instance.js', async () => {
	const { reactive } = await import('vue');
	return { instance: reactive({ name: '検証サーバー' }) };
});
vi.mock('@/store.js', () => ({ store: { r: { darkMode: { value: false } } } }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: { render: () => null } }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => ({ i18n: { ts: { settings: '設定' } } }))().i18n));
vi.mock('@@/js/config.js', () => ({ instanceName: 'fallback.example', lang: 'ja-JP', version: 'test' }));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: {}, r: { animation: ref(false) } } };
});

const cleanups: Array<() => void> = [];
const sampleSecret = 'concrnt-subkey test-export-for-ui-only';

async function flush() {
	await Promise.resolve();
	await nextTick();
	await Promise.resolve();
	await nextTick();
}

function button(target: HTMLElement, label: string) {
	const found = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === label || item.getAttribute('aria-label') === label);
	expect(found, `button: ${label}`).toBeDefined();
	return found!;
}

function fill(input: HTMLInputElement, value: string) {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

function submit(target: HTMLElement) {
	target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

function paste(input: HTMLInputElement, text: string) {
	const event = new Event('paste', { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
	input.dispatchEvent(event);
	return event;
}

function setLinked() {
	concrntState.connection = { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' };
	concrntState.status = 'connected';
	concrntState.profiles = [
		{ id: 'main', uri: 'world.concrnt.p/main', name: 'メイン', visibility: 'public-observed' },
		{ id: 'work', uri: 'world.concrnt.p/work', name: '仕事', visibility: 'public-observed' },
	];
}

async function mountSettings(initial: ConnectionTab = 'account') {
	const target = window.document.createElement('main');
	window.document.body.append(target);
	const section = ref<ConnectionTab>(initial);
	const shown = ref(true);
	const app = createApp({ render: () => h(KeepAlive, null, { default: () => shown.value ? h(ConcrntSettings, { section: section.value, onOpenAccount: calls.openAccount }) : h('p') }) });
	app.component('MkA', { props: ['to'], setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()) });
	app.mount(target);
	let mounted = true;
	const unmount = () => { if (mounted) { app.unmount(); target.remove(); mounted = false; } };
	cleanups.push(unmount);
	await flush();
	return { target, unmount, section, shown };
}

async function reachSecret(target: HTMLElement) {
	button(target, '連携する').click();
	await flush();
	fill(target.querySelector<HTMLInputElement>('input[type="text"]')!, 'social.example');
	submit(target);
	await flush();
	return target.querySelector<HTMLInputElement>('input[type="password"]')!;
}

beforeEach(() => {
	Object.values(calls).forEach(call => call.mockReset());
	calls.initialize.mockResolvedValue(undefined);
	calls.consent.mockResolvedValue(true);
	calls.checkDomain.mockResolvedValue({ version: '2.0', domain: 'social.example' });
	calls.update.mockImplementation(async patch => { Object.assign(concrntState.settings, patch); });
	calls.unlink.mockImplementation(async () => { concrntState.connection = null; concrntState.status = 'unlinked'; });
	calls.recheck.mockResolvedValue(undefined);
	Object.assign(concrntState, {
		initialized: true, busy: false, status: 'unlinked', connection: null, server: null, profiles: [], error: null,
		settings: { enabled: true, save: 'device', profile: 'main', notifications: true, popups: true },
	});
	instance.name = '検証サーバー';
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});

afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('Concrnt settings connection', () => {
	test('keeps its own name and updates the local server name without hard-coding it', async () => {
		const { target } = await mountSettings();
		expect(target.querySelector('.connection-service h2')?.textContent).toContain('コンカレント');
		expect(target.querySelector('.connection-beta')?.textContent).toBe('BETA');
		expect(target.querySelector('h1, header, .connection-nav')).toBeNull();
		expect(target.textContent).toContain('検証サーバーアカウントに、1つのConcrntアカウントを連携できます');
		expect(target.textContent).not.toContain('外部アカウント連携と一緒に使えます');
		instance.name = '別のサーバー';
		await flush();
		expect(target.textContent).toContain('別のサーバーアカウントに、1つのConcrntアカウントを連携できます');
		expect(calls.initialize).toHaveBeenCalledOnce();
		concrntState.error = 'コンカレントの保存データを消去できませんでした。';
		await flush();
		expect(target.querySelector('[role="alert"]')?.textContent).toContain(concrntState.error);
	});

	test('asks for the external server consent before checking the domain and stops when declined', async () => {
		calls.consent.mockResolvedValue(false);
		const { target } = await mountSettings();
		button(target, '連携する').click();
		await flush();
		fill(target.querySelector<HTMLInputElement>('input[type="text"]')!, 'social.example');
		submit(target);
		await flush();
		expect(calls.consent).toHaveBeenCalledWith('social.example');
		expect(calls.checkDomain).not.toHaveBeenCalled();
		expect(calls.link).not.toHaveBeenCalled();
		expect(target.querySelector('input[type="password"]')).toBeNull();
		expect(target.querySelector<HTMLInputElement>('input[type="text"]')?.disabled).toBe(false);
		calls.consent.mockResolvedValue(true);
		submit(target);
		await flush();
		expect(calls.consent).toHaveBeenCalledTimes(2);
		expect(calls.checkDomain).toHaveBeenCalledWith('social.example');
	});

	test('requires successful domain verification before exposing the secret field', async () => {
		calls.checkDomain.mockRejectedValue(new Error('unsupported'));
		const { target } = await mountSettings();
		button(target, '連携する').click();
		await flush();
		const domain = target.querySelector<HTMLInputElement>('input[type="text"]')!;
		expect(window.document.activeElement).toBe(domain);
		fill(domain, 'legacy.example');
		submit(target);
		await flush();
		expect(calls.checkDomain).toHaveBeenCalledWith('legacy.example');
		expect(target.querySelector('input[type="password"]')).toBeNull();
		expect(domain.getAttribute('aria-invalid')).toBe('true');
		expect(domain.getAttribute('aria-describedby')).toBe(target.querySelector('[role="alert"]')?.id);
		expect(calls.link).not.toHaveBeenCalled();
	});

	test('uses a masked field, defaults to device storage and focuses the enabled secret field', async () => {
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		expect(secret.disabled).toBe(false);
		expect(window.document.activeElement).toBe(secret);
		expect(secret.autocomplete).toBe('off');
		expect(target.querySelector<HTMLInputElement>('input[value="device"]')?.checked).toBe(true);
		expect(target.textContent).toContain('主鍵・ニーモニックは入力しないでください');
	});

	test('shows verified server metadata during linking and clears it before checking a different domain', async () => {
		calls.checkDomain.mockResolvedValueOnce({ version: '2.0', domain: 'social.example', meta: { nickname: '公開サーバー名', logo: 'https://social.example/logo.png' } });
		const { target } = await mountSettings();
		await reachSecret(target);
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('公開サーバー名');
		expect(target.querySelector('.connection-server-domain')?.textContent).toBe('social.example');
		expect(target.querySelector('.connection-server img')?.getAttribute('src')).toBe(`https://proxy.example/avatar?url=${encodeURIComponent('https://social.example/logo.png')}`);
		button(target, '接続先へ戻る').click();
		await flush();
		expect(target.querySelector('.connection-server')).toBeNull();
		calls.checkDomain.mockResolvedValueOnce({ version: '2.0', domain: 'second.example' });
		fill(target.querySelector<HTMLInputElement>('input[type="text"]')!, 'second.example');
		submit(target);
		await flush();
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('second.example');
		expect(target.querySelector('.connection-server img')).toBeNull();
		expect(target.textContent).not.toContain('公開サーバー名');
	});

	test.each([
		[{ code: 'network', status: 403 }, '公開サーバー情報へのアクセスが拒否'],
		[{ code: 'capability' }, 'Concrnt v2対応と必要な機能'],
		[{ code: 'network' }, 'ブラウザからの通信許可（CORS）'],
	])('shows the current domain failure instead of a previous connection error: %j', async (cause, expected) => {
		concrntState.error = '以前の接続エラー';
		calls.checkDomain.mockRejectedValue({ ...cause, message: 'private-response-content' });
		const { target } = await mountSettings();
		button(target, '連携する').click();
		await flush();
		fill(target.querySelector<HTMLInputElement>('input[type="text"]')!, 'social.example');
		submit(target);
		await flush();
		const alert = target.querySelector('[role="alert"]')?.textContent;
		expect(alert).toContain(expected);
		expect(alert).not.toContain('以前の接続エラー');
		expect(alert).not.toContain('private-response-content');
		expect(target.querySelector('input[type="password"]')).toBeNull();
		expect(calls.link).not.toHaveBeenCalled();
	});

	test.each(['\n', '\r\n', '\u3000'])('preserves copied field separators and the official suffix when pasting %j into the masked input', async separator => {
		const copied = `concrnt-subkey ${'0'.repeat(63)}2 con1w508d6qejxtdg4y5r3zarvary0c5xw7ktdsum3@social.example -`;
		calls.link.mockImplementation(async () => { setLinked(); });
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		const event = paste(secret, `\n${copied.split(' ').join(separator)}\n`);
		await flush();
		expect(event.defaultPrevented).toBe(true);
		expect(secret.type).toBe('password');
		expect(secret.value.trim()).toBe(copied);
		expect(target.textContent).not.toContain(copied);
		submit(target);
		await flush();
		expect(calls.link).toHaveBeenCalledWith(copied, 'social.example', 'device');
		expect(secret.value).toBe('');
	});

	test('pasting replaces only the selected part of the secret input', async () => {
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, 'concrnt-subkey old-value con1fixture@social.example');
		secret.setSelectionRange(15, 24);
		paste(secret, 'replacement');
		await flush();
		expect(secret.value).toBe('concrnt-subkey replacement con1fixture@social.example');
		expect(calls.link).not.toHaveBeenCalled();
	});

	test.each(['キャンセル', '接続先へ戻る'])('%s clears even the detached secret input', async label => {
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		await flush();
		button(target, label).click();
		await flush();
		expect(secret.value).toBe('');
		expect(target.querySelector('input[type="password"]')).toBeNull();
		expect(calls.link).not.toHaveBeenCalled();
	});

	test('unmount removes the current secret from its input node', async () => {
		const { target, unmount } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		await flush();
		unmount();
		expect(secret.value).toBe('');
	});

	test('rejects other key formats without calling authentication or leaving the value displayed', async () => {
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, 'this is not an exported subkey');
		submit(target);
		await flush();
		expect(calls.link).not.toHaveBeenCalled();
		expect(secret.value).toBe('');
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('主鍵やニーモニックは使用できません');
	});

	test('clears the secret as authentication starts and confirms only the actual connected account', async () => {
		let finish!: () => void;
		calls.link.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
		const { target } = await mountSettings();
		const live = target.querySelector('.connection-live');
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		submit(target);
		await flush();
		expect(calls.link).toHaveBeenCalledWith(sampleSecret, 'social.example', 'device');
		expect(secret.value).toBe('');
		expect(target.textContent).not.toContain('アカウントを連携しました');
		setLinked();
		concrntState.server = { domain: 'social.example', name: '接続先のサーバー', iconUrl: 'https://social.example/icon.webp' };
		finish();
		await flush();
		expect(target.textContent).toContain('アカウントを連携しました');
		expect(target.textContent).toContain('con1example');
		expect(target.querySelector('.connection-account-id dt')?.textContent).toBe('アカウントID');
		expect(target.querySelector('.connection-account-id dd')?.textContent).toBe('con1example');
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('接続先のサーバー');
		expect(target.querySelector('.connection-server-domain')?.textContent).toBe('social.example');
		expect(target.querySelector('.connection-live')).toBe(live);
		expect(window.document.activeElement).toBe(button(target, '設定へ進む'));
	});

	test('a failed authentication preserves the step and clears the input without echoing a thrown secret', async () => {
		calls.link.mockRejectedValue(new Error(sampleSecret));
		const { target } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		submit(target);
		await flush();
		expect(secret.value).toBe('');
		expect(target.querySelector('input[type="password"]')).toBe(secret);
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('連携できませんでした');
		expect(target.textContent).not.toContain(sampleSecret);
		expect(target.textContent).not.toContain('アカウントを連携しました');
	});

	test('a reauthentication starts with an empty password while retaining the current domain', async () => {
		setLinked();
		concrntState.status = 'reauth';
		const { target } = await mountSettings();
		button(target, 'サブキーを再入力').click();
		await flush();
		expect(target.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe('social.example');
		submit(target);
		await flush();
		expect(target.querySelector<HTMLInputElement>('input[type="password"]')?.value).toBe('');
	});
});

describe('Concrnt local settings', () => {
	test('shows the connected server name, icon and domain independently of the profile and local server', async () => {
		setLinked();
		concrntState.server = { domain: 'social.example', name: '接続先のサーバー', iconUrl: 'https://social.example/icon.webp' };
		const { target, section } = await mountSettings();
		expect(target.querySelector('.connection-identity-text > strong')?.textContent).toBe('メイン');
		for (const identity of target.querySelectorAll('.connection-server')) {
			expect(identity.querySelector('.connection-server-name')?.textContent).toBe('接続先のサーバー');
			expect(identity.querySelector('.connection-server-domain')?.textContent).toBe('social.example');
			expect(identity.querySelector('img')?.getAttribute('src')).toBe(`https://proxy.example/avatar?url=${encodeURIComponent('https://social.example/icon.webp')}`);
			expect(identity.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
		}
		section.value = 'notifications';
		await flush();
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('接続先のサーバー');
	});

	test('falls back to the Concrnt icon on image failure and retries a changed icon', async () => {
		setLinked();
		concrntState.server = { domain: 'social.example', name: '接続先のサーバー', iconUrl: 'https://social.example/missing.webp' };
		const { target } = await mountSettings();
		const identity = target.querySelector('.connection-server')!;
		identity.querySelector('img')!.dispatchEvent(new Event('error'));
		await flush();
		expect(identity.querySelector('img')).toBeNull();
		expect(identity.querySelector('.concrnt-icon')).not.toBeNull();
		expect(identity.textContent).toContain('接続先のサーバー');
		concrntState.server.iconUrl = 'https://social.example/replaced.webp';
		await flush();
		expect(identity.querySelector('img')?.getAttribute('src')).toBe(`https://proxy.example/avatar?url=${encodeURIComponent('https://social.example/replaced.webp')}`);
	});

	test('uses the current domain when metadata is absent or belongs to another connection', async () => {
		setLinked();
		concrntState.server = { domain: 'previous.example', name: '以前のサーバー', iconUrl: 'https://previous.example/icon.webp' };
		const { target } = await mountSettings();
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('social.example');
		expect(target.querySelector('.connection-server img')).toBeNull();
		expect(target.textContent).not.toContain('以前のサーバー');
		concrntState.server = null;
		await flush();
		expect(target.querySelector('.connection-server-name')?.textContent).toBe('social.example');
		expect(target.querySelector('.connection-account-id dd')?.textContent).toBe('con1example');
	});

	test('shows the failed stage when restoring an existing connection', async () => {
		setLinked();
		concrntState.status = 'offline';
		concrntState.error = 'このブラウザの保存領域を利用できませんでした。';
		const { target } = await mountSettings();
		expect(target.querySelector('[role="alert"]')?.textContent).toContain(concrntState.error);
		expect(target.textContent).not.toContain('接続先にアクセスできません');
	});

	test('announces a connection check only after a confirmed connection', async () => {
		setLinked();
		concrntState.status = 'offline';
		let finish!: () => void;
		calls.recheck.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
		const { target } = await mountSettings();
		button(target, '接続を確認').click();
		await flush();
		expect(calls.recheck).toHaveBeenCalledOnce();
		expect(target.querySelector('.connection-live')?.textContent).toBe('');
		concrntState.status = 'connected';
		finish();
		await flush();
		expect(target.querySelector('.connection-live')?.textContent).toBe('接続情報を確認しました。');
		expect(target.querySelector('[role="alert"]')).toBeNull();
	});

	test.each(['offline', 'unknownAuth', 'reauth'] as const)('does not announce success when rechecking resolves with %s', async status => {
		setLinked();
		calls.recheck.mockImplementation(async () => {
			concrntState.status = status;
			concrntState.error = '接続を確認できませんでした。';
		});
		const { target } = await mountSettings();
		button(target, '接続を確認').click();
		await flush();
		expect(calls.recheck).toHaveBeenCalledOnce();
		expect(target.querySelector('.connection-live')?.textContent).toBe('');
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('接続を確認できませんでした。');
		expect(concrntState.connection?.ccid).toBe('con1example');
	});

	test('does not check or announce a connection while the integration is paused', async () => {
		setLinked();
		concrntState.settings.enabled = false;
		concrntState.status = 'paused';
		const { target } = await mountSettings();
		const check = button(target, '接続を確認');
		expect(check.disabled).toBe(true);
		check.click();
		await flush();
		expect(calls.recheck).not.toHaveBeenCalled();
		expect(target.querySelector('.connection-live')?.textContent).toBe('');
	});

	test('profile selection sends the profile id rather than its URI', async () => {
		setLinked();
		const { target } = await mountSettings('display');
		const select = target.querySelector('select')!;
		select.value = 'work';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		expect(calls.update).toHaveBeenCalledWith({ profile: 'work' });
		expect(select.value).toBe('work');
	});

	test('a rejected storage-mode save restores the previously checked radio', async () => {
		setLinked();
		calls.update.mockRejectedValue(new Error('storage unavailable'));
		const { target } = await mountSettings();
		const session = target.querySelector<HTMLInputElement>('input[value="session"]')!;
		session.checked = true;
		session.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		expect(calls.update).toHaveBeenCalledWith({ save: 'session' });
		expect(session.checked).toBe(false);
		expect(target.querySelector<HTMLInputElement>('input[value="device"]')?.checked).toBe(true);
	});

	test('notification controls persist independently and disable popups when collection is off', async () => {
		setLinked();
		const { target } = await mountSettings('notifications');
		const switches = target.querySelectorAll<HTMLInputElement>('input[role="switch"]');
		switches[0].checked = false;
		switches[0].dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		expect(calls.update).toHaveBeenCalledWith({ notifications: false });
		expect(switches[1].disabled).toBe(true);
	});

	test('unlink requires explicit confirmation, starts on cancel and restores focus when canceled', async () => {
		setLinked();
		const { target } = await mountSettings();
		const opener = button(target, 'この端末の連携を解除');
		opener.click();
		await flush();
		expect(calls.unlink).not.toHaveBeenCalled();
		expect(window.document.activeElement).toBe(button(target, 'キャンセル'));
		expect(target.textContent).toContain('サブキーの失効は、Concrnt側で別途');
		button(target, 'キャンセル').click();
		await flush();
		expect(window.document.activeElement).toBe(opener);
		opener.click();
		await flush();
		button(target, '連携を解除').click();
		await flush();
		expect(calls.unlink).toHaveBeenCalledOnce();
		expect(window.document.activeElement).toBe(button(target, '連携する'));
	});

	test('clearing display data uses only the cache operation after confirmation', async () => {
		setLinked();
		const { target } = await mountSettings('data');
		button(target, '表示キャッシュを消去').click();
		await flush();
		expect(calls.clearCache).not.toHaveBeenCalled();
		expect(window.document.activeElement).toBe(button(target, 'キャンセル'));
		button(target, 'キャッシュを消去').click();
		await flush();
		expect(calls.clearCache).toHaveBeenCalledOnce();
		expect(calls.unlink).not.toHaveBeenCalled();
		expect(calls.update).not.toHaveBeenCalled();
		expect(window.document.activeElement).toBe(button(target, '表示キャッシュを消去'));
	});

	test('keeps the connection details in one collapsed block on the account tab', async () => {
		setLinked();
		const { target } = await mountSettings();
		const details = target.querySelector('details.connection-details')!;
		expect(details.querySelector('summary')?.textContent).toBe('接続と保存');
		expect(details.querySelector('.connection-account-id dd')?.textContent).toBe('con1example');
		expect(details.querySelectorAll('input[type="radio"]')).toHaveLength(2);
		expect(details.textContent).toContain('Concrnt v2');
		expect(details.textContent).toContain('設定バックアップには含めません');
	});

	test('keeps the available features and the quote note in a collapsed block on the display tab', async () => {
		setLinked();
		const { target } = await mountSettings('display');
		const blocks = Array.from(target.querySelectorAll('details.connection-details'));
		expect(blocks.some(block => block.textContent?.includes('この連携で利用する機能') && block.textContent.includes('引用の表示について'))).toBe(true);
		expect(target.querySelector('a[href="/concrnt"]')).not.toBeNull();
	});

	test('keeps the reauthentication notice outside the collapsed blocks on every tab', async () => {
		setLinked();
		concrntState.status = 'reauth';
		for (const tab of ['account', 'display', 'notifications', 'data'] as const) {
			const { target } = await mountSettings(tab);
			const alert = target.querySelector('.connection-alert[role="alert"]');
			expect(alert?.closest('details'), tab).toBeNull();
			expect(alert?.textContent, tab).toContain('連携情報と表示設定は保持されています');
		}
	});
});

describe('Concrnt card inside the unified settings page', () => {
	test('keeps the searchable root on every tab', async () => {
		for (const linked of [false, true]) {
			if (linked) setLinked();
			for (const tab of ['account', 'login', 'display', 'notifications', 'data'] as const) {
				const { target, unmount } = await mountSettings(tab);
				expect(target.querySelectorAll('[data-connection-settings]'), `${tab} linked=${linked}`).toHaveLength(1);
				unmount();
			}
		}
	});

	test('leaving the account tab resets an idle wizard and erases the secret', async () => {
		const { target, section } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		await flush();
		section.value = 'display';
		await flush();
		expect(secret.value).toBe('');
		section.value = 'account';
		await flush();
		expect(target.querySelector('input[type="password"]')).toBeNull();
		expect(target.querySelector('input[type="text"]')).toBeNull();
		expect(button(target, '連携する').disabled).toBe(false);
		expect(calls.link).not.toHaveBeenCalled();
	});

	test('hiding the page erases the secret being typed and keeps the step', async () => {
		const { target, shown } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		await flush();
		shown.value = false;
		await flush();
		expect(secret.value).toBe('');
		shown.value = true;
		await flush();
		const back = target.querySelector<HTMLInputElement>('input[type="password"]');
		expect(back).toBe(secret);
		expect(back?.value).toBe('');
		submit(target);
		await flush();
		expect(calls.link).not.toHaveBeenCalled();
	});

	test('hiding the page does not abort a running link', async () => {
		let finish!: () => void;
		calls.link.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
		const { target, shown } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		submit(target);
		await flush();
		shown.value = false;
		await flush();
		setLinked();
		finish();
		await flush();
		shown.value = true;
		await flush();
		expect(target.textContent).toContain('アカウントを連携しました');
		expect(calls.link).toHaveBeenCalledOnce();
		expect(calls.link).toHaveBeenCalledWith(sampleSecret, 'social.example', 'device');
	});

	test('shows its notices and errors inside the card, right under the heading', async () => {
		concrntState.initialized = false;
		concrntState.error = '保存領域を利用できませんでした。';
		const { target } = await mountSettings();
		const card = target.querySelector('section.connection-card')!;
		const messages = card.querySelector('.connection-service')!.nextElementSibling!;
		const live = messages.querySelector('.connection-live')!;
		expect(live.getAttribute('role')).toBe('status');
		expect(live.getAttribute('aria-live')).toBe('polite');
		expect(messages.querySelector('.connection-alert')?.getAttribute('role')).toBe('alert');
		expect(messages.querySelector('.connection-alert')?.textContent).toBe(concrntState.error);
		expect(messages.querySelector('.connection-sr-only')?.getAttribute('role')).toBe('status');
		// カードの外（2 枚のカードの間）には何も出さない。
		for (const node of target.querySelectorAll('[role="status"], [role="alert"]')) expect(card.contains(node)).toBe(true);
	});

	test('names a working connection the same way as the Misskey card', async () => {
		setLinked();
		const { target } = await mountSettings();
		expect(target.querySelector('.connection-status')?.textContent).toBe('連携中');
	});

	test('keeps the headings inside the card one level below its name', async () => {
		setLinked();
		for (const tab of ['account', 'display', 'notifications', 'data'] as const) {
			const { target, unmount } = await mountSettings(tab);
			expect(Array.from(target.querySelectorAll('h2'), node => node.textContent), tab).toEqual(['コンカレント BETA']);
			if (tab !== 'account') expect(target.querySelectorAll('h3.connection-section').length, tab).toBeGreaterThan(0);
			unmount();
		}
	});

	test('leaving the account tab does not abort a running link', async () => {
		let finish!: () => void;
		calls.link.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
		const { target, section } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		submit(target);
		await flush();
		expect(calls.link).toHaveBeenCalledOnce();
		section.value = 'display';
		await flush();
		setLinked();
		finish();
		await flush();
		section.value = 'account';
		await flush();
		expect(target.textContent).toContain('アカウントを連携しました');
		expect(target.querySelector('.connection-account-id dd')?.textContent).toBe('con1example');
		expect(calls.link).toHaveBeenCalledOnce();
	});

	test('leaving the account tab keeps a finished link on the completion step', async () => {
		calls.link.mockImplementation(async () => { setLinked(); });
		const { target, section } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		submit(target);
		await flush();
		section.value = 'data';
		await flush();
		section.value = 'account';
		await flush();
		expect(target.textContent).toContain('アカウントを連携しました');
	});

	test.each(['account', 'display', 'notifications', 'data'] as const)('does not claim an unknown state is unlinked on the %s tab', async tab => {
		concrntState.initialized = false;
		const { target } = await mountSettings(tab);
		expect(target.textContent).not.toContain('未連携');
		expect(target.textContent).not.toContain('アカウントを連携すると');
		expect(target.querySelector('.connection-status')?.textContent).toBe('連携情報を確認しています…');
		if (tab === 'account') expect(button(target, '連携する').disabled).toBe(true);
	});

	test('cache clearing stays available without a link', async () => {
		const { target } = await mountSettings('data');
		button(target, '表示キャッシュを消去').click();
		await flush();
		expect(calls.clearCache).not.toHaveBeenCalled();
		button(target, 'キャッシュを消去').click();
		await flush();
		expect(calls.clearCache).toHaveBeenCalledOnce();
		expect(calls.unlink).not.toHaveBeenCalled();
	});

	test.each(['display', 'notifications'] as const)('unlinked %s tab only leads to the account tab', async tab => {
		const { target } = await mountSettings(tab);
		expect(target.querySelector('select, input[role="switch"], input[type="radio"]')).toBeNull();
		expect(target.querySelector('.connection-status')?.textContent).toBe('未連携');
		expect(target.textContent).toContain('アカウントを連携すると、この設定を利用できます');
		button(target, 'アカウント設定へ').click();
		await flush();
		expect(calls.openAccount).toHaveBeenCalledOnce();
		expect(target.querySelectorAll('button')).toHaveLength(1);
	});

	test('unlinked data tab keeps the stored-data notes and leads to the account tab', async () => {
		const { target } = await mountSettings('data');
		expect(target.textContent).toContain('ほかの端末には同期しません');
		expect(target.textContent).toContain('既読の記録');
		button(target, 'アカウント設定へ').click();
		await flush();
		expect(calls.openAccount).toHaveBeenCalledOnce();
	});

	test.each(['display', 'notifications', 'data'] as const)('reauthentication from the %s tab opens the account tab and then starts the wizard', async tab => {
		setLinked();
		concrntState.status = 'reauth';
		const { target, section } = await mountSettings(tab);
		button(target, 'サブキーを再入力').click();
		await flush();
		expect(calls.openAccount).toHaveBeenCalledOnce();
		expect(target.querySelector('input[type="text"]')).toBeNull();
		section.value = 'account';
		await flush();
		const domain = target.querySelector<HTMLInputElement>('input[type="text"]')!;
		expect(domain.value).toBe('social.example');
		expect(window.document.activeElement).toBe(domain);
		expect(calls.openAccount).toHaveBeenCalledOnce();
	});

	test('reauthentication on the account tab starts at once without leaving the tab', async () => {
		setLinked();
		concrntState.status = 'reauth';
		const { target } = await mountSettings('account');
		button(target, 'サブキーを再入力').click();
		await flush();
		expect(calls.openAccount).not.toHaveBeenCalled();
		expect(target.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe('social.example');
	});

	test('a reauthentication request is dropped when another tab opens first', async () => {
		setLinked();
		concrntState.status = 'reauth';
		const { target, section } = await mountSettings('display');
		button(target, 'サブキーを再入力').click();
		await flush();
		section.value = 'data';
		await flush();
		section.value = 'account';
		await flush();
		expect(target.querySelector('input[type="text"]')).toBeNull();
	});

	test.each(['account', 'display', 'notifications', 'data'] as const)('check again works from the %s tab', async tab => {
		setLinked();
		concrntState.status = 'offline';
		const { target } = await mountSettings(tab);
		button(target, 'もう一度確認').click();
		await flush();
		expect(calls.recheck).toHaveBeenCalledOnce();
		expect(calls.openAccount).not.toHaveBeenCalled();
	});

	test('announces the unknown state in a status region while it is not yet loaded', async () => {
		concrntState.initialized = false;
		const { target } = await mountSettings('display');
		expect(Array.from(target.querySelectorAll('[role="status"]')).some(node => node.textContent === '連携情報を確認しています…')).toBe(true);
		concrntState.initialized = true;
		await flush();
		expect(Array.from(target.querySelectorAll('[role="status"]')).some(node => node.textContent?.includes('確認しています'))).toBe(false);
	});

	test('keeps aria-busy on the wizard only', async () => {
		const { target } = await mountSettings();
		expect(target.querySelector('section.connection-card')?.hasAttribute('aria-busy')).toBe(false);
		await reachSecret(target);
		expect(target.querySelector('.connection-confirm')?.getAttribute('aria-busy')).toBe('false');
	});

	test('leaving the account tab erases the secret even while another action is busy', async () => {
		const { target, section } = await mountSettings();
		const secret = await reachSecret(target);
		fill(secret, sampleSecret);
		await flush();
		concrntState.busy = true;
		await flush();
		section.value = 'display';
		await flush();
		expect(secret.value).toBe('');
		section.value = 'account';
		await flush();
		const back = target.querySelector<HTMLInputElement>('input[type="password"]');
		expect(back?.value ?? '').toBe('');
		expect(calls.link).not.toHaveBeenCalled();
	});
});
