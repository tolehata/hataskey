/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import type { Locale } from '../../../../../locales/index.js';
import Hk3RightPane from './Hk3RightPane.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: false }, r: { animation: ref(false), hataskeyUi3RightPaneBackground: ref(false) } } };
});
vi.mock('@/store.js', async () => ({ store: { r: { darkMode: (await import('vue')).ref(false) } } }));
vi.mock('@/router.js', async () => ({ mainRouter: { currentRoute: (await import('vue')).ref({ path: '/' }), pushByPath: vi.fn() } }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({})) }));
vi.mock('@/utility/hatask-planner-api.js', () => ({ createHataskPlannerApiStoragePort: () => ({ refresh: vi.fn(async () => {}), read: vi.fn(async () => null), write: vi.fn() }) }));
vi.mock('@/ui/_common_/widgets.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataskEmoji.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/hatask/HataskFlowerImage.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataAppLogo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataAppWordmark.vue', () => ({ default: { render: () => null } }));

let root: HTMLElement;
let app: ReturnType<typeof createApp>;
const collapsed = ref(false);
const label = (action: string) => `${i18n.ts.widgets}: ${action}`;
const toggle = () => root.querySelector<HTMLButtonElement>(`[aria-label^="${i18n.ts.widgets}: "]`);

async function mount(props: Record<string, unknown>) {
	app = createApp(() => h(Hk3RightPane, { ...props, collapsed: collapsed.value, onToggleCollapse: () => { collapsed.value = !collapsed.value; } }));
	app.component('MkA', () => h('a'));
	app.component('MkLoading', () => h('span'));
	app.mount(root);
	await nextTick();
}

beforeEach(() => {
	collapsed.value = false;
	root = window.document.createElement('div');
	window.document.body.append(root);
});
afterEach(() => {
	app.unmount();
	root.remove();
});

describe('右ペインの開閉', () => {
	it('ボタンは中身の後ろに1つだけ置き、閉じても同じボタンで開ける', async () => {
		await mount({ collapsible: true });
		const button = toggle()!;
		const inner = window.document.getElementById(button.getAttribute('aria-controls')!)!;
		expect(inner.querySelector('[role=tablist]')).not.toBeNull();
		expect(inner.nextElementSibling).toBe(button);
		expect(button.getAttribute('aria-label')).toBe(label(i18n.ts.hide));
		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(inner.hasAttribute('inert')).toBe(false);
		button.focus();
		button.click();
		await nextTick();
		expect(toggle()).toBe(button);
		expect(window.document.activeElement).toBe(button);
		expect(button.getAttribute('aria-label')).toBe(label(i18n.ts.show));
		expect(button.getAttribute('aria-expanded')).toBe('false');
		expect(inner.hasAttribute('inert')).toBe(true);
		button.click();
		await nextTick();
		expect(inner.hasAttribute('inert')).toBe(false);
	});

	it('スマホの引き出しには開閉ボタンを出さず、中身を隠さない', async () => {
		collapsed.value = true;
		await mount({ collapsible: true, mobile: true });
		expect(toggle()).toBeNull();
		expect(root.querySelector('[inert] [role=tablist], [aria-hidden=true] section')).toBeNull();
	});
});

describe('食事・気分の読み込み', () => {
	it('使う key だけを頼む', async () => {
		vi.mocked(misskeyApi).mockClear();
		await mount({});
		await vi.waitFor(() => expect(misskeyApi).toHaveBeenCalled());
		// 花は registry の古い控えではなく、起動時からの同期から受け取る
		await vi.waitFor(() => expect(vi.mocked(misskeyApi).mock.calls.some(([endpoint]) => endpoint === 'i/registry/get-all')).toBe(true));
		expect(vi.mocked(misskeyApi).mock.calls.filter(([endpoint]) => endpoint !== 'hatask/flowers/state')).toEqual([
			['i/registry/get-all', { scope: ['client', 'hatask'], keys: ['meals', 'moods'] }],
		]);
	});
});
