/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const loaders = vi.hoisted(() => ({
	daily: vi.fn(), journal: vi.fn(), planner: vi.fn(), flower: vi.fn(), reading: vi.fn(), issues: vi.fn(), notices: vi.fn(), unread: vi.fn(), carousel: vi.fn(),
}));
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: loaders.planner, loadHatagoesFlower: loaders.flower, loadHatagoesReading: loaders.reading, loadHatagoesIssues: loaders.issues }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: loaders.daily, loadHatagoesJournalV3: loaders.journal }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: loaders.notices, loadHataHomeUnread: loaders.unread }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: loaders.carousel }));
import { HATA_MOODS, hataDueLabel, hataIssueReached, hataIssueView, hataMood, useHataHomeData } from './hata-home-data.js';

beforeEach(() => {
	for (const fn of Object.values(loaders)) fn.mockReset();
	loaders.daily.mockResolvedValue({ today: '2026-11-16', timezone: null, trackedSince: null, days: [{ date: '2026-11-16', known: true, completed: [], count: 0, complete: false }], streakDays: 0, awardedToday: 0 });
	loaders.flower.mockResolvedValue({ rows: [], flower: { emoji: '🌾', name: 'ススキ', progress: 40, drops: 2, canWater: true, harvestedCount: 0 } });
	loaders.journal.mockResolvedValue({ today: '2026-11-16', week: [], meals: [] });
	loaders.planner.mockResolvedValue({ schedule: { rows: [] }, todo: { rows: [] } });
	loaders.reading.mockResolvedValue({ rows: [] });
	loaders.issues.mockResolvedValue({ rows: [] });
	loaders.notices.mockResolvedValue([]);
	loaders.unread.mockResolvedValue(4);
	loaders.carousel.mockResolvedValue({ settings: {}, greeting: {}, slides: [] });
});

describe('home view helpers', () => {
	test('due label is Today for today, M/D otherwise, empty when missing or broken', () => {
		expect(hataDueLabel('2026-11-16', '2026-11-16')).toBe('Today');
		expect(hataDueLabel('2026-11-20', '2026-11-16')).toBe('11/20');
		expect(hataDueLabel(undefined, '2026-11-16')).toBe('');
		expect(hataDueLabel('soon', '2026-11-16')).toBe('');
	});

	test('issue status maps onto the four steps', () => {
		expect(hataIssueReached('open')).toBe(1);
		expect(hataIssueReached('planned')).toBe(2);
		expect(hataIssueReached('inProgress')).toBe(3);
		expect(hataIssueReached('resolved')).toBe(4);
		expect(hataIssueReached(undefined)).toBe(1);
	});

	test('issue rows split into number, status and kind', () => {
		const view = hataIssueView({ id: 'i1', title: '下書きが消える', detail: '#8 · 受付中 · 不具合', status: 'open', path: '/hatafeed/i1' });
		expect(view).toMatchObject({ no: '#8', status: '受付中', kind: '不具合', reached: 1, stepsLabel: '進み具合：受付' });
	});

	test('mood lookup accepts stored strings and rejects unknown levels', () => {
		expect(hataMood('4')?.label).toBe('いい');
		expect(hataMood(9)).toBeUndefined();
		expect(HATA_MOODS.map(mood => mood.level)).toEqual([1, 2, 3, 4, 5]);
	});
});

describe('home data', () => {
	test('refresh reads every source and the flower after the daily summary', async () => {
		const order: string[] = [];
		loaders.daily.mockImplementation(async () => { order.push('daily'); return { today: '2026-11-16', timezone: null, trackedSince: null, days: [], streakDays: 0, awardedToday: 0 }; });
		loaders.flower.mockImplementation(async () => { order.push('flower'); return { rows: [] }; });
		const data = useHataHomeData();
		await data.refresh();
		expect(order).toEqual(['daily', 'flower']);
		for (const key of ['daily', 'journal', 'planner', 'flower', 'reading', 'issues', 'notices', 'carousel'] as const) expect(data[key].status).toBe('ready');
		expect(data.unread.value).toBe(4);
	});

	test('a failed source shows as an error without touching the others', async () => {
		loaders.issues.mockRejectedValue(new Error('nope'));
		const data = useHataHomeData();
		await data.refresh();
		expect(data.issues.status).toBe('error');
		expect(data.planner.status).toBe('ready');
	});

	test('an older load finishing late does not overwrite the newer result', async () => {
		let resolveOld: (value: unknown) => void = () => {};
		loaders.reading.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
		loaders.reading.mockResolvedValueOnce({ rows: [{ id: 'new', title: '新しい', path: '/n' }] });
		const data = useHataHomeData();
		const first = data.loaders.reading();
		await data.loaders.reading();
		resolveOld({ rows: [{ id: 'old', title: '古い', path: '/o' }] });
		await first;
		expect(data.reading.data?.rows[0].id).toBe('new');
	});

	test('watering is allowed once per day and remembered after the parent waters', async () => {
		const data = useHataHomeData();
		await data.refresh();
		expect(data.canWater.value).toBe(true);
		data.markWatered('2026-11-16');
		expect(data.waterDone.value).toBe(true);
		expect(data.canWater.value).toBe(false);
	});
});
