/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick, Suspense } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Moderation from './moderation.vue';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), update: vi.fn(), fetchInstance: vi.fn() }));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({ confirm: vi.fn(), apiWithDialog: mocks.update }));
vi.mock('@/instance.js', () => ({ instance: {}, fetchInstance: mocks.fetchInstance }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/form/link.vue', () => ({ default: { render: () => null } }));
vi.mock('./server-rules.vue', () => ({ default: { render: () => null } }));

const copy = i18n.ts._hata._concrnt._signin;
const cleanups: (() => void)[] = [];

async function flush() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(meta: { enableConcrntSignin: boolean; concrntSigninAvailable: boolean }) {
	mocks.api.mockResolvedValue({
		disableRegistration: true, registrationClosed: false, emailRequiredForSignup: false, ugcVisibilityForVisitor: 'all',
		disableRegistrationWhenInactive: false, disablePublicNoteWhenInactive: false, moderatorInactivityLimitDays: 7,
		sensitiveWords: [], prohibitedWords: [], prohibitedWordsForNameOfUser: [], hiddenTags: [], preservedUsernames: [], blockedHosts: [],
		silencedHosts: [], mediaSilencedHosts: [], trustedLinkUrlPatterns: [], bubbleInstances: [], mascotTerms: null, emojiRequestTermsUrl: null, ...meta,
	});
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(Suspense, null, { default: () => h(Moderation) }) });
	const slot = defineComponent({ render() { return h('div', this.$slots.default?.()); } });
	for (const name of ['PageWithHeader', 'SearchMarker', 'SearchLabel', 'SearchText', 'SearchIcon']) app.component(name, slot);
	app.mount(container);
	cleanups.push(() => { app.unmount(); container.remove(); });
	await flush();
	// 名前（label）で探す。見つからなければ落ちる
	const input = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
		.find(el => container.querySelector(`#${el.getAttribute('aria-labelledby')}`)?.textContent === copy.adminSwitchLabel)!;
	expect(input).toBeDefined();
	const caption = () => container.querySelector(`#${input.getAttribute('aria-describedby')}`)!.textContent!;
	return { input, caption };
}

beforeEach(() => {
	for (const mock of Object.values(mocks)) mock.mockReset();
	mocks.update.mockResolvedValue(undefined);
	mocks.fetchInstance.mockResolvedValue({});
});
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

describe('コンカレントでのログインの切り替え', () => {
	test.each([true, false])('%s にすると、その値だけを保存し、公開の情報を読み直す', async value => {
		const { input } = await mount({ enableConcrntSignin: !value, concrntSigninAvailable: true });
		expect(input.checked).toBe(!value);
		input.click();
		await flush();
		expect(mocks.update.mock.calls).toEqual([['admin/update-meta', { enableConcrntSignin: value }]]);
		expect(mocks.fetchInstance).toHaveBeenCalledWith(true);
		expect(input.checked).toBe(value);
		expect(input.disabled).toBe(false);
	});

	test.each([true, false])('%s への保存に失敗したら元に戻り、次の 1 回でまた保存できる', async value => {
		let reject!: (e: unknown) => void;
		mocks.update.mockReturnValueOnce(new Promise((_, r) => { reject = r; }));
		const { input } = await mount({ enableConcrntSignin: !value, concrntSigninAvailable: true });
		input.click();
		await flush();
		// 保存している間は操作できない
		expect(input.disabled).toBe(true);
		reject(new Error('save failed'));
		await flush();
		expect(input.checked).toBe(!value);
		expect(input.disabled).toBe(false);
		expect(mocks.fetchInstance).not.toHaveBeenCalled();
		input.click();
		await flush();
		expect(mocks.update).toHaveBeenLastCalledWith('admin/update-meta', { enableConcrntSignin: value });
		expect(input.checked).toBe(value);
	});

	test('保存できたあとで読み直しに失敗しても、保存した値のまま', async () => {
		mocks.fetchInstance.mockRejectedValue(new Error('offline'));
		const { input } = await mount({ enableConcrntSignin: false, concrntSigninAvailable: true });
		input.click();
		await flush();
		expect(input.checked).toBe(true);
	});

	test('入でも使えないときだけ、https の公開 URL が要る旨の注意を出す。公開の値が false でも入のまま', async () => {
		expect(copy.adminSwitchUnavailable).toContain('https');
		mocks.fetchInstance.mockResolvedValue({ enableConcrntSignin: false });
		const { input, caption } = await mount({ enableConcrntSignin: false, concrntSigninAvailable: false });
		expect(caption()).toContain(copy.adminSwitchCaption);
		expect(caption()).not.toContain(copy.adminSwitchUnavailable);
		input.click();
		await flush();
		expect(input.checked).toBe(true);
		expect(caption()).toContain(copy.adminSwitchUnavailable);
	});

	test('使えるときは注意を出さない', async () => {
		const { caption } = await mount({ enableConcrntSignin: true, concrntSigninAvailable: true });
		expect(caption()).not.toContain(copy.adminSwitchUnavailable);
	});
});
