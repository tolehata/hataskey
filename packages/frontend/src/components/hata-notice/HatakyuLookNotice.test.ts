/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import HatakyuLookNotice from '@/components/hata-notice/HatakyuLookNotice.vue';

vi.mock('@/os.js', () => ({ claimZIndex: () => 3000000, toast: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/hatakyu-assets.js', () => ({ useHatakyuBranding: () => true }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false }, r: { animation: { value: false } } } }));
vi.mock('@/components/MkSeasonalTree.vue', () => ({ default: { render: () => h('div') } }));

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];
afterEach(() => {
	for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); }
	vi.useRealTimers();
});

function mount(date: Date, layout: 'dialog' | 'sheet' = 'dialog') {
	vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
	vi.setSystemTime(date);
	const apply = vi.fn(async () => undefined);
	const done = vi.fn();
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(HatakyuLookNotice, { layout, initial: 'yofukashi', apply, onDone: done }) });
	app.mount(container);
	mounted.push({ app, container });
	const radio = (index: number) => container.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[index];
	const confirm = container.querySelector<HTMLButtonElement>('button[aria-busy]')!;
	return { container, apply, done, radio, confirm };
}

describe('Hatask 新テーマの案内', () => {
	test('12月のおすすめから3組を見比べ、昼夜の選択を保って適用する', async () => {
		const { container, apply, done, radio, confirm } = mount(new Date(2026, 11, 21));
		expect(container.querySelector('[inert] [data-today-slide="greeting"][data-season-scene="holly"]')).not.toBeNull();
		radio(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		await nextTick();
		expect(window.document.activeElement).toBe(radio(2));
		expect(container.querySelector('[data-season-scene="shogatsu"]')).not.toBeNull();
		radio(0).click();
		await nextTick();
		expect(container.querySelector('[data-kyu="yofukashi"] img[data-kyu-art]')).not.toBeNull();
		radio(3).click();
		await nextTick();
		radio(1).click();
		await nextTick();
		radio(0).click();
		await nextTick();
		expect(container.querySelector('[data-kyu="rakugaki"]')).not.toBeNull();
		expect(apply).not.toHaveBeenCalled();
		confirm.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(apply).toHaveBeenCalledWith('rakugaki');
		expect(done).toHaveBeenCalledWith('rakugaki');
	});

	test('お正月のシートで保存に失敗しても閉じず、二重送信せずに再試行できる', async () => {
		const { container, apply, done, confirm } = mount(new Date(2027, 0, 1), 'sheet');
		expect(container.querySelector('[data-season-scene="shogatsu"]')).not.toBeNull();
		apply.mockRejectedValueOnce(new Error('offline'));
		confirm.click();
		confirm.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(apply).toHaveBeenCalledTimes(1);
		expect(container.querySelector('[role="alert"]')).not.toBeNull();
		expect(done).not.toHaveBeenCalled();
		confirm.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(done).toHaveBeenCalledWith('shogatsu');
	});

	test('おすすめ期間外はハタキュ。閉じても現在のテーマは変わらない', () => {
		const { container, apply, done } = mount(new Date(2027, 4, 1));
		expect(container.querySelector('[data-kyu="yofukashi"]')).not.toBeNull();
		container.querySelector<HTMLButtonElement>('[role="dialog"] > button')!.click();
		expect(done).toHaveBeenCalledWith('later');
		expect(apply).not.toHaveBeenCalled();
	});
});
