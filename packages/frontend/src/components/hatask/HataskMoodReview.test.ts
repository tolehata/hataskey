/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskMoodReview from './HataskMoodReview.vue';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';
import { periodStart, shiftPeriod, summarizeMoods } from '@/utility/hatask-mood-review.js';

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const ts = load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: Record<string, Record<string, string>> } };
	const format = (dict: Record<string, string>) => Object.fromEntries(Object.entries(dict).map(([key, value]) => {
		const interpolate = (args: Record<string, string>) => value.replace(/\{(\w+)\}/gu, (_, name: string) => args[name]);
		return [key, interpolate];
	}));
	return { i18n: { ts, tsx: { _hata: { _hatask: { _moodReview: format(ts._hata._hatask._moodReview) } } } } };
});
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('./HataskMoodTrend.vue', () => ({ default: { render: () => h('div') } }));

const date = '2026-11-01';

function row(id: number, time: string, level: number, tags?: string[]): HataskJournalEntry {
	return { id: String(id), date, time, level, tags };
}

const rows = [
	row(1, '05:59', 2, ['work', 'work', 'sleep']), row(2, '6:00', 3, ['work', 'health']),
	row(3, '10:59', 4, ['work']), row(4, '11:00', 5, ['work']), row(5, '17:00', 3, ['work']),
	row(6, '22:00', 2), row(7, 'unknown', 1),
];
const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function mountReview(props: InstanceType<typeof HataskMoodReview>['$props']) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(HataskMoodReview, { ...props }) });
	app.mount(container);
	cleanups.push(() => { app.unmount(); container.remove(); });
	return container;
}

