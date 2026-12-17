/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ admin: false, hubLoaded: false }));

vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));

vi.mock('@/pages/settings-hub/index.vue', () => {
	state.hubLoaded = true;
	return {
		__esModule: true,
		default: defineComponent({
			emits: ['openPrevious'],
			template: '<button type="button" data-open-previous @click="$emit(\'openPrevious\')">以前の設定画面</button>',
		}),
	};
});

vi.mock('@/i18n.js', async () => {
	const fs = await import('node:fs');
	const path = await import('node:path');
	const yaml = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	const locale = yaml.load(fs.readFileSync(path.resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8'));
	return { i18n: new I18n(locale as any) };
});

vi.mock('@/pages/settings/index.vue', () => ({
	__esModule: true,
	default: defineComponent({ template: '<h1>旧設定の見出し</h1>' }),
}));

vi.mock('./index.vue', () => ({
	__esModule: true,
	default: defineComponent({
		inject: ['openSettingsHub'],
		emits: ['openLegacy'],
		template: '<button type="button" data-open-legacy @click="$emit(\'openLegacy\')">旧設定へ</button><button v-if="openSettingsHub" type="button" data-open-hub @click="openSettingsHub">新しい設定画面へ</button>',
	}),
}));

import SettingsGateway from './gateway.vue';
import shellSource from './index.vue?raw';

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];

async function settle(): Promise<void> {
	await Promise.resolve();
	await vi.dynamicImportSettled();
	await nextTick();
	await Promise.resolve();
	await nextTick();
}

afterEach(() => {
	for (const item of mounted.splice(0)) {
		item.app.unmount();
		item.container.remove();
	}
	window.document.querySelectorAll('[aria-label="新しい設定画面に戻る"]').forEach(element => element.remove());
	vi.restoreAllMocks();
	state.admin = false;
	window.localStorage.removeItem('settingsHub');
});

describe('settings redesign gateway', () => {
	test('new/old mode switch gives screen readers a focused labelled context region', async () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
			callback(0);
			return 1;
		});
		const app = createApp(SettingsGateway);
		const container = window.document.createElement('div');
		window.document.body.append(container);
		app.mount(container);
		mounted.push({ app, container });
		await settle();

		const redesigned = container.querySelector<HTMLElement>('[role="region"][aria-label="新しい設定"]');
		expect(redesigned).not.toBeNull();
		container.querySelector<HTMLButtonElement>('[data-open-legacy]')?.click();
		await settle();
		const legacy = container.querySelector<HTMLElement>('[role="region"][aria-label="旧設定"]');
		expect(legacy).not.toBeNull();
		expect(window.document.activeElement).toBe(legacy);

		window.document.querySelector<HTMLButtonElement>('[aria-label="新しい設定画面に戻る"]')?.click();
		await settle();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="新しい設定"]'));
	});
});

describe('新しい設定画面への門', () => {
	async function mount(): Promise<HTMLElement> {
		const app = createApp(SettingsGateway);
		const container = window.document.createElement('div');
		window.document.body.append(container);
		app.mount(container);
		mounted.push({ app, container });
		await settle();
		return container;
	}

	// この 2 つは、新しい画面を読み込む試しより前に置く
	test('管理者でない人は、有効にしてあっても今の画面のままで、新しい画面を読み込まない', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(container.querySelector('[data-open-previous]')).toBeNull();
		expect(state.hubLoaded).toBe(false);
		// 切り替える手段も渡さない
		expect(container.querySelector('[data-open-hub]')).toBeNull();
	});

	test.each([null, 'false', '1'])('管理者でも、値が %s なら今の画面', async value => {
		state.admin = true;
		if (value != null) window.localStorage.setItem('settingsHub', value);
		const container = await mount();
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(state.hubLoaded).toBe(false);
	});

	test('管理者が切り替えると値を残して新しい画面になり、「以前の設定画面」で値が消えて今の画面に戻る', async () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
			callback(0);
			return 1;
		});
		state.admin = true;
		const container = await mount();
		container.querySelector<HTMLButtonElement>('[data-open-hub]')!.click();
		expect(window.localStorage.getItem('settingsHub')).toBe('true');
		await settle();
		expect(container.querySelector('[data-open-legacy]')).toBeNull();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="設定"]'));

		container.querySelector<HTMLButtonElement>('[data-open-previous]')!.click();
		expect(window.localStorage.getItem('settingsHub')).toBeNull();
		await settle();
		expect(container.querySelector('[data-open-previous]')).toBeNull();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="新しい設定"]'));
	});

	test('管理者で有効なら、初めから新しい画面', async () => {
		state.admin = true;
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
		expect(container.querySelector('[data-open-legacy]')).toBeNull();
	});

	test('今の画面の切り替えるボタンは、切り替える手段を渡されたときだけ出す', () => {
		expect(shellSource).toMatch(/<button v-if="openSettingsHub != null"[^>]*@click="requestOpenHub">/);
		expect(shellSource).toContain("inject<(() => void) | null>('openSettingsHub', null)");
	});
});
