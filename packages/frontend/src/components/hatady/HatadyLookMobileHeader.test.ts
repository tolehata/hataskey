/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import HatadyLookMobileHeader from '@/components/hatady/HatadyLookMobileHeader.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount(initial: Partial<{ current: string; staff: boolean; avatarUrl: string | null; unread: number; createLabel: string }> = {}) {
	const actions = window.document.createElement('div');
	const row2 = window.document.createElement('div');
	window.document.body.append(actions, row2);
	const props = reactive({ actionsTarget: actions as HTMLElement | null, row2Target: row2 as HTMLElement | null, current: 'home', staff: false, avatarUrl: null as string | null, initial: 'あ', unread: 0, createLabel: '活動を記録', ...initial });
	const events = { search: vi.fn(), menu: vi.fn(), settings: vi.fn(), profile: vi.fn(), tab: vi.fn(), notifications: vi.fn(), create: vi.fn() };
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatadyLookMobileHeader, { ...props, onSearch: events.search, onMenu: events.menu, onSettings: events.settings, onProfile: events.profile, onTab: events.tab, onNotifications: events.notifications, onCreate: events.create }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); actions.remove(); row2.remove(); };
	return { actions, row2, props, events };
}

const labels = (scope: Element, selector = 'button') => Array.from(scope.querySelectorAll(selector), item => item.getAttribute('aria-label'));

// 旗鯖fork(2026-11-27 段階8g): スマホの Hatady の見出し（キャンバス HatadyMobile）。1段目の右と2段目を、シェルの置き場に差し込む
describe('スマホの Hatady の見出し', () => {
	test('1段目の右は 横断検索・設定・じぶん（モデレーターは設定の代わりに「…」のメニュー）', async () => {
		const { actions, props } = mount();
		await nextTick();
		expect(labels(actions)).toEqual(['横断検索', '設定', 'じぶん']);
		props.staff = true;
		await nextTick();
		expect(labels(actions)).toEqual(['横断検索', 'メニュー', 'じぶん']);
		expect(actions.querySelector('button[aria-label="メニュー"]')?.getAttribute('aria-haspopup')).toBe('menu');
	});

	test('じぶんは自分のアイコン。無ければ頭文字', async () => {
		const { actions, props } = mount();
		await nextTick();
		const me = () => actions.querySelector<HTMLElement>('button[aria-label="じぶん"]')!;
		expect(me().querySelector('img')).toBeNull();
		expect(me().textContent?.trim()).toBe('あ');
		props.avatarUrl = 'https://example.test/a.png';
		await nextTick();
		expect(me().querySelector('img')?.getAttribute('src')).toBe('https://example.test/a.png');
	});

	test('2段目は 記録・コレクション・タイムライン の3タブ（選んだタブだけ名前）と、通知・＋', async () => {
		const { row2, props } = mount();
		await nextTick();
		const tablist = row2.querySelector('[role="tablist"]')!;
		expect(labels(tablist, '[role="tab"]')).toEqual(['記録', 'コレクション', 'タイムライン']);
		const selected = () => labels(tablist, '[role="tab"][aria-selected="true"]');
		expect(selected()).toEqual(['記録']);
		expect(Array.from(tablist.querySelectorAll('[data-on="true"]'), item => item.textContent?.trim())).toEqual(['記録']);
		expect(tablist.querySelectorAll('[data-on="false"]')).toHaveLength(2);
		// タイムライン＝今の「記録」（records）
		props.current = 'records';
		await nextTick();
		expect(selected()).toEqual(['タイムライン']);
		props.current = 'collection';
		await nextTick();
		expect(selected()).toEqual(['コレクション']);
		expect(labels(row2, ':scope > div > button')).toEqual(['通知', '活動を記録']);
	});

	test('タブを押すと画面のタブの名前（home・collection・records）で知らせる', async () => {
		const { row2, events } = mount();
		await nextTick();
		for (const [label, value] of [['コレクション', 'collection'], ['タイムライン', 'records'], ['記録', 'home']]) {
			row2.querySelector<HTMLButtonElement>(`[role="tab"][aria-label="${label}"]`)!.click();
			expect(events.tab).toHaveBeenLastCalledWith(value);
		}
	});

	test('通知は未読の数を出し、＋の名前は画面に合わせる（コレクションでは作品を登録）。押すと知らせる', async () => {
		const { row2, actions, props, events } = mount({ unread: 3 });
		await nextTick();
		const bell = () => row2.querySelector<HTMLButtonElement>('[data-dy-mobile="notifications"]')!;
		expect(bell().getAttribute('aria-label')).toBe('通知（未読3件）');
		expect(bell().textContent?.trim()).toBe('3');
		props.unread = 0;
		props.createLabel = '作品を登録';
		await nextTick();
		expect(bell().getAttribute('aria-label')).toBe('通知');
		expect(bell().textContent?.trim()).toBe('');
		const create = row2.querySelector<HTMLButtonElement>('[data-dy-mobile="create"]')!;
		expect(create.getAttribute('aria-label')).toBe('作品を登録');
		bell().click();
		create.click();
		actions.querySelector<HTMLButtonElement>('[aria-label="横断検索"]')!.click();
		actions.querySelector<HTMLButtonElement>('[aria-label="設定"]')!.click();
		actions.querySelector<HTMLButtonElement>('[aria-label="じぶん"]')!.click();
		expect([events.notifications, events.create, events.search, events.settings, events.profile].map(fn => fn.mock.calls.length)).toEqual([1, 1, 1, 1, 1]);
		expect(events.create.mock.calls[0][0]).toBeInstanceOf(MouseEvent);
	});

	test('置き場が無いときは何も出さない', async () => {
		const { actions, row2, props } = mount();
		props.actionsTarget = null;
		props.row2Target = null;
		await nextTick();
		expect(actions.children).toHaveLength(0);
		expect(row2.children).toHaveLength(0);
	});
});
