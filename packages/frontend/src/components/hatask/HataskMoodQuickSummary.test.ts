/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import HataskMoodQuickSummary from './HataskMoodQuickSummary.vue';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const ts = load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: Record<string, Record<string, string>> } };
	const messages = Object.fromEntries(['_journal', '_moodReview', '_moodTrend'].map(section => [section, new Proxy({}, {
		get: (_, key) => (args: Record<string, string | number>) =>
			ts._hata._hatask[section][String(key)].replace(/\{(\w+)\}/gu, (_match, name: string) => String(args[name])),
	})]));
	return { i18n: { ts, tsx: { _hata: { _hatask: messages } } } };
});
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));

const cleanups: Array<() => void> = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function mountSummary() {
	const entries = ref<HataskJournalEntry[]>([]);
	const root = window.document.createElement('div');
	const app = createApp({ render: () => h(HataskMoodQuickSummary, { today: '2027-01-03', entries: entries.value }) });
	app.mount(root);
	cleanups.push(() => app.unmount());

	function card(name: string) {
		const element = root.querySelector<HTMLElement>(`[data-quick-card="${name}"]`);
		if (!element) throw new Error('Missing quick analysis card: ' + name);
		return element;
	}

	return { entries, root, card };
}

test('直近7日だけを集計し、1件ごとの記録・同数の最多タグ・時刻未設定を区別する', async () => {
	const { root, entries, card } = mountSummary();
	expect(root.querySelectorAll('[data-quick-card]')).toHaveLength(4);
	expect(card('days').querySelectorAll('.absent')).toHaveLength(7);
	entries.value = [
		{ id: 'too-old', date: '2026-12-27', time: '08:00', level: 1 },
		{ id: 'first', date: '2026-12-28', time: '8:00', level: 3, tags: ['work', 'work'] },
		{ id: 'untimed', date: '2027-01-03', time: '', level: 5, tags: ['unknown', 'rest'] },
		{ id: 'untagged', date: '2027-01-03', time: '22:00', level: 4 },
		{ id: 'future', date: '2027-01-04', time: '15:00', level: 1 },
	];
	await nextTick();
	expect(card('distribution').querySelector('small')?.textContent).toBe('3件の記録');
	expect(card('days').querySelectorAll('.raw')).toHaveLength(3);
	expect(card('days').querySelectorAll('.absent')).toHaveLength(5);
	expect(Array.from(card('slots').querySelectorAll('li'), el => el.textContent)).toEqual(['朝1件', '昼0件', '夜0件', '深夜1件']);
	expect(card('slots').querySelector('small')?.textContent).toContain('1');
	expect(Array.from(card('tags').querySelectorAll('li'), el => el.textContent)).toEqual(['仕事1件', '休み1件']);
	expect(card('tags').querySelector('small')?.textContent).toContain('1');
});

test('5件になると日別平均に切り替え、記録のない日を線でつながない', async () => {
	const { entries, card } = mountSummary();
	entries.value = ['2026-12-28', '2026-12-29', '2026-12-29', '2027-01-02', '2027-01-03']
		.map((date, index) => ({ id: String(index), date, time: '12:00', level: index + 1 }));
	await nextTick();
	const chart = card('days');
	expect(chart.querySelectorAll('.point.mean')).toHaveLength(4);
	expect(chart.querySelector('path')?.getAttribute('d')?.match(/[ML]/gu)).toEqual(['M', 'L', 'M', 'L']);
	expect(chart.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('記録なし');
	expect(chart.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('「最高！」付近');
	entries.value.pop();
	await nextTick();
	expect(chart.querySelectorAll('.point.raw')).toHaveLength(4);
});