describe('きもちのふりかえり', () => {
	test('旧記録・重複タグ・時間帯境界を集計し、タグ付き全体には各記録を一度数える', () => {
		const stats = summarizeMoods(rows, [row(8, '11:00', 5, ['work'])]);
		expect(stats.slots.map(slot => slot.total)).toEqual([2, 1, 1, 2]);
		expect(stats.baseline.total).toBe(5);
		expect(stats.tags.map(group => group.dist.total)).toEqual([5, 1, 1]);
		expect(stats.untagged).toBe(2);
		expect(stats.tags[0].change).toBe(4);
		expect(stats.total.counts).toEqual([1, 2, 2, 1, 1]);
		expect(stats.swings).toEqual([0, 0, 0, 1]);
		expect(stats.heat[0].map(cell => cell.total)).toEqual([2, 1, 1, 2]);
	});

	test('年をまたぐ週と閏年の月を暦にそろえる', () => {
		expect(periodStart('2023-01-01', 'week', 'mon')).toBe('2022-12-26');
		expect(periodStart('2023-01-01', 'week', 'sun')).toBe('2023-01-01');
		expect(shiftPeriod(periodStart('2024-02-29', 'month', 'mon'), 'month', 1)).toBe('2024-03-01');
		expect(shiftPeriod('2025-01-01', 'year', -1)).toBe('2024-01-01');
	});

	test('ペイン幅でまとめの位置を切り替え、狭幅の気づきリンクは移動先にフォーカスする', async () => {
		let resize: ((width: number) => void) | undefined;
		vi.stubGlobal('ResizeObserver', class {
			constructor(private readonly callback: (entries: { contentRect: { width: number } }[]) => void) {}
			observe(element: HTMLElement) {
				if (element.classList.contains('review')) resize = width => this.callback([{ contentRect: { width } }]);
			}
			disconnect = vi.fn();
		});
		const entries = Array.from({ length: 10 }, (_, i) => row(i, i < 5 ? '18:00' : '09:00', i < 5 ? 5 : 2));
		const container = mountReview({ entries, today: date, showScores: false, weekStart: 'mon' });
		cleanups.push(() => vi.unstubAllGlobals());
		if (!resize) throw new Error('Resize observer did not attach');
		const summaryTab = container.querySelector<HTMLButtonElement>('[data-view="summary"]')!;
		summaryTab.focus();
		expect(window.document.activeElement).toBe(summaryTab);
		resize(820);
		await nextTick();
		expect(window.document.activeElement).toBe(container.querySelector('[data-view="trend"]'));
		expect(container.querySelector('.summary')).not.toBeNull();
		expect(container.querySelector('.panel')?.getAttribute('aria-label')).toBe('推移');
		expect(container.querySelectorAll('.views button')).toHaveLength(3);
		resize(320);
		await nextTick();
		expect(container.querySelector('.panel')).toBeNull();
		expect(container.querySelectorAll('.views button')).toHaveLength(4);
		const link = container.querySelector<HTMLButtonElement>('.observations button');
		if (!link) throw new Error('Missing time-of-day observation');
		link.click();
		await nextTick();
		await nextTick();
		expect(container.querySelector('.summary')).toBeNull();
		expect(window.document.activeElement).toBe(container.querySelector('[data-view="when"]'));
	});

	test('5件の境界・スコア設定・空期間の記録導線を実データで切り替える', async () => {
		const onRecord = vi.fn();
		const props = reactive({ entries: rows, showScores: true, today: date, weekStart: 'mon' as const, onRecord });
		const container = mountReview(props);
		const click = async (label: string) => {
			const control = [...container.querySelectorAll('button')].find(button => button.textContent.trim() === label || button.getAttribute('aria-label') === label);
			if (!control) throw new Error('Missing control ' + label);
			control.click();
			await nextTick();
		};
		expect(container.querySelector('[data-mood-average]')?.textContent).toContain('2.9');
		props.entries = Array.from({ length: 6 }, (_, index) => row(index, '12:00', index % 2 ? 5 : 1));
		await nextTick();
		expect(container.querySelector('[data-mood-average]')?.textContent).toContain('3.0');
		expect(container.querySelector('[data-mood-average]')?.textContent).not.toContain('おだやか');
		props.entries = rows;
		await nextTick();
		await click('タグ');
		expect(container.textContent).toContain('タグなし · 2件');
		expect(container.textContent).toContain('差は小さめ');
		expect(container.textContent).toContain('データ不足');
		props.showScores = false;
		await nextTick();
		expect(container.textContent).not.toContain('差は小さめ');
		await click('いつ');
		const timeSelect = container.querySelector<HTMLSelectElement>('.timeSelect select');
		if (!timeSelect) throw new Error('Missing time analysis selector');
		timeSelect.value = 'heat';
		timeSelect.dispatchEvent(new Event('change'));
		await nextTick();
		expect(container.querySelectorAll('td[data-sparse="true"]')).toHaveLength(28);
		props.entries = [...rows, row(8, '08:00', 3)];
		await nextTick();
		expect(container.querySelectorAll('td[data-sparse="false"]')).toHaveLength(1);
		await click('まとめ');
		expect(container.querySelector('[data-mood-average]')).toBeNull();
		props.today = '2027-02-01';
		await nextTick();
		await click('きもちを記録する');
		expect(onRecord).toHaveBeenCalledOnce();
	});

	test('保存した月から開き、連打しても一枚の選択背景と分析内容が最後のタブにそろう', async () => {
		const props = reactive({ entries: rows, today: '2026-12-12', initialDate: date, showScores: true, weekStart: 'mon' as const, motion: true });
		const container = mountReview(props);
		expect(container.querySelector('.range strong')?.textContent).toContain('11月');
		const nav = container.querySelector<HTMLElement>('.views')!;
		const indicator = nav.querySelector<HTMLElement>('.tabIndicator')!;
		const buttons = [...nav.querySelectorAll('button')];
		buttons.forEach((button, index) => {
			Object.defineProperties(button, {
				offsetLeft: { value: 4 + index * 90 },
				offsetTop: { value: 4 },
				offsetHeight: { value: 44 },
				offsetWidth: { value: 87 },
			});
		});
		for (const index of [3, 1, 2]) buttons[index].click();
		await vi.waitFor(() => expect(indicator.style.transform).toBe('translate(184px, 4px)'));
		expect(nav.querySelector('.tabIndicator')).toBe(indicator);
		expect(nav.querySelector('[aria-pressed="true"]')).toBe(buttons[2]);
		expect(container.querySelector('.panel')?.getAttribute('aria-label')).toBe('いつ');
		props.motion = false;
		buttons[0].click();
		await vi.waitFor(() => expect(indicator.style.transform).toBe('translate(4px, 4px)'));
		expect(container.querySelector('.review')?.getAttribute('data-motion')).toBe('false');
		expect(container.querySelector('.summary')).not.toBeNull();
	});
});
