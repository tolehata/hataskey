/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { App, Component } from 'vue';

// 案内を開く係と HataFeed のプロジェクトの部品は、アプリの物をそのまま使う。ここでは代役にして、板が正しく呼ぶかを見る
const mocks = vi.hoisted(() => ({
	hatask: vi.fn(async () => () => {}),
	hatady: vi.fn(async () => () => {}),
	hatafeed: vi.fn(async () => () => {}),
	popup: vi.fn(),
}));
vi.mock('@/utility/hatask-tutorial-launcher.js', () => ({ showHataskTutorial: mocks.hatask }));
vi.mock('@/utility/hatady-tutorial-launcher.js', () => ({ showHatadyTutorial: mocks.hatady }));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: mocks.hatafeed }));
vi.mock('@/utility/hatafeed-emoji-portal.js', () => ({ canManageEmoji: () => false }));
vi.mock('@/i.js', () => ({ iAmModerator: true, $i: { id: 'me' } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup }));
vi.mock('@/components/HataFeedProjectSettings.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: { headless: Boolean }, emits: ['changed'], setup: props => () => h('div', { 'data-product': 'hatafeed-projects', 'data-headless': String(props.headless) }) }) };
});
vi.mock('@/components/hatafeed-ui.css', () => ({}));
vi.mock('@/components/hatady-ui.css', () => ({}));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});

let app: App | undefined;
let root: HTMLElement;

async function mount(component: Component): Promise<void> {
	root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp(defineComponent({ setup: () => () => h(component) }));
	app.mount(root);
	for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); }
}

afterEach(() => {
	app?.unmount();
	app = undefined;
	root.remove();
	for (const mock of Object.values(mocks)) mock.mockClear();
});

const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('button')];

describe('使い方と更新情報', () => {
	test.each([
		['Hatask', './HataskTutorialsPanel.vue', 'hatask'],
		['Hatady', './HatadyTutorialsPanel.vue', 'hatady'],
		['HataFeed', './HataFeedTutorialsPanel.vue', 'hatafeed'],
	] as const)('%s の板から、使い方と新しいところを見直せる', async (_name, path, launcher) => {
		await mount((await import(/* @vite-ignore */ path)).default);
		expect(buttons()).toHaveLength(2);
		buttons()[0].click();
		await nextTick();
		buttons()[1].click();
		await nextTick();
		const calls = mocks[launcher].mock.calls as unknown as [Record<string, unknown>][];
		expect(calls.map(([options]) => [options.replay, options.kind])).toEqual([[true, 'initial'], [true, 'update']]);
		// 押したボタンから開き、板が開いている間だけ出す
		expect(calls[0][0].anchorElement).toBe(buttons()[0]);
		expect((calls[0][0].isActive as () => boolean)()).toBe(true);
		app!.unmount();
		app = undefined;
		expect((calls[0][0].isActive as () => boolean)()).toBe(false);
	});

	test('HataFeed の案内には、スタッフかどうかを渡す', async () => {
		await mount((await import('./HataFeedTutorialsPanel.vue')).default);
		buttons()[0].click();
		await nextTick();
		expect(mocks.hatafeed.mock.calls[0]).toEqual([expect.objectContaining({ isStaff: true, canManage: false })]);
	});
});

describe('HataFeed のプロジェクト', () => {
	test('project panel renders the product component', async () => {
		await mount((await import('./HataFeedProjectPanel.vue')).default);
		expect(root.querySelector('[data-product="hatafeed-projects"]')).not.toBeNull();
		// HataFeed の部品の色は、HataFeed の見た目の入れ物の中で決まる
		expect(root.querySelector('.hatafeed-scope [data-product="hatafeed-projects"]')).not.toBeNull();
		// 設定画面のテーマの色（--hl-*）から部品の色を作る。hataskey は --MI_THEME-* と互いに参照し合い、色が空になる
		expect(root.querySelector('.hatafeed-scope')!.getAttribute('data-hatady-theme')).toBe('look');
		// 板の名前が見出しになるので、部品の見出しと上の仕切りは出さない
		expect(root.querySelector('[data-product="hatafeed-projects"]')!.getAttribute('data-headless')).toBe('true');
	});
});
