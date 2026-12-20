/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(), loadHatagoesReading: vi.fn(), loadHatagoesIssues: vi.fn() }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: vi.fn(), loadHataHomeUnread: vi.fn() }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: vi.fn() }));
import { scaleToColor, scaleToLabel } from './earthquake.js';
import {
	HTN_HOUR_PX, htnDueLabel, htnFolderChips, htnFolderColor, htnMeals, htnMonthGrid, htnMoodWeek, htnNextEvent, htnPlan, htnQuakeBand,
	htnTodayHeader, htnTodayMood, htnTodayProgress, htnTodoList, htnTodoSections, htnToolApps, htnUntil, htnWeekStats, htnWeekStrip, loadHtnRecipe,
	hataLoginProgress,
} from './hatask-new-home.js';

describe('login days', () => {
	test('measures the way to the next login achievement from the previous one', () => {
		expect(hataLoginProgress(1)).toEqual({ days: 1, next: { at: 3, left: 2, ratio: 1 / 3 } });
		expect(hataLoginProgress(129)).toEqual({ days: 129, next: { at: 200, left: 71, ratio: 29 / 100 } });
		expect(hataLoginProgress(200).next).toEqual({ at: 300, left: 100, ratio: 0 });
		expect(hataLoginProgress(999).next?.left).toBe(1);
		expect(hataLoginProgress(1000)).toEqual({ days: 1000, next: null });
		expect(hataLoginProgress(1500).next).toBeNull();
	});
});
import type { HtnTodo } from './hatask-new-home.js';

// 2026-11-15（日）14:01。端末のタイムゾーンに関係なく、ローカルの日時として扱う。
const now = new Date(2026, 10, 15, 14, 1);
const ev = (id: string, date: string, timeStart?: string, timeEnd?: string, extra: Record<string, unknown> = {}) => ({ id, title: id, date, timeStart, timeEnd, ...extra });

describe('date card and Next Task', () => {
	test('the date card reads like the canvas', () => {
		expect(htnTodayHeader(now)).toEqual({ date: '11.15', dow: 'SUN', clock: '14:01' });
	});

	test('the time left is shown as hours and minutes, and NOW once it has started', () => {
		expect(htnUntil(89)).toBe('1h 29m');
		expect(htnUntil(12)).toBe('12m');
		expect(htnUntil(0)).toBe('NOW');
	});

	test('the nearest timed event today wins; finished and archived ones are skipped', () => {
		const events = [ev('walk', '2026-11-15', '09:00', '09:45'), ev('dentist', '2026-11-15', '15:30', '16:30'), ev('book', '2026-11-15', '19:00'), ev('gone', '2026-11-15', '14:30', undefined, { archivedAt: 'x' }), ev('allday', '2026-11-15', undefined, undefined, { allDay: true })];
		expect(htnNextEvent(events, now)).toEqual({ id: 'dentist', title: 'dentist', time: '15:30', until: '1h 29m' });
	});

	test('an event in progress says NOW; an all-day one says 終日; a later day shows its date', () => {
		expect(htnNextEvent([ev('meeting', '2026-11-15', '13:30', '14:30')], now)?.until).toBe('NOW');
		expect(htnNextEvent([ev('trip', '2026-11-15', undefined, undefined, { allDay: true })], now)).toEqual({ id: 'trip', title: 'trip', time: '', until: '終日' });
		expect(htnNextEvent([ev('later', '2026-11-20', '10:00')], now)).toEqual({ id: 'later', title: 'later', time: '10:00', until: '11/20' });
		expect(htnNextEvent([ev('past', '2026-11-14', '10:00')], now)).toBeNull();
	});
});

