/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import MkSignupBranchDialog from './MkSignupBranchDialog.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

// 旗鯖fork: 未連携の画面の「登録を申請する」から、確認済みのコンカレントのアカウントを持って開く。
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn().mockResolvedValue({ available: true }) }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/os.js', () => ({ alert: vi.fn(), popup: vi.fn() }));
vi.mock('@/utility/scoped-popup-theme.js', () => ({ useScopedPopupTheme: () => vi.fn() }));
vi.mock('@/utility/hatakyu-assets.js', () => ({ useHatakyuBranding: () => false }));
vi.mock('@/preferences.js', async () => ({ prefer: { s: {}, r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ registrationClosed: false, disableRegistration: true, serverRules: [], tosUrl: null, privacyPolicyUrl: null }), fetchInstance: vi.fn() }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: defineComponent({ setup: (_, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', slots.default?.()); } }) }));
vi.mock('@/components/MkSignupDialog.form.vue', () => ({ default: defineComponent({ emits: ['signup', 'signupEmailPending'], setup: (_, { emit }) => () => h('button', { 'data-mail': '', onClick: () => emit('signupEmailPending') }) }) }));
vi.mock('@/components/MkSignupDialog.rules.vue', () => ({ default: defineComponent({ emits: ['done'], setup: (_, { emit }) => () => h('button', { 'data-rules': '', onClick: () => emit('done') }) }) }));
vi.mock('@/components/MkHatakyuIllustration.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkCaptcha.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }) }));

const concrnt = { proofToken: 'PROOF-SECRET', proofExpiresAt: 1_800_003_600, ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example' };
const cleanup: (() => void)[] = [];

async function open(props: Record<string, unknown>) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(MkSignupBranchDialog, props) });
	app.component('MkLoading', { render: () => null });
	app.mount(container);
	cleanup.push(() => { app.unmount(); container.remove(); });
	await nextTick();
	// 申請の段は v-show なので、見えているかを style で見る
	const shown = (selector: string) => {
		let el = container.querySelector<HTMLElement>(selector);
		if (el == null) return false;
		while (el != null) { if (el.style.display === 'none') return false; el = el.parentElement; }
		return true;
	};
	return { container, applying: () => shown('[data-step="relation"]'), choosing: () => container.textContent?.includes(i18n.ts._hata._common.haveInviteCode) === true };
}

beforeEach(() => { Object.assign(instance, { registrationClosed: false, disableRegistration: true }); });
afterEach(() => { cleanup.splice(0).forEach(f => f()); });

test('確認済みのアカウントがあれば、分岐を飛ばして申請の段から始める', async () => {
	const plain = await open({});
	expect([plain.choosing(), plain.applying()]).toEqual([true, false]);
	const verified = await open({ concrnt });
	expect([verified.choosing(), verified.applying()]).toEqual([false, true]);
});

test('申請の部品に渡しても、Vue の警告を出さず DOM の属性にも出さない', async () => {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	const { container } = await open({ concrnt });
	expect(container.innerHTML).not.toMatch(/concrnt|\[object Object\]|PROOF-SECRET/u);
	expect(warn).not.toHaveBeenCalled();
	warn.mockRestore();
});

test.each([
	['通常の登録', { disableRegistration: false }],
	['受け付けていない', { registrationClosed: true }],
])('%s のサーバーでは、渡しても申請の段を出さない', async (_, meta) => {
	Object.assign(instance, meta);
	expect((await open({ concrnt })).applying()).toBe(false);
});

test('確認メールを待つ登録では done を出さない', async () => {
	instance.disableRegistration = false;
	const onDone = vi.fn();
	const { container } = await open({ onDone });
	container.querySelector<HTMLButtonElement>('[data-rules]')!.click();
	await nextTick();
	container.querySelector<HTMLButtonElement>('[data-mail]')!.click();
	await nextTick();
	expect(onDone).not.toHaveBeenCalled();
});
