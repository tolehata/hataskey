/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp } from 'vue';
import { expect, onTestFinished, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ me: null as { email: string | null; emailVerified: boolean } | null, enableEmail: true }));

vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/instance.js', () => ({ instance: { get enableEmail() { return state.enableEmail; } } }));
vi.mock('@/settings/catalog.js', () => ({ settingCategories: [] }));
vi.mock('@/components/settings-hub/SetSearch.vue', () => ({ default: { render: () => null } }));
vi.mock('./HubHeading.vue', () => ({ default: { render: () => null } }));
vi.mock('./hub-route.js', () => ({ hubPath: (...parts: string[]) => parts.join('/') }));

const { default: HubHome } = await import('./HubHome.vue');

function mount(me: typeof state.me, enableEmail = true) {
	Object.assign(state, { me, enableEmail });
	const onGo = vi.fn();
	const root = window.document.createElement('div');
	const app = createApp(HubHome, { onGo });
	app.mount(root);
	onTestFinished(() => app.unmount());
	return { onGo, notice: root.querySelector<HTMLButtonElement>('[data-hub-notice]') };
}

test.each([
	['未設定', { email: null, emailVerified: false }],
	['未確認', { email: 'a@example.test', emailVerified: false }],
])('メールアドレスが%sなら案内を出し、押すとメールアドレスのパネルへ移る', async (_name, me) => {
	const { notice, onGo } = mount(me);
	await new Promise(resolve => window.setTimeout(resolve, 3));
	notice!.click();
	expect(onGo.mock.calls).toEqual([['account/security/email']]);
});

test('確認済みのアドレスがあるか、メールを使えないサーバーなら、案内を出さない', () => {
	expect(mount({ email: 'a@example.test', emailVerified: true }).notice).toBeNull();
	expect(mount({ email: null, emailVerified: false }, false).notice).toBeNull();
});
