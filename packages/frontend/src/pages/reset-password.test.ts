/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import ResetPassword from './reset-password.vue';
import { i18n } from '@/i18n.js';

// 旗鯖fork: パスワードのリセットでコンカレントでのログインの連携も外れたら、ログインへ戻る前に知らせる。
const mocks = vi.hoisted(() => ({ apiWithDialog: vi.fn(), alert: vi.fn(), push: vi.fn() }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/os.js', () => ({ apiWithDialog: mocks.apiWithDialog, alert: mocks.alert }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { push: mocks.push } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render() { return h('button', (this as { $slots: { default: () => never } }).$slots.default()); } } }));

const NOTICE = 'コンカレントでのログインの連携を解除しました。引き続き利用する場合は、ログイン後に設定から連携してください。';
let app: ReturnType<typeof createApp>;
let root: HTMLElement;

beforeEach(() => {
	vi.resetAllMocks();
	root = window.document.createElement('div');
	app = createApp({ render: () => h(ResetPassword, { token: 'RESET-TOKEN' }) });
	app.component('PageWithHeader', { render() { return this.$slots.default(); } });
	app.mount(root);
});
afterEach(() => app.unmount());

async function save() {
	root.querySelector('button')!.click();
	await new Promise(resolve => window.setTimeout(resolve, 0));
}

describe('パスワードのリセットのページ', () => {
	test('連携を外したときだけ知らせ、閉じたらログインの画面へ進む', async () => {
		mocks.apiWithDialog.mockResolvedValue({ concrntSigninUnlinked: true });
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(resolve => { close = resolve; }));
		await save();
		expect(i18n.ts._hata._concrnt._signin.resetUnlinkedNotice).toBe(NOTICE);
		expect(mocks.alert).toHaveBeenCalledExactlyOnceWith({ type: 'info', text: NOTICE });
		expect(mocks.push).not.toHaveBeenCalled();
		close();
		await new Promise(resolve => window.setTimeout(resolve, 0));
		expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/');
	});

	// 204 は、前の版のサーバーの答え
	test.each([[{ concrntSigninUnlinked: false }], [undefined]])('連携が無かったとき（%j）は、知らせずに進む', async answer => {
		mocks.apiWithDialog.mockResolvedValue(answer);
		await save();
		expect(mocks.alert).not.toHaveBeenCalled();
		expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('失敗したら、知らせも移動もしない', async () => {
		mocks.apiWithDialog.mockImplementation(() => new Promise(() => {}));
		await save();
		expect(mocks.alert).not.toHaveBeenCalled();
		expect(mocks.push).not.toHaveBeenCalled();
	});
});
