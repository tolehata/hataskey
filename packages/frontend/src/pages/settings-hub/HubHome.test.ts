/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, nextTick } from 'vue';
import { expect, onTestFinished, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
	me: null as { email: string | null; emailVerified: boolean } | null,
	enableEmail: true,
	/** この端末の自動バックアップ（有効か）と、案内を出すか */
	backupOn: { value: true },
	suggest: { value: false },
	enableAutoBackup: vi.fn(async () => undefined),
	set: vi.fn(),
}));

vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/instance.js', () => ({ instance: { get enableEmail() { return state.enableEmail; } } }));
vi.mock('@/settings/catalog.js', () => ({ settingCategories: [] }));
vi.mock('@/preferences/utility.js', () => ({ enableAutoBackup: state.enableAutoBackup }));
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	state.backupOn = ref(true);
	state.suggest = ref(false);
	return {
		store: {
			r: { enablePreferencesAutoCloudBackup: state.backupOn, showPreferencesAutoCloudBackupSuggestion: state.suggest },
			set: (key: string, value: unknown) => {
				state.set(key, value);
				if (key === 'showPreferencesAutoCloudBackupSuggestion') state.suggest.value = value as boolean;
			},
		},
	};
});
vi.mock('@/components/settings-hub/SetSearch.vue', () => ({ default: { render: () => null } }));
vi.mock('./HubHeading.vue', () => ({ default: { render: () => null } }));
vi.mock('./hub-route.js', () => ({ hubPath: (...parts: string[]) => parts.join('/') }));

const { default: HubHome } = await import('./HubHome.vue');

/** backup: on は有効、suggest は無効で案内を出す、skipped は無効でスキップ済み */
function mount(me: typeof state.me, enableEmail = true, backup: 'on' | 'suggest' | 'skipped' = 'on') {
	Object.assign(state, { me, enableEmail });
	state.backupOn.value = backup === 'on';
	state.suggest.value = backup === 'suggest';
	const onGo = vi.fn();
	const root = window.document.createElement('div');
	const app = createApp(HubHome, { onGo });
	app.mount(root);
	onTestFinished(() => app.unmount());
	return {
		onGo,
		root,
		notice: root.querySelector<HTMLButtonElement>('[data-hub-notice]'),
		notices: () => root.querySelectorAll('[data-hub-notice]'),
	};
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

test('メールが無く、自動バックアップも無効なら、案内の帯が 2 つ並ぶ。スキップすると 1 つになり、この端末では戻らない', async () => {
	const { notices, root } = mount({ email: null, emailVerified: false }, true, 'suggest');
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['email', 'backup']);
	root.querySelector<HTMLButtonElement>('[data-backup-skip]')!.click();
	await nextTick();
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['email']);
	expect(state.set).toHaveBeenCalledWith('showPreferencesAutoCloudBackupSuggestion', false);
});

test('自動バックアップの案内の「有効にする」は、名前を確かめてオンにする処理を呼ぶ。有効か、スキップ済みなら出さない', () => {
	const { root } = mount({ email: 'a@example.test', emailVerified: true }, true, 'suggest');
	root.querySelector<HTMLButtonElement>('[data-backup-enable]')!.click();
	expect(state.enableAutoBackup).toHaveBeenCalledOnce();
	expect(mount({ email: 'a@example.test', emailVerified: true }).notices()).toHaveLength(0);
	expect(mount({ email: 'a@example.test', emailVerified: true }, true, 'skipped').notices()).toHaveLength(0);
});
