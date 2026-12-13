/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation: { value: false } } } }));
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature'], render(this: { feature: string }) { return h('i', { 'data-feature': this.feature }); } } }));
import HatagoesAppsView from './HatagoesAppsView.vue';
import { getHatagoesScreen } from '@/utility/hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function mountAppsView(hataskApps: readonly HatagoesCatalogEntry[], onOpen = vi.fn()) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatagoesAppsView, { hataskApps, hataskeyApps: [], motion: false, onOpen } as never) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	return target;
}

describe('Apps tiles', () => {
	test('a tile whose entry has badge new gets one NEW badge, and the others get none', async () => {
		const root = await mountAppsView([getHatagoesScreen('hatask.recap')!, getHatagoesScreen('hatask.todo')!]);
		const tiles = [...root.querySelectorAll<HTMLButtonElement>('button[title]')].filter(el => el.title === 'Recap' || el.title === 'ToDo');
		expect(tiles).toHaveLength(2);
		expect(root.querySelectorAll('[data-badge="new"]')).toHaveLength(1);
		expect(tiles[0].querySelector('[data-badge="new"]')?.textContent).toBe('NEW');
		expect(tiles[1].querySelector('[data-badge="new"]')).toBeNull();
		expect(tiles[1].hasAttribute('aria-label')).toBe(false);
	});

	// 札そのものは読み上げから外し、タイルの名前に「NEW」を足す（「NEW」だけが何のことか分からず読まれない）
	test('the badge is read with the tile name, and the tile uses the Recap feature icon', async () => {
		const onOpen = vi.fn();
		const root = await mountAppsView([getHatagoesScreen('hatask.recap')!], onOpen);
		const tile = root.querySelector<HTMLButtonElement>('button[title="Recap"]')!;
		expect(tile.getAttribute('aria-label')).toBe('Recap NEW');
		expect(tile.querySelector('[data-badge="new"]')?.getAttribute('aria-hidden')).toBe('true');
		expect(tile.querySelector('[data-feature="recap"]')).not.toBeNull();
		tile.click();
		expect(onOpen).toHaveBeenCalledWith('hatask.recap');
	});
});
