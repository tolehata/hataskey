/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Component } from 'vue';

vi.mock('@/i.js', () => ({ $i: { id: 'me', policies: {} }, iAmAdmin: false, iAmModerator: false }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _uiC: { editStudio: 'UI C の並びを編集' } } } } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/pages/timeline.vue', () => ({ default: {} }));
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/_error_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/hata-side-studio.vue', () => ({ __esModule: true, default: { render: () => h('div', { id: 'studio' }) } }));
vi.mock('@/ui/chat/LayoutEditor.vue', () => ({ __esModule: true, default: { render: () => h('div', { id: 'ui-c-editor' }) } }));

async function open(ui: string) {
	const { setActiveUi } = await import('@/utility/active-ui.js');
	setActiveUi(ui);
	const { ROUTE_DEF } = await import('@/router.definition.js');
	const route = ROUTE_DEF.find(r => r.path === '/hata-side-studio') as unknown as { component: Component };
	const host = window.document.createElement('div');
	const app = createApp(route.component);
	app.mount(host);
	await vi.waitFor(() => expect(host.querySelector('#studio, #ui-c-editor')).not.toBeNull());
	const found = { studio: !!host.querySelector('#studio'), uiC: !!host.querySelector('#ui-c-editor') };
	app.unmount();
	return found;
}

beforeEach(() => { vi.resetModules(); });

describe('HataSideStudio の編集対象', () => {
	// 以前は UI S の見た目で通常の Hataskey UI の並びを保存し、UI C の左メニューは変わらなかった。
	test('UI C では UI C の左メニューを編集する', async () => {
		expect(await open('code')).toEqual({ studio: false, uiC: true });
	});

	test.each(['simple', 'hataskey3', 'virtual', 'default'])('%s では従来の編集画面を開く', async ui => {
		expect(await open(ui)).toEqual({ studio: true, uiC: false });
	});
});
