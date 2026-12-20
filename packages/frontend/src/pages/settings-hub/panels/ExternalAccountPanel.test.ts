/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { App } from 'vue';

// 連携のカードは、受け取った戻り先と beforeLeave で本物の startMiAuth を呼ぶだけの代役にする
const mocks = vi.hoisted(() => ({ settle: vi.fn(), actions: vi.fn(), props: null as Record<string, any> | null }));
vi.mock('@/settings/settle-staged.js', () => ({ settleBeforeReload: mocks.settle }));
vi.mock('@/components/external-account/MisskeyConnection.vue', async () => {
	const { startMiAuth } = await import('@/utility/external-miauth.js');
	return {
		default: defineComponent({
			props: ['section', 'callbackPath', 'beforeLeave'],
			setup(props) {
				mocks.props = props;
				return () => h('button', { type: 'button', onClick: () => startMiAuth('misskey.hatachanoima.net', props.callbackPath, props.beforeLeave) });
			},
		}),
	};
});
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, commit: vi.fn() } }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/utility/id.js', () => ({ genId: () => 'session-1' }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/os.js', () => ({ actions: mocks.actions, alert: vi.fn(), success: vi.fn() }));
vi.mock('@/utility/external-api.js', () => ({ isAllowedExternalHost: () => true }));

const { default: ExternalAccountPanel } = await import('./ExternalAccountPanel.vue');

const START = 'http://localhost:3000/settings/link/external';
let href = START;
let app: App | undefined;
let root: HTMLElement;

beforeEach(() => {
	mocks.settle.mockReset();
	mocks.actions.mockReset().mockResolvedValue({ canceled: false, result: 'ok' });
	href = START;
	vi.spyOn(window, 'location', 'get').mockReturnValue({
		get href() { return href; },
		set href(value: string) { href = value; },
		origin: 'http://localhost:3000',
	} as Location);
	localStorage.clear();
	root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp(ExternalAccountPanel);
	app.mount(root);
});
afterEach(() => {
	app?.unmount();
	root.remove();
	vi.restoreAllMocks();
	localStorage.clear();
});

async function start(): Promise<void> {
	root.querySelector('button')!.click();
	for (let i = 0; i < 5; i++) { await Promise.resolve(); await nextTick(); }
}

describe('外部アカウントのパネル', () => {
	test('アカウントの節を、戻り先を連携のページにして出す', () => {
		expect(mocks.props?.section).toBe('account');
		expect(mocks.props?.callbackPath).toBe('/settings/link/external');
	});

	test('ためた変更の片付けがキャンセルされたら、location は変わらず、セッションも控えない', async () => {
		mocks.settle.mockResolvedValue(false);
		await start();
		expect(mocks.settle).toHaveBeenCalledOnce();
		expect(href).toBe(START);
		expect(localStorage.getItem('miauth_session')).toBeNull();
	});

	test('片付けが済めば、連携のページへ戻る道を付けて移る', async () => {
		mocks.settle.mockResolvedValue(true);
		await start();
		expect(mocks.settle).toHaveBeenCalledOnce();
		expect(new URL(href).searchParams.get('callback')).toBe('http://localhost:3000/settings/link/external?miauth=session-1');
	});
});
