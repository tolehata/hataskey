/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ admin: false, hubLoaded: false, confirm: vi.fn(async () => true) }));

vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));

vi.mock('@/pages/settings-hub/entry.vue', () => {
	const hub = defineComponent({
		emits: ['openPrevious'],
		template: '<button type="button" data-open-previous @click="$emit(\'openPrevious\')">以前の設定画面</button>',
	});
	return {
		__esModule: true,
		// 部品を取り出すのは、門が読み込んだときだけ。試しごとに数え直せるように、読み込みではなく取り出しを見る
		get default() {
			state.hubLoaded = true;
			return hub;
		},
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

vi.mock('./index.vue', async () => {
	const { default: SettingsHubSwitch } = await import('./SettingsHubSwitch.vue');
	return {
		__esModule: true,
		default: defineComponent({
			components: { SettingsHubSwitch },
			emits: ['openLegacy'],
			setup: () => ({ confirm: state.confirm }),
			template: '<button type="button" data-open-legacy @click="$emit(\'openLegacy\')">旧設定へ</button><SettingsHubSwitch :confirm="confirm"/>',
		}),
	};
});

import SettingsGateway from './gateway.vue';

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
	state.hubLoaded = false;
	state.confirm.mockReset().mockResolvedValue(true);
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

	/** Vue は、要素を作ったのと同じミリ秒の click を捨てるので、少し間を空ける */
	async function press(button: HTMLButtonElement): Promise<void> {
		await new Promise(resolve => window.setTimeout(resolve, 3));
		button.click();
		await settle();
	}

	const switchButton = (container: HTMLElement) => [...container.querySelectorAll('button')].find(button => button.textContent!.trim() === '新しい設定画面（開発中）');

	test('管理者でない人は、有効にしてあっても今の画面のままで、新しい画面を読み込まない', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(container.querySelector('[data-open-previous]')).toBeNull();
		expect(state.hubLoaded).toBe(false);
		expect(switchButton(container)).toBeUndefined();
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
		await press(switchButton(container)!);
		expect(window.localStorage.getItem('settingsHub')).toBe('true');
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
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

	test('書きかけを捨てないと答えたら、切り替えない', async () => {
		state.admin = true;
		state.confirm.mockResolvedValue(false);
		const container = await mount();
		await press(switchButton(container)!);
		expect(state.confirm).toHaveBeenCalledTimes(1);
		expect(window.localStorage.getItem('settingsHub')).toBeNull();
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(state.hubLoaded).toBe(false);
	});
});
