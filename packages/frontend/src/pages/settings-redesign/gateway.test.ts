/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DI } from '@/di.js';

const state = vi.hoisted(() => ({ admin: false, hubLoaded: false, confirm: vi.fn(async () => true) }));

vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));
// 新しい画面の道筋かの判定は hub-route.test.ts で試す。ここでは、外観のページだけを新しい道筋とみなす
vi.mock('@/pages/settings-hub/hub-route.js', () => ({ isNewSettingsPath: (path: string) => path.startsWith('/settings/look') }));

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
	window.document.querySelectorAll('[aria-label="以前の設定画面に戻る"]').forEach(element => element.remove());
	vi.restoreAllMocks();
	state.admin = false;
	state.hubLoaded = false;
	state.confirm.mockReset().mockResolvedValue(true);
	window.localStorage.removeItem('settingsHub');
	window.localStorage.removeItem('settingsPrevious');
});

describe('settings redesign gateway', () => {
	test('new/old mode switch gives screen readers a focused labelled context region', async () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
			callback(0);
			return 1;
		});
		window.localStorage.setItem('settingsPrevious', 'true');
		const app = createApp(SettingsGateway);
		const container = window.document.createElement('div');
		window.document.body.append(container);
		app.mount(container);
		mounted.push({ app, container });
		await settle();

		const redesigned = container.querySelector<HTMLElement>('[role="region"][aria-label="以前の設定画面"]');
		expect(redesigned).not.toBeNull();
		container.querySelector<HTMLButtonElement>('[data-open-legacy]')?.click();
		await settle();
		const legacy = container.querySelector<HTMLElement>('[role="region"][aria-label="旧設定"]');
		expect(legacy).not.toBeNull();
		expect(window.document.activeElement).toBe(legacy);

		window.document.querySelector<HTMLButtonElement>('[aria-label="以前の設定画面に戻る"]')?.click();
		await settle();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="以前の設定画面"]'));
	});
});

describe('the gate', () => {
	const routers: Array<{ path: string; listeners: Array<(ctx: { fullPath: string }) => void> }> = [];

	/** path を渡すと、その道筋にいるルーターを差し込む */
	async function mount(path?: string): Promise<HTMLElement> {
		const app = createApp(SettingsGateway);
		if (path != null) {
			const router = { path, listeners: [] as Array<(ctx: { fullPath: string }) => void> };
			routers.push(router);
			app.provide(DI.router, {
				getCurrentFullPath: () => router.path,
				useListener: (_event: string, listener: (ctx: { fullPath: string }) => void) => { router.listeners.push(listener); },
				replaceByPath: (next: string) => { router.path = next; },
			} as never);
		}
		const container = window.document.createElement('div');
		window.document.body.append(container);
		app.mount(container);
		mounted.push({ app, container });
		await settle();
		return container;
	}

	async function go(fullPath: string): Promise<void> {
		for (const router of routers) {
			router.path = fullPath;
			for (const listener of router.listeners) listener({ fullPath });
		}
		await settle();
	}

	afterEach(() => {
		routers.splice(0);
	});

	/** Vue は、要素を作ったのと同じミリ秒の click を捨てるので、少し間を空ける */
	async function press(button: HTMLButtonElement): Promise<void> {
		await new Promise(resolve => window.setTimeout(resolve, 3));
		button.click();
		await settle();
	}

	const switchButton = (container: HTMLElement) => [...container.querySelectorAll('button')].find(button => button.textContent!.trim() === '新しい設定画面に戻る');

	test.each([false, true])('管理者でなくても（%s）、印の無い端末は新しい画面', async admin => {
		state.admin = admin;
		const container = await mount();
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
		expect(container.querySelector('[data-open-legacy]')).toBeNull();
	});

	test('開発中に管理者が残した印があっても、新しい画面', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
	});

	test('「以前の設定画面」で印が付いて以前の画面になり、「新しい設定画面に戻る」で印が消える', async () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
			callback(0);
			return 1;
		});
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		container.querySelector<HTMLButtonElement>('[data-open-previous]')!.click();
		await settle();
		expect(window.localStorage.getItem('settingsPrevious')).toBe('true');
		expect(window.localStorage.getItem('settingsHub')).toBeNull();
		expect(container.querySelector('[data-open-previous]')).toBeNull();
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="以前の設定画面"]'));

		// 管理者でない人にも出る
		await press(switchButton(container)!);
		expect(window.localStorage.getItem('settingsPrevious')).toBeNull();
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
		expect(window.document.activeElement).toBe(container.querySelector('[role="region"][aria-label="設定"]'));
	});

	test('以前の画面を選んだ端末でも、新しい道筋は新しい画面で開き、トップに戻ると以前の画面', async () => {
		window.localStorage.setItem('settingsPrevious', 'true');
		const container = await mount('/settings/look/theme');
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
		await go('/settings');
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		await go('/settings/look/text');
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
		// 設定の外へ移っても描き直さない（隠れている画面）
		await go('/timeline');
		expect(container.querySelector('[data-open-previous]')).not.toBeNull();
	});

	test('以前の画面を選んだ端末で、まだ移していない道筋は以前の画面', async () => {
		window.localStorage.setItem('settingsPrevious', 'true');
		const container = await mount('/settings/deck');
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
	});

	test('書きかけを捨てないと答えたら、切り替えない', async () => {
		window.localStorage.setItem('settingsPrevious', 'true');
		state.confirm.mockResolvedValue(false);
		const container = await mount();
		await press(switchButton(container)!);
		expect(state.confirm).toHaveBeenCalledTimes(1);
		expect(window.localStorage.getItem('settingsPrevious')).toBe('true');
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(state.hubLoaded).toBe(false);
	});
});
