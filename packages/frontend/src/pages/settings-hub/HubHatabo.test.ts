/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import type { Component } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 検索の欄・簡易トグル・最近使用した設定は本物。HATabo の会話は代役にして、呼ばれたかだけを見る
const holder = vi.hoisted(() => ({
	prefer: null as unknown,
	i: null as null | { id: string; policies: { canUseHatabo: boolean } },
	conversation: null as unknown,
	useConversation: vi.fn(),
	misskeyApi: vi.fn(),
	pageWindow: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), pageWindow: holder.pageWindow }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ get $i() { return holder.i; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: holder.misskeyApi }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/settings/v-store.js', async importOriginal => ({ ...await importOriginal<typeof import('@/settings/v-store.js')>(), loadUiC: async () => {} }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/hatabo/conversation.js', () => ({ useConversation: holder.useConversation }));
vi.mock('@/hatabo/resolve.js', () => ({ resolveRequest: vi.fn() }));
vi.mock('@/hatabo/HataboLog.vue', () => ({ default: {
	props: { compact: Boolean, conversation: Object, only: Function },
	render(this: { compact: boolean; conversation: { lines: { value: { message: string }[] } }; only?: (line: unknown) => boolean }) {
		const shown = this.conversation.lines.value.filter(line => this.only?.(line) ?? true);
		return h('div', { 'data-log': this.compact ? 'compact' : 'full', 'data-lines': shown.map(line => line.message).join('|') });
	},
} }));

const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { default: HubSearchButton } = await import('./HubSearchButton.vue');
const { default: HubSearchPanel } = await import('./HubSearchPanel.vue');
const { resetHataboTalk } = await import('./HubHatabo.vue');

const fixture = createPreferFixture();
const select = vi.fn<(def: SettingDef) => void>();
let root: HTMLElement;
let unmount = () => {};

/** agreed は、サーバーに残っている同意。initialize（hata/consent/get）を呼ぶまでは分からない */
function fakeConversation(agreed: boolean) {
	const c = {
		lines: shallowRef<{ key: string; id?: string; message: string }[]>([]), active: ref<{ key: string; id?: string; message: string } | null>(null), review: ref(null), waiting: ref(null), more: ref(false),
		consent: ref(false), mode: ref<string | null>(null), error: ref(''), loading: ref(false), allowed: ref(true),
		initialize: vi.fn(async () => {
			c.consent.value = agreed;
			if (agreed) c.mode.value = 'approval';
		}),
		send: vi.fn(async (_text: string, _options?: { accepted?: () => void }) => true), stop: vi.fn(),
	};
	return c;
}

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	holder.i = { id: 'me', policies: { canUseHatabo: true } };
	holder.conversation = fakeConversation(true);
	holder.useConversation.mockReset().mockImplementation(() => holder.conversation);
	holder.misskeyApi.mockReset();
	holder.pageWindow.mockReset();
	select.mockClear();
	resetHataboTalk();
	setActiveUi('default');
});
afterEach(() => {
	unmount();
	setActiveUi(undefined);
	vi.restoreAllMocks();
});

