/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// 旗鯖fork(2026-11-28): Hatask の設定の「チュートリアル」。シェルの設定画面（inline）では使い方・新しいところの2つを出し、
// どちらを押したかを reopenTutorial で渡す（案内そのものはシェルが Hatask の面に移ってから Hatask が開く）。
// 代役の部品を vi.mock の中で作るため、部品の数と expose の close の規則はこのファイルでは外す。
/* eslint-disable vue/one-component-per-file, id-denylist */
import { createApp, h, nextTick } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskSettings from './HataskSettings.vue';
import type { App } from 'vue';

vi.mock('@/i18n.js', async () => {
	const { readFileSync: readLocaleFile } = await import('node:fs');
	const { resolve: resolveLocalePath } = await import('node:path');
	const { load } = await import('js-yaml');
	const locale = load(readLocaleFile(resolveLocalePath(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: Record<string, Record<string, string>> } };
	const format = (strings: Record<string, string>) => new Proxy({}, { get: (_target, key) => (params: Record<string, string>) => strings[String(key)].replace(/\{(\w+)\}/gu, (_match, name: string) => params[name]) });
	return { i18n: { ts: locale, tsx: { _hata: { _hatask: { _moodReview: format(locale._hata._hatask._moodReview), _settings: format(locale._hata._hatask._settings), _planner: format(locale._hata._hatask._planner), _records: format(locale._hata._hatask._records) } } } } };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => { throw Object.assign(new Error('Settings do not exist'), { code: 'NO_SUCH_KEY' }); }) }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	return { useRouter: () => ({ push: vi.fn(), currentRoute: ref({ path: '/hatask' }) }) };
});
vi.mock('@/os.js', () => ({ toast: vi.fn() }));
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots, expose }) => { expose({ close: vi.fn() }); return () => render('div', { 'data-test-window': 'modal' }, slots.default?.()); } }) };
});
vi.mock('@/components/SettingsEmbeddedWindow.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots, expose }) => { expose({ close: vi.fn() }); return () => render('div', { 'data-test-window': 'embedded' }, slots.default?.()); } }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ setup: (_props, { slots }) => () => render('button', slots.default?.()) }) };
});

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];

async function flush(): Promise<void> { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

function find(container: HTMLElement, selector: string): HTMLButtonElement {
	const found = container.querySelector<HTMLButtonElement>(selector);
	if (!found) throw new Error('Missing button ' + selector);
	return found;
}

async function mountSettings(inline: boolean) {
	const reopen = vi.fn();
	const container = window.document.createElement('div'); window.document.body.append(container);
	// 本物の木と同じく、シェルの設定画面の中の Hatask の設定には HATA_GOES_HOST を渡さない
	const app = createApp({ render: () => h(HataskSettings, inline ? { inline: true, inlineMode: 'light', onReopenTutorial: reopen } : { embedded: true, onReopenTutorial: reopen }) });
	app.mount(container); mounted.push({ app, container });
	await flush();
	return { container, reopen };
}

afterEach(() => { for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); } });

describe('Hatask の設定のチュートリアル', () => {
	test.each(['initial', 'update'] as const)('シェルの設定画面では %s のボタンを出し、押したら kind を渡す', async kind => {
		const { container, reopen } = await mountSettings(true);
		const button = find(container, `[data-hatask-tutorial="${kind}"]`);
		expect(button.textContent.trim()).toBe(kind === 'initial' ? '使い方' : '新しいところ');
		button.click(); await flush();
		expect(reopen).toHaveBeenCalledOnce();
		expect(reopen).toHaveBeenCalledWith(kind);
	});

	test('シェルの外では今までどおり1つのボタンで、kind は渡さない', async () => {
		const { container, reopen } = await mountSettings(false);
		expect(container.querySelector('[data-hatask-tutorial]')).toBeNull();
		const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent.trim() === '表示する');
		if (!button) throw new Error('Missing legacy tutorial button');
		button.click(); await flush();
		expect(reopen).toHaveBeenCalledOnce();
		expect(reopen.mock.calls[0][0]).toBeUndefined();
	});
});
