/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 連携先のアカウントが凍結されたとき、通知の画面が「通知なし」に見えないことを固める

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { App, Component } from 'vue';
import postFormSource from '@/components/MkPostForm.vue?raw';
import ExternalNotificationsPage from '@/pages/external-notifications.vue';
import ExternalNotificationsWidget from '@/widgets/WidgetExternalNotifications.vue';
import { clearExternalAccountSuspension } from '@/utility/external-account-suspension.js';
import { i18n } from '@/i18n.js';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	const s: Record<string, unknown> = { 'external.enabled': true, 'external.host': 'mi.les-requin.net', 'external.token': 'token-a', 'external.userId': 'u1', 'external.username': 'me', 'external.avatarUrl': null };
	return { prefer: { s, r: Object.fromEntries(Object.entries(s).map(([key, value]) => [key, ref(value)])) } };
});
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/router.js', () => ({ useRouter: () => ({ replaceByPath: vi.fn() }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/widgets/widget.js', () => ({ useWidgetPropsManager: () => ({ widgetProps: {}, configure: vi.fn() }) }));
vi.mock('@/components/MkContainer.vue', () => ({ default: { template: '<div><slot/></div>' } }));
vi.mock('@/components/global/MkLoading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkExternalNotificationText.vue', () => ({ default: { render: () => null } }));

const copy = i18n.ts._hata._externalAccount;
const empty = i18n.ts._hata._externalNotifications.empty;
const request = vi.fn();
let app: App | undefined;

const suspended = async () => new Response(JSON.stringify({ error: { code: 'YOUR_ACCOUNT_SUSPENDED' } }), { status: 403 });

async function flush() { for (let tick = 0; tick < 20; tick++) { await Promise.resolve(); await nextTick(); } }

async function mount(component: Component) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(component, {}) });
	app.component('PageWithHeader', { template: '<main><slot/></main>' });
	app.component('MkLoading', () => null);
	app.directive('tooltip', {});
	app.mount(root);
	await flush();
	return root;
}

const recheck = (root: HTMLElement) => [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === copy.recheck)!;

beforeEach(() => { request.mockReset(); vi.stubGlobal('fetch', request); clearExternalAccountSuspension(); });
afterEach(() => { app?.unmount(); app = undefined; window.document.body.innerHTML = ''; vi.unstubAllGlobals(); localStorage.clear(); });

describe.each([['ページ', ExternalNotificationsPage], ['ウィジェット', ExternalNotificationsWidget]] as [string, Component][])('外部通知の%s', (_, component) => {
	test('凍結されていれば、「通知なし」ではなく凍結の案内を出す', async () => {
		request.mockImplementation(suspended);
		const root = await mount(component);
		expect(root.textContent).toContain(copy.suspendedTitle);
		expect(root.textContent).not.toContain(empty);
	});

	test('状態を確認しても凍結中なら、そのことを伝える', async () => {
		request.mockImplementation(suspended);
		const root = await mount(component);
		recheck(root).click();
		await flush();
		expect(root.querySelector('[role="status"]')?.textContent).toContain(copy.stillSuspended);
	});

	test('解除されていれば、案内を消して通知を取り直す', async () => {
		request.mockImplementation(suspended);
		const root = await mount(component);
		request.mockImplementation(async () => new Response('[]', { status: 200 }));
		request.mockClear();
		recheck(root).click();
		await flush();
		expect(root.textContent).not.toContain(copy.suspendedTitle);
		expect(root.textContent).toContain(empty);
		const bodies = request.mock.calls.filter(([url]) => url.endsWith('/i/notifications')).map(([, options]) => JSON.parse(options.body));
		expect(bodies.filter(body => body.limit > 1)).toHaveLength(1);
	});

	test('通信の失敗では、凍結の案内を出さない', async () => {
		request.mockImplementation(async () => new Response('', { status: 503 }));
		const root = await mount(component);
		expect(root.textContent).not.toContain(copy.suspendedTitle);
	});
});

test('投稿フォームは、凍結ならファイルなしの投稿を勧めず、凍結と伝える', () => {
	const upload = postFormSource.indexOf('catch (uploadErr)');
	const rethrow = postFormSource.indexOf('if (uploadErr instanceof ExternalAccountSuspendedError) throw uploadErr;');
	expect(rethrow).toBeGreaterThan(upload);
	expect(rethrow).toBeLessThan(postFormSource.indexOf('_postFormCustom.externalFileUploadFailed'));
	expect(postFormSource).toContain('err instanceof ExternalAccountSuspendedError ? i18n.ts._hata._externalAccount.suspendedAction : i18n.ts._hata._postFormCustom.externalPostFailed');
});

test('投稿フォームは、添付の権限が無いときは、連携し直せば付けられることを伝える', () => {
	expect(postFormSource).toContain('uploadErr instanceof ExternalPermissionError ? i18n.ts._hata._postFormCustom.externalFilePermissionMissing : i18n.ts._hata._postFormCustom.externalFileUploadFailed');
});