async function mount(component: Component, props: Record<string, unknown> = {}): Promise<void> {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(component, { onSelect: select, ...props }) });
	app.provide(settingChangerKey, createSettingChanger());
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	await vi.dynamicImportSettled();
	await settle();
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const input = () => root.querySelector<HTMLInputElement>('[role="search"] input')!;
const conversation = () => holder.conversation as ReturnType<typeof fakeConversation>;
const hataboCalls = () => holder.misskeyApi.mock.calls.filter(([path]) => /^hata\/(hatabo|consent)\//.test(String(path)));

async function type(text: string): Promise<void> {
	input().value = text;
	input().dispatchEvent(new InputEvent('input', { bubbles: true }));
	await settle();
}

async function enter(): Promise<void> {
	input().focus();
	input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
	await vi.dynamicImportSettled();
	await settle();
}

describe('検索と HATabo のボタン', () => {
	const icons = () => [...root.querySelectorAll('button i')].map(i => i.className);
	const label = () => root.querySelector('button')!.getAttribute('aria-label');

	test('the button alternates the HATabo face and the search icon', async () => {
		await mount(HubSearchButton, { expanded: false });
		// 顔は、欄と同じ HATabo のロゴ
		expect(root.querySelector('[data-hub-glyph] [data-app="hatabo"]')).not.toBeNull();
		expect(icons()).toEqual(['ti ti-search']);
		expect(root.querySelector('[data-hub-glyph]')!.getAttribute('aria-hidden')).toBe('true');
		expect(label()).toBe('検索と HATabo を開く');
		unmount();
		await mount(HubSearchButton, { expanded: true });
		expect(icons()).toEqual(['ti ti-x']);
		expect(label()).toBe('検索と HATabo を開く');

		unmount();
		holder.i = { id: 'me', policies: { canUseHatabo: false } };
		await mount(HubSearchButton, { expanded: false });
		expect(icons()).toEqual(['ti ti-search']);
		expect(label()).toBe('設定を検索');
	});
});

describe('検索と HATabo の板', () => {
	test('without canUseHatabo, Enter never reaches HATabo', async () => {
		holder.i = { id: 'me', policies: { canUseHatabo: false } };
		await mount(HubSearchPanel);
		expect(root.querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('設定を検索');
		expect(input().placeholder).toBe('設定を検索');
		await type('ありえない語');
		await enter();
		expect(select).not.toHaveBeenCalled();
		await type('リノート');
		await enter();
		expect(select.mock.calls).toEqual([[settingDefs.get('collapseRenote')]]);
		expect(holder.useConversation).not.toHaveBeenCalled();
		expect(hataboCalls()).toEqual([]);
	});

	test('consent is asked only when sending', async () => {
		holder.conversation = fakeConversation(false);
		await mount(HubSearchPanel);
		expect(root.querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('検索と HATabo');
		expect(holder.useConversation).not.toHaveBeenCalled();
		expect(hataboCalls()).toEqual([]);

		await type('暗くして');
		await enter();
		expect(conversation().initialize).toHaveBeenCalledTimes(1);
		expect(conversation().send).not.toHaveBeenCalled();
		// 送らずに、字は残し、HATabo のページを窓で開く案内を出す
		expect(input().value).toBe('暗くして');
		const guide = root.querySelector<HTMLElement>('[data-hatabo-consent]')!;
		expect(guide.textContent).toContain('HATabo のページで、初回の同意を済ませてください。');
		[...guide.querySelectorAll('button')].find(b => b.textContent!.trim() === 'HATabo を開く')!.click();
		expect(holder.pageWindow).toHaveBeenCalledWith('/hatabo');
	});

	test('sending asks HATabo with the settings host, then empties the field and shows the latest turns', async () => {
		await mount(HubSearchPanel);
		await type('暗くして');
		await enter();
		expect(conversation().initialize).toHaveBeenCalledTimes(1);
		expect(conversation().send.mock.calls.map(([text]) => text)).toEqual(['暗くして']);
		expect(input().value).toBe('');
		expect(root.querySelector('[data-log]')!.getAttribute('data-log')).toBe('compact');
		// 動作モードは読むだけ
		expect(root.querySelector('[data-hatabo-mode]')!.textContent).toContain('承認');
		expect(root.querySelector('[data-hatabo-mode] button, [data-hatabo-mode] [role="radio"]')).toBeNull();
		// 「AIではありません」の注記は、欄の「i」のボタンに入れたので、ここには出さない
		expect(root.querySelector('[data-hatabo-mode]')!.textContent).not.toContain('AIではありません');
		// 解決には、設定画面の変更の器とためる帯を渡す
		const [resolver] = holder.useConversation.mock.calls[0] as [(d: unknown, ctx: object) => Promise<unknown>];
		const { resolveRequest } = await import('@/hatabo/resolve.js');
		await resolver({ kind: 'setting' }, { raw: '暗くして' });
		const [, ctx] = vi.mocked(resolveRequest).mock.calls[0] as [unknown, { settingHost: { changer: unknown; staged: boolean } }];
		expect(ctx.settingHost.staged).toBe(true);
		expect(ctx.settingHost.changer).not.toBeUndefined();
	});

	test('a request waiting for approval empties the field at once and shows the log', async () => {
		// 承認の形では、send は利用者が承認するまで終わらない。受け付けた時点で欄を空けないと、候補が会話を覆い、承認のカードが見えない
		conversation().send.mockImplementationOnce((_text, options) => {
			options?.accepted?.();
			return new Promise<boolean>(() => {});
		});
		await mount(HubSearchPanel);
		await type('動きを減らして');
		await enter();
		expect(input().value).toBe('');
		expect(root.querySelector('[data-log]')).not.toBeNull();
	});

	test('the log shows only what was sent from the settings, not the earlier history', async () => {
		const c = conversation();
		const old = { key: 'old', id: 'old', message: '天気' };
		c.initialize.mockImplementation(async () => {
			c.consent.value = true;
			c.mode.value = 'auto';
			c.lines.value = [old];
		});
		c.send.mockImplementation(async (text, options) => {
			const sent = { key: 'local1', id: undefined as string | undefined, message: text };
			// 本物の send と同じく、行を足して動いている依頼にしてから受け付けを知らせる
			c.lines.value = [...c.lines.value, sent];
			c.active.value = sent;
			options?.accepted?.();
			sent.id = 'n1';
			c.active.value = null;
			return true;
		});
		await mount(HubSearchPanel);
		await type('暗くして');
		await enter();
		expect(root.querySelector('[data-log]')!.getAttribute('data-lines')).toBe('暗くして');

		// 次に開いた板では、履歴から読み直した同じ会話（鍵はサーバーの id）を出す
		unmount();
		holder.conversation = fakeConversation(true);
		conversation().initialize.mockImplementation(async () => {
			conversation().consent.value = true;
			conversation().mode.value = 'auto';
			conversation().lines.value = [old, { key: 'n1', id: 'n1', message: '暗くして' }];
		});
		await mount(HubSearchPanel);
		expect(root.querySelector('[data-log]')!.getAttribute('data-lines')).toBe('暗くして');
	});

	test('a turn the log starts itself (picking a candidate, a suggestion, a resend) is shown too', async () => {
		const c = conversation();
		const old = { key: 'old', id: 'old', message: '天気' };
		c.initialize.mockImplementation(async () => {
			c.consent.value = true;
			c.mode.value = 'auto';
			c.lines.value = [old];
		});
		c.send.mockImplementation(async (text, options) => {
			const sent = { key: 'local1', message: text };
			c.lines.value = [...c.lines.value, sent];
			c.active.value = sent;
			options?.accepted?.();
			c.active.value = null;
			return true;
		});
		await mount(HubSearchPanel);
		await type('通知をオフにして');
		await enter();
		// 候補を選ぶと、会話の部品が自分で次の依頼を送る（設定の欄の送信は通らない）
		const picked = { key: 'local2', message: 'リアルタイム' };
		c.lines.value = [...c.lines.value, picked];
		c.active.value = picked;
		await nextTick();
		c.active.value = null;
		await nextTick();
		expect(root.querySelector('[data-log]')!.getAttribute('data-lines')).toBe('通知をオフにして|リアルタイム');
	});

	test('a refused request keeps the words in the field', async () => {
		conversation().send.mockResolvedValueOnce(false);
		await mount(HubSearchPanel);
		await type('暗くして');
		await enter();
		expect(input().value).toBe('暗くして');
	});

	test('the panel shows quick toggles and recent settings while the field is empty', async () => {
		await mount(HubSearchPanel);
		const quick = () => root.querySelector<HTMLElement>('[data-hub-quick]')!;
		expect(quick()).not.toBeNull();
		expect(quick().closest<HTMLElement>('[data-search-idle]')!.style.display).toBe('');
		await type('リノート');
		expect(quick().closest<HTMLElement>('[data-search-idle]')!.style.display).toBe('none');
		await type('');
		expect(quick().closest<HTMLElement>('[data-search-idle]')!.style.display).toBe('');
	});

	test('once HATabo answered, the next panel opens with the conversation', async () => {
		await mount(HubSearchPanel);
		await type('暗くして');
		await enter();
		unmount();
		holder.useConversation.mockClear();
		await mount(HubSearchPanel);
		expect(holder.useConversation).toHaveBeenCalledTimes(1);
		expect(root.querySelector('[data-log]')).not.toBeNull();
	});
});
