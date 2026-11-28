/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskMoodTrend from './HataskMoodTrend.vue';
import type { MoodPeriod } from './hatask-mood-trend.js';
import type { HataskJournalEntry } from '@/utility/hatask-journal.js';

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const ts = load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as { _hata: { _hatask: { _moodTrend: Record<string, string> } } };
	const trend = ts._hata._hatask._moodTrend;
	const tx = {
		records: ({ count }: { count: number }) => trend.records.replace('{count}', String(count)),
		near: ({ level }: { level: string }) => trend.near.replace('{level}', level),
	};
	return { i18n: { ts, tsx: { _hata: { _hatask: { _moodTrend: tx } } } } };
});
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/components/HataskEmoji.vue', () => ({ default: (p: { emoji: string }) => h('span', p.emoji) }));

const rows: HataskJournalEntry[] = [
	{ id: 'first', date: '2026-11-01', time: '8:00', level: 4, note: '近所を歩いた', tags: ['outing'], emoji: '🍂' },
	{ id: 'second', date: '2026-11-01', time: '12:00', level: 5, note: '（ひとことなし）' },
];
const cleanups: Array<() => void> = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function required<T>(value: T | null): T {
	if (value == null) throw new Error('Expected the trend control to be rendered');
	return value;
}

function mountTrend(period: MoodPeriod, start: string) {
	const props = reactive({ period, start, entries: rows, entryHistory: rows, today: '2026-11-21', showScores: true, weekStart: 'sun' as const });
	const openMonth = vi.fn((selected: string) => { props.period = 'month'; props.start = selected; });
	const app = createApp(defineComponent({ setup: () => () => h(HataskMoodTrend, { ...props, onMonth: openMonth }) }));
	const root = window.document.createElement('div');
	window.document.body.appendChild(root);
	app.mount(root);
	cleanups.push(() => { app.unmount(); root.remove(); });
	return { root, props, openMonth };
}

describe('Hatask mood trend controls', () => {
	test('opens one weekly face with its time, emoji, note and tags, then restores keyboard focus', async () => {
		const { root } = mountTrend('week', '2026-11-01');
		expect(root.querySelectorAll('[data-mood-day]')).toHaveLength(7);
		const face = required(root.querySelector<HTMLButtonElement>('[data-mood-entry="first"]'));
		const second = required(root.querySelector<HTMLButtonElement>('[data-mood-entry="second"]'));
		expect(face.getAttribute('aria-label')).toContain('いい感じ');
		face.click(); await nextTick(); await nextTick();
		const panel = required(window.document.getElementById(required(face.getAttribute('aria-controls'))));
		expect(window.document.activeElement).toBe(panel);
		expect(face.getAttribute('aria-expanded')).toBe('true');
		const detail = required(panel.querySelector('article'));
		expect(detail.getAttribute('aria-labelledby')).toBe(face.id);
		for (const text of ['8:00', '近所を歩いた', '外出', '🍂']) expect(detail.textContent).toContain(text);
		second.click(); await nextTick();
		expect(panel.querySelectorAll('article')).toHaveLength(1);
		expect(panel.textContent).toContain('最高！');
		expect(panel.textContent).not.toContain('（ひとことなし）');
		required(panel.querySelector('button')).click(); await nextTick();
		expect(root.querySelector('[data-mood-detail]')).toBeNull();
		expect(window.document.activeElement).toBe(second);
	});

	test('opens a month from the year grid and hides numeric averages in calendar and table readouts', async () => {
		const { root, props, openMonth } = mountTrend('year', '2026-01-01');
		const months = [...root.querySelectorAll<HTMLButtonElement>('button')];
		expect(months).toHaveLength(12);
		expect(months[10].getAttribute('aria-label')).toContain('11月');
		months[10].click(); await nextTick();
		expect(openMonth).toHaveBeenCalledWith('2026-11-01');
		const day = required(root.querySelector<HTMLButtonElement>('button:not(:disabled)'));
		expect(day.getAttribute('aria-label')).toContain('4.5');
		expect(root.querySelector('details')?.textContent).toContain('4.5');
		props.showScores = false;
		await nextTick();
		expect(day.getAttribute('aria-label')).not.toContain('4.5');
		expect(root.querySelector('details')?.textContent).not.toContain('4.5');
		expect(day.getAttribute('aria-label')).toContain('最高！');
		day.click(); await nextTick();
		expect(root.querySelectorAll('[data-mood-detail]')).toHaveLength(2);
		expect(root.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBeTruthy();
		expect(root.querySelector('details summary')?.textContent).toBe('表で見る');
		expect(root.querySelector('table tbody')?.children.length).toBe(30);
		expect(root.textContent).toContain('記録が少ないので、まだ傾向は出せません。');
	});
});