describe('calendars', () => {
	const events = [ev('a', '2026-11-11', '10:00'), ev('b', '2026-11-13', undefined, undefined, { allDay: true }), ev('c', '2026-10-30', '10:00')];

	test('the week strip follows the week start and marks today and days with events', () => {
		const week = htnWeekStrip(events, now, 'mon');
		expect(week.map(day => day.key)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
		expect(week.map(day => day.dow)).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
		expect(week.filter(day => day.hasEvent).map(day => day.num)).toEqual([11, 13]);
		expect(week.at(-1)?.today).toBe(true);
		expect(htnWeekStrip(events, now, 'sun')[0].key).toBe('2026-11-15');
	});

	test('the month has 42 cells from the Monday before the 1st; dots only inside the month', () => {
		const month = htnMonthGrid(events, 2026, 10, now, 'mon');
		expect(month.title).toBe('November');
		expect(month.dows).toEqual(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']);
		expect(month.cells).toHaveLength(42);
		expect(month.cells[0]).toMatchObject({ key: '2026-10-26', n: 26, inMonth: false });
		expect(month.cells[6]).toMatchObject({ key: '2026-11-01', inMonth: true, weekend: true });
		expect(month.cells.find(cell => cell.today)?.key).toBe('2026-11-15');
		expect(month.cells.filter(cell => cell.hasEvent).map(cell => cell.key)).toEqual(['2026-11-11', '2026-11-13']);
		expect(htnMonthGrid(events, 2026, 10, now, 'sun').cells[0].key).toBe('2026-11-01');
	});

	test('This Week counts this week and shows — for what could not be read', () => {
		const stats = htnWeekStats({
			events, now,
			todos: [{ id: '1', text: 'a', done: true }, { id: '2', text: 'b', done: false }, { id: '3', text: 'c', done: true, archivedAt: 'x' }],
			moods: [{ date: '2026-11-15', level: 4 }, { date: '2026-11-15', level: 2 }, { date: '2026-11-10', level: 3 }, { date: '2026-11-01', level: 1 }],
			meals: [{ date: '2026-11-15', slot: 'breakfast' }, { date: '2026-11-14', slot: 'dinner' }, { date: '2026-11-08', slot: 'lunch' }],
			known: { planner: true, moods: true, meals: true },
		});
		expect(stats.map(stat => [stat.label, stat.value, stat.unit])).toEqual([['予定', 2, '件'], ['ToDo', 1, '/ 2'], ['きもち', 2, '日'], ['ごはん', 2, '回']]);
		const unknown = htnWeekStats({ events, now, todos: [], moods: [], meals: [], known: { planner: false, moods: false, meals: true } });
		expect(unknown.map(stat => stat.value)).toEqual(['—', '—', '—', 0]);
	});
});

describe("Today's Plan", () => {
	test('timed events are placed at 44px per hour; past / next / later; all-day ones are listed apart', () => {
		const plan = htnPlan([ev('walk', '2026-11-15', '09:00', '09:45'), ev('dentist', '2026-11-15', '15:30', '16:30'), ev('book', '2026-11-15', '19:00', '20:30'), ev('trip', '2026-11-15', undefined, undefined, { allDay: true }), ev('tomorrow', '2026-11-16', '09:00')], now);
		expect(plan.count).toBe(4);
		expect(plan.allDay).toEqual([{ id: 'trip', title: 'trip' }]);
		expect(plan.items.map(item => [item.id, item.state, item.top, item.height])).toEqual([
			['walk', 'past', 9 * HTN_HOUR_PX + 10, 30],
			['dentist', 'next', 15.5 * HTN_HOUR_PX + 10, 40],
			['book', 'later', 19 * HTN_HOUR_PX + 10, 1.5 * HTN_HOUR_PX - 4],
		]);
		expect(plan.nowTop).toBeCloseTo((14 * 60 + 1) / 60 * HTN_HOUR_PX + 8);
	});

	test('an event without an end gets an hour; one that began yesterday starts at midnight', () => {
		const plan = htnPlan([ev('open', '2026-11-15', '16:00'), ev('night', '2026-11-14', '22:00', '02:00', { dateEnd: '2026-11-15' })], now);
		expect(plan.items.map(item => [item.id, item.time, item.top, item.height])).toEqual([
			['night', '00:00', 10, Math.max(30, 2 * HTN_HOUR_PX - 4)],
			['open', '16:00', 16 * HTN_HOUR_PX + 10, HTN_HOUR_PX - 4],
		]);
	});
});

describe('ToDo', () => {
	const folders = [{ id: 'life', name: 'くらし', position: 0 }, { id: 'work', name: 'しごと', position: 1, color: '#123456' }, { id: 'old', name: '昔', position: 2, archivedAt: 'x' }];
	const todos: HtnTodo[] = [
		{ id: 't1', text: '年賀状の住所を確認する', done: false, due: '2026-11-15', folder: 'life', priority: 'high' },
		{ id: 't2', text: '昨日まで', done: false, due: '2026-11-14', folder: 'work' },
		{ id: 't3', text: '冬用タイヤの予約', done: false, due: '2026-11-20', folder: 'life', subtasks: [{ done: true }, { done: false }, { done: false }] },
		{ id: 't4', text: '期限なし', done: false },
		{ id: 't5', text: '今日終えた', done: true, due: '2026-11-15', doneAt: new Date(2026, 10, 15, 9).toISOString() },
		{ id: 't6', text: '昨日終えた', done: true, doneAt: new Date(2026, 10, 14, 9).toISOString() },
		{ id: 't7', text: 'しまった', done: false, archivedAt: 'x' },
	];

	test('due labels: Today, a time today, or the date', () => {
		expect(htnDueLabel({ due: '2026-11-15' }, '2026-11-15')).toBe('Today');
		expect(htnDueLabel({ due: '2026-11-15', time: '17:00' }, '2026-11-15')).toBe('17:00');
		expect(htnDueLabel({ due: '2026-11-20', time: '17:00' }, '2026-11-15')).toBe('11/20');
		expect(htnDueLabel({}, '2026-11-15')).toBe('');
	});

	test('folders count what is left; archived folders are hidden; colors come from the folder or the palette', () => {
		expect(htnFolderChips(todos, folders)).toEqual([{ id: 'all', label: 'すべて', count: 4 }, { id: 'life', label: 'くらし', count: 2 }, { id: 'work', label: 'しごと', count: 1 }]);
		expect(htnFolderColor(folders, 'life')).toBe('#7FB59A');
		expect(htnFolderColor(folders, 'work')).toBe('#123456');
		expect(htnFolderColor(folders, 'old')).toBeNull();
		expect(htnFolderColor(folders, undefined)).toBeNull();
	});

	test('TODAY holds what is due by today (overdue first), UPCOMING the rest, DONE what was finished today', () => {
		const [today, upcoming, done] = htnTodoSections(todos, folders, 'all', now);
		expect(today.items.map(row => row.id)).toEqual(['t2', 't1']);
		expect(upcoming.items.map(row => row.id)).toEqual(['t3', 't4']);
		expect(done.items.map(row => row.id)).toEqual(['t5']);
		expect(today.items[0]).toMatchObject({ overdue: true, due: '11/14', folderLabel: 'しごと', folderColor: '#123456' });
		expect(today.items[1]).toMatchObject({ flag: true, due: 'Today', folderLabel: 'くらし' });
		expect(upcoming.items[0].sub).toBe('1/3');
		expect(htnTodoSections(todos, folders, 'all', now, ['t6'])[2].items.map(row => row.id)).toEqual(['t5', 't6']);
		expect(htnTodoSections(todos, folders, 'work', now).map(section => section.items.map(row => row.id))).toEqual([['t2'], [], []]);
	});

	test('the phone list shows what is left, up to the limit, and keeps what was just finished', () => {
		expect(htnTodoList(todos, folders, 'all', now, [], 3).map(row => row.id)).toEqual(['t2', 't1', 't3']);
		expect(htnTodoList(todos, folders, 'all', now, ['t5']).map(row => row.id)).toEqual(['t2', 't1', 't3', 't4', 't5']);
	});

	test('the ring counts ToDo due today', () => {
		expect(htnTodayProgress(todos, now)).toEqual({ done: 1, total: 2 });
	});
});

describe('records', () => {
	test('the mood week ends today and uses the last record of each day', () => {
		const moods = [{ date: '2026-11-15', time: '08:00', level: 2 }, { date: '2026-11-15', time: '12:00', level: 4 }, { date: '2026-11-11', time: '09:00', level: 1 }];
		const week = htnMoodWeek(moods, now);
		expect(week.map(day => day.label)).toEqual(['月', '火', '水', '木', '金', '土', '今日']);
		expect(week.map(day => day.color)).toEqual([null, null, '#4A6FA5', null, null, null, '#F0C48A']);
		expect(week[6].title).toBe('今日：いい');
		expect(week[0].title).toBe('月：記録なし');
		expect(htnTodayMood(moods, now)).toBe(4);
		expect(htnTodayMood([], now)).toBeNull();
	});

	test('meals show the note, or what kind of record it was', () => {
		expect(htnMeals([{ date: '2026-11-15', slot: 'breakfast', note: ' おにぎり ' }, { date: '2026-11-15', slot: 'lunch', level: 'little' }, { date: '2026-11-14', slot: 'dinner', note: '昨日' }], now)).toEqual([
			{ slot: 'breakfast', en: 'Morning', recorded: true, note: 'おにぎり' },
			{ slot: 'lunch', en: 'Noon', recorded: true, note: '少しだけ' },
			{ slot: 'dinner', en: 'Night', recorded: false, note: '' },
		]);
	});

	test('the quake band shows the newest earthquake, or a newer tsunami that was not cancelled', () => {
		const quakes = [
			{ time: '2026/11/15 10:00:05', earthquake: { time: '2026/11/15 10:00:00', maxScale: 10, hypocenter: { name: '茨城県南部', magnitude: 3 } } },
			{ time: '2026/11/15 13:42:10', earthquake: { time: '2026/11/15 13:42:00', maxScale: 20, hypocenter: { name: '千葉県北西部', magnitude: 3.8 } } },
		];
		expect(htnQuakeBand(quakes)).toEqual({ badge: scaleToLabel(20), color: scaleToColor(20), time: '13:42', title: '千葉県北西部', magnitude: 'M3.8', tsunami: false });
		const tsunami = [{ time: '2026/11/15 13:50:00', cancelled: false, areas: [{ name: '千葉県九十九里・外房' }, { name: '茨城県' }] }];
		expect(htnQuakeBand(quakes, tsunami)).toMatchObject({ tsunami: true, time: '13:50', title: '津波の情報 千葉県九十九里・外房 ほか1' });
		expect(htnQuakeBand(quakes, [{ ...tsunami[0], cancelled: true }])?.tsunami).toBe(false);
		expect(htnQuakeBand([])).toBeNull();
	});
});

describe('apps and recipe', () => {
	test('tools follow the same rules as the app directory', () => {
		expect(htnToolApps({ canUseHatabo: true, canAccessHataFeed: true, canUseMascot: true, embedded: false })).toEqual(['hatabo', 'feed', 'hatady', 'analyze', 'studio', 'earthquake', 'mascot', 'games', 'whatsnew', 'hatasettings']);
		expect(htnToolApps({ canUseHatabo: false, canAccessHataFeed: false, canUseMascot: false, embedded: true })).toEqual(['hatady', 'analyze', 'studio', 'earthquake', 'whatsnew']);
	});

	describe("TODAY'S RECIPE", () => {
		const recipe = (id: string, visibility: string, extra: Record<string, unknown> = {}) => ({ id, title: `レシピ${id}`, minutes: 15, visibility, isDraft: false, user: { name: null, username: `u${id}` }, ...extra });
		beforeEach(() => api.mockReset());

		test('picks one recipe that a followed person shared with followers; the same one all day', async () => {
			api.mockResolvedValue({ items: [recipe('1', 'specified'), recipe('2', 'followers'), recipe('3', 'followers', { user: { name: 'みなと', username: 'minato' } }), recipe('4', 'followers', { isDraft: true })] });
			const first = await loadHtnRecipe(now);
			expect(api).toHaveBeenCalledWith('hatask/recipes/list', { scope: 'shared', sort: 'recent', limit: 30 });
			expect(['2', '3']).toContain(first?.id);
			expect(await loadHtnRecipe(new Date(2026, 10, 15, 23, 59))).toEqual(first);
			expect(first).toMatchObject({ minutes: 15 });
			expect(first?.owner).toBe(first?.id === '3' ? 'みなと' : 'u2');
		});

		test('no shared recipe means no card', async () => {
			api.mockResolvedValue({ items: [recipe('1', 'specified')] });
			expect(await loadHtnRecipe(now)).toBeNull();
		});
	});
});
