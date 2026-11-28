/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApiGet: api.get, misskeyApi: vi.fn() }));

import HataskHomeOnlineUsers from '@/components/hatask/HataskHomeOnlineUsers.vue';
import HataskHomeWidgets from '@/components/hatask/HataskHomeWidgets.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; api.get.mockReset(); });

async function settle() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

function mount(render: () => ReturnType<typeof h>, setup?: (app: ReturnType<typeof createApp>) => void) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render });
	setup?.(app);
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return target;
}

// 旗鯖fork(2026-11-26 利用者の指摘・裁定「人数を大きく見せる札にする」)
describe('統合ホームのオンラインユーザーの札', () => {
	test('読み込むまでは「–」、届いたら大きな数字と「人がオンライン」。読み上げは「3人がオンライン」', async () => {
		let resolve!: (value: { count: number }) => void;
		api.get.mockReturnValueOnce(new Promise(r => { resolve = r; }));
		const target = mount(() => h(HataskHomeOnlineUsers));
		await settle();
		expect(api.get).toHaveBeenCalledWith('get-online-users-count');
		expect(target.querySelector('[data-online-count]')?.textContent).toBe('–');
		resolve({ count: 3 });
		await settle();
		const status = target.querySelector('[role="status"]')!;
		expect(target.querySelector('[data-online-count]')?.textContent).toBe('3');
		expect(status.textContent).toBe('3人がオンライン');
		expect(status.getAttribute('aria-label')).toBe('3人がオンライン');
	});

	test('ホームのウィジェットの入れ物は、onlineUsers だけこの札にし、ほかは本体のウィジェットのまま', async () => {
		api.get.mockResolvedValue({ count: 12 });
		const target = mount(
			() => h(HataskHomeWidgets, { layout: { hidden: [], columns: [], widgets: ['onlineUsers', 'rss'], widgetData: {}, darkSync: true } as never }),
			app => {
				app.component('widget-rss', { render: () => h('div', { 'data-stub': 'rss' }) });
				app.component('widget-onlineUsers', { render: () => h('div', { 'data-stub': 'onlineUsers' }) });
			},
		);
		await settle();
		expect(target.querySelector('[data-widget="onlineUsers"] [data-home-online-users]')).not.toBeNull();
		expect(target.querySelector('[data-stub="onlineUsers"]')).toBeNull();
		expect(target.querySelector('[data-widget="rss"] [data-stub="rss"]')).not.toBeNull();
		expect(target.querySelector('[data-online-count]')?.textContent).toBe('12');
	});

	// 旗鯖fork(2026-11-27 利用者の指摘「拡大率が低いとカラムが縦にすんごく伸びる」): 広い列ではウィジェットが横に2つ並び、
	// グリッドの同じ行の高さ（隣の RSS）まで札の枠が伸びていた。札があるときは1列に積む
	test('オンライン人数の札があるときは入れ物を1列に積む（隣のウィジェットの高さまで伸ばさない）。札が無ければ今までどおり', async () => {
		api.get.mockResolvedValue({ count: 1 });
		const stubs = (app: ReturnType<typeof createApp>) => {
			app.component('widget-rss', { render: () => h('div') });
			app.component('widget-clock', { render: () => h('div') });
		};
		const withTile = mount(() => h(HataskHomeWidgets, { layout: { hidden: [], columns: [], widgets: ['onlineUsers', 'rss'], widgetData: {}, darkSync: true } as never }), stubs);
		await settle();
		expect(withTile.querySelector('[data-home-widgets]')?.hasAttribute('data-tile')).toBe(true);
		cleanup?.();
		const withoutTile = mount(() => h(HataskHomeWidgets, { layout: { hidden: [], columns: [], widgets: ['clock', 'rss'], widgetData: {}, darkSync: true } as never }), stubs);
		await settle();
		expect(withoutTile.querySelector('[data-home-widgets]')?.hasAttribute('data-tile')).toBe(false);
		const source = readFileSync(resolve(process.cwd(), 'src/components/hatask/HataskHomeWidgets.vue'), 'utf8');
		expect(source).toMatch(/\.root\[data-tile\] \{ grid-template-columns: minmax\(0, 1fr\); \}/);
	});
});
