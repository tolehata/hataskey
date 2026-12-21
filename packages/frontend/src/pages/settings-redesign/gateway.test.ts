/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DI } from '@/di.js';

const state = vi.hoisted(() => ({ push: vi.fn(), admin: false, hubLoaded: false, confirm: vi.fn(async () => true) }));

vi.mock('@@/js/config.js', () => ({ url: 'https://example.test' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: state.push }) }));
vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));
vi.mock('@/pages/settings-hub/entry.vue', () => {
	const hub = defineComponent({
		template: '<div data-settings-hub>設定</div>',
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
	const { default: MkA } = await import('@/components/global/MkA.vue');
	const { default: SettingsHubSwitch } = await import('./SettingsHubSwitch.vue');
	return {
		__esModule: true,
		default: defineComponent({
			components: { SettingsHubSwitch, MkA },
			emits: ['openLegacy'],
			setup: () => ({ confirm: state.confirm }),
			template: '<button type="button" data-open-legacy @click="$emit(\'openLegacy\')">旧設定へ</button><SettingsHubSwitch :confirm="confirm"/><MkA to="/settings/profile?tab=edit#icon">プロフィール</MkA><MkA to="/hatask">Hatask</MkA>',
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
	state.push.mockClear();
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
		const app = createApp(SettingsGateway);
		app.provide(DI.router, { getCurrentFullPath: () => '/old/settings', useListener: vi.fn() } as never);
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
				pushByPath: (next: string) => { router.path = next; for (const listener of router.listeners) listener({ fullPath: next }); },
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
		expect(container.querySelector('[data-settings-hub]')).not.toBeNull();
		expect(container.querySelector('[data-open-legacy]')).toBeNull();
	});

	test('開発中に管理者が残した印があっても、新しい画面', async () => {
		window.localStorage.setItem('settingsHub', 'true');
		const container = await mount();
		expect(container.querySelector('[data-settings-hub]')).not.toBeNull();
	});

	test.each(['/settings', '/settings/deck', '/settings/look/theme'])('昔の選択が端末に残っていても %s は新しい画面', async path => {
		window.localStorage.setItem('settingsPrevious', 'true');
		const container = await mount(path);
		expect(container.querySelector('[data-settings-hub]')).not.toBeNull();
		expect(container.querySelector('[data-open-legacy]')).toBeNull();
		expect(switchButton(container)).toBeUndefined();
	});

	test.each(['/old/settings', '/old/settings/profile?tab=edit#icon'])('%s は以前の画面で開き、戻ると通常の設定になる', async path => {
		const container = await mount(path);
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(state.hubLoaded).toBe(false);
		await press(switchButton(container)!);
		expect(routers[0].path).toBe('/settings');
		expect(window.localStorage.getItem('settingsPrevious')).toBeNull();
		expect(container.querySelector('[data-settings-hub]')).not.toBeNull();
		await go('/old/settings');
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		await go('/settings');
		expect(container.querySelector('[data-settings-hub]')).not.toBeNull();
	});

	test('旧画面内のリンクとクリック先は /old を維持し、設定外のリンクには付けない', async () => {
		const container = await mount('/old/settings');
		const links = container.querySelectorAll('a');
		expect(links[0].getAttribute('href')).toBe('/old/settings/profile?tab=edit#icon');
		expect(links[1].getAttribute('href')).toBe('/hatask');
		await new Promise(resolve => window.setTimeout(resolve, 3));
		links[0].click();
		expect(state.push).toHaveBeenCalledWith('/old/settings/profile?tab=edit#icon', null);
	});

	test('書きかけを捨てないと答えたら、切り替えない', async () => {
		state.confirm.mockResolvedValue(false);
		const container = await mount('/old/settings');
		await press(switchButton(container)!);
		expect(state.confirm).toHaveBeenCalledTimes(1);
		expect(routers[0].path).toBe('/old/settings');
		expect(container.querySelector('[data-open-legacy]')).not.toBeNull();
		expect(state.hubLoaded).toBe(false);
	});
});
