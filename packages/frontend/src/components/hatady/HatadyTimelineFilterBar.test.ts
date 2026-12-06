/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { r: { animation: ref(true) }, s: { animation: true } } };
});
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => ({ i18n: { ts: { _hata: { _hatady: { _page: { myRecords: '自分の記録', everyone: 'みんな' }, _home: { tabFollowing: 'フォロー中', filterAll: 'すべて' } } } } } }))().i18n));
vi.mock('@/utility/hatady-ui.js', () => ({ HATADY_ACTIVITY_CHOICES: [{ value: 'study', label: '勉強・読書', icon: 'ti ti-book' }, { value: 'movie', label: '映画', icon: 'ti ti-movie' }] }));

import HatadyTimelineFilterBar from '@/components/hatady/HatadyTimelineFilterBar.vue';
import { createHatadyTimelineFilter } from '@/utility/hatady-timeline-filter.js';

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];
afterEach(() => { for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); } });

function mount(props: Record<string, unknown> = {}) {
	const filter = createHatadyTimelineFilter();
	const refresh = vi.fn();
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(HatadyTimelineFilterBar, { filter, variant: 'uis', onRefresh: refresh, ...props }) });
	app.mount(container);
	mounted.push({ app, container });
	return { container, filter, refresh };
}

const button = (root: HTMLElement, label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

// 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUIS* / UI*)
describe('Hatady タイムラインの絞り込みの2段目', () => {
	test('範囲：選んだところへピルが滑り、絞り込みが変わる', async () => {
		const { container, filter } = mount();
		const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="記録の範囲"] [role="radio"]')];
		expect(radios.map(radio => radio.getAttribute('aria-label'))).toEqual(['自分の記録', 'みんな', 'フォロー中']);
		expect(radios[1].getAttribute('aria-checked')).toBe('true');
		radios[2].click();
		await nextTick();
		expect(filter.scope).toBe('following');
		expect(radios[2].getAttribute('aria-checked')).toBe('true');
		expect(container.querySelector<HTMLElement>('[role="radiogroup"] > span')!.style.transform).toBe('translateX(200%)');
	});

	test('スマホは短い名前（自分・みんな・フォロー）、種類のボタンは札の絵だけ', () => {
		const { container } = mount({ labels: 'short' });
		expect([...container.querySelectorAll('[role="radio"] span')].map(span => span.textContent)).toEqual(['自分', 'みんな', 'フォロー']);
		// 幅が足りず名前が切れるので、スマホでは範囲の札の絵を出さない
		expect(container.querySelectorAll('[role="radio"] i')).toHaveLength(0);
		expect(button(container, '活動の種類：すべて').textContent?.trim()).toBe('');
	});

	test('活動の種類：札の一覧から選ぶと閉じて変わる', async () => {
		const { container, filter } = mount();
		button(container, '活動の種類：すべて').click();
		await nextTick();
		const dialog = container.querySelector('[role="dialog"][aria-label="活動の種類"]')!;
		const chips = [...dialog.querySelectorAll<HTMLButtonElement>('button')];
		expect(chips.map(chip => chip.textContent?.trim())).toEqual(['すべて', '勉強・読書', '映画']);
		chips[2].click();
		await nextTick();
		expect(filter.kind).toBe('movie');
		expect(container.querySelector('[role="dialog"]')).toBeNull();
		expect(button(container, '活動の種類：映画').hasAttribute('data-on')).toBe(true);
	});

	test('期間：今日・今週・今月、日付の指定（開始が終了より後なら押せない）', async () => {
		const { container, filter } = mount();
		button(container, '期間：すべての期間').click();
		await nextTick();
		let dialog = container.querySelector('[role="dialog"][aria-label="期間"]')!;
		[...dialog.querySelectorAll<HTMLButtonElement>('button')].find(chip => chip.textContent?.trim() === '今週')!.click();
		await nextTick();
		expect(filter.period).toEqual({ preset: 'week' });
		button(container, '期間：今週').click();
		await nextTick();
		dialog = container.querySelector('[role="dialog"][aria-label="期間"]')!;
		const [since, until] = [...dialog.querySelectorAll<HTMLInputElement>('input[type="date"]')];
		const apply = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(chip => chip.textContent?.trim() === 'この期間で見る')!;
		since.value = '2026-11-10'; since.dispatchEvent(new Event('input'));
		until.value = '2026-11-01'; until.dispatchEvent(new Event('input'));
		await nextTick();
		expect(apply.disabled).toBe(true);
		until.value = '2026-11-12'; until.dispatchEvent(new Event('input'));
		await nextTick();
		apply.click();
		await nextTick();
		expect(filter.period).toEqual({ preset: 'custom', since: '2026-11-10', until: '2026-11-12' });
		expect(button(container, '期間：11月10日〜11月12日').hasAttribute('data-on')).toBe(true);
	});

	// 旗鯖fork(2026-11-26 利用者の指摘): 帯の Hatady の名前と説明の行は要らない
	test('UI S の PC の帯は絞り込みと更新のボタンだけ（Hatady の名前・説明は出さない）。窓の外を押すと閉じる', async () => {
		const { container, refresh } = mount({ layout: 'band', refresh: true });
		expect(container.textContent).not.toContain('Hatady');
		expect(container.textContent).not.toContain('学習・読書・映画・ゲーム');
		expect(container.querySelector('[data-hatady-filter-bar]')?.firstElementChild?.getAttribute('role')).toBe('toolbar');
		button(container, 'タイムラインを更新').click();
		expect(refresh).toHaveBeenCalledTimes(1);
		button(container, '期間：すべての期間').click();
		await nextTick();
		expect(container.querySelector('[role="dialog"]')).not.toBeNull();
		window.document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await nextTick();
		expect(container.querySelector('[role="dialog"]')).toBeNull();
	});
});
