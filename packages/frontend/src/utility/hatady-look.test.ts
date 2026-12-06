/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';

vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatady: { _duration: text, _tags: text, _recordTags: text, _bookDetail: text } } }, tsx: { _hata: { _hatady: { _duration: { hours: ({ count }: { count: string }) => `${count}時間`, minutes: ({ count }: { count: string }) => `${count}分`, seconds: ({ count }: { count: string }) => `${count}秒` } } } } } };
})().i18n));

import type { HatadyMediaWork } from '@/utility/hatady-media.js';
import { hatadyAgo, hatadyLookBookTrail, hatadyLookGrass, hatadyLookRecordTrail, hatadyLookShortAction, hatadyLookTodos } from '@/utility/hatady-look.js';

const now = new Date(2026, 10, 26, 12, 0, 0);
const work = (value: Partial<HatadyMediaWork> & { activity?: unknown }) => ({ id: 'w', createdAt: '', updatedAt: '2026-11-20T00:00:00.000Z', userId: 'me', kind: 'work', title: '発表資料づくり', status: 'in_progress', visibility: 'public', ...value }) as HatadyMediaWork;

describe('Hatady の新しいデザインの小物', () => {
	test('相対時刻はボードの書き方（分前・時間前・昨日・日前・日付）', () => {
		expect(hatadyAgo(new Date(2026, 10, 26, 11, 55), now)).toBe('5分前');
		expect(hatadyAgo(new Date(2026, 10, 26, 10, 0), now)).toBe('2時間前');
		expect(hatadyAgo(new Date(2026, 10, 25, 23, 0), now)).toBe('昨日');
		expect(hatadyAgo(new Date(2026, 10, 22, 9, 0), now)).toBe('4日前');
		expect(hatadyAgo(new Date(2026, 9, 1, 9, 0), now)).toBe('10月1日');
		expect(hatadyAgo(new Date(2025, 9, 1, 9, 0), now)).toBe('2025年10月1日');
		expect(hatadyAgo('invalid', now)).toBe('');
	});

	test('記録状況：今日の記録がまだ → 読書中の本 → 止まっている作業 → 次に観たい・遊びたい', () => {
		const todos = hatadyLookTodos({
			fresh: false, recordedToday: false, streakDays: 12,
			books: [
				{ id: 'b1', title: 'やさしい統計入門', status: 'reading', currentPage: 120, totalPages: 300, updatedAt: '2026-11-25T00:00:00.000Z' },
				{ id: 'b2', title: '読み終えた本', status: 'finished' },
			],
			works: [
				work({ id: 'w1', activity: { tags: ['blocked'], latest: { studiedAt: new Date(2026, 10, 22, 9).toISOString() } } }),
				work({ id: 'w2', title: '順調な作業', activity: { tags: ['smooth'], latest: null } }),
				work({ id: 'w3', title: '終わった作業', activity: { tags: ['blocked', 'doneAll'], latest: null } }),
				work({ id: 'w4', title: '休んでいる作業', status: 'on_hold', activity: null }),
				work({ id: 'm1', kind: 'movie', title: '夜の駅', status: 'planned' }),
				work({ id: 'm2', kind: 'movie', title: '観た映画', status: 'completed' }),
				work({ id: 'g1', kind: 'game', title: 'パズル島', status: 'planned' }),
			],
		}, now);
		expect(todos.map(item => [item.title, item.sub, item.action])).toEqual([
			['今日の記録はまだです', '12日、記録が続いているよ', '記録する'],
			['『やさしい統計入門』を読書中', '120 / 300ページ', '続きを記録'],
			['「発表資料づくり」', '作業 ・ 躓いている ・ 4日前から', '進みを記録'],
			['「休んでいる作業」', '作業 ・ 一時休止', '進みを記録'],
			['次に観たい「夜の駅」', '映画 ・ コレクションから', '観たら記録'],
			['次に遊びたい「パズル島」', 'ゲーム ・ コレクションから', '遊んだら記録'],
		]);
		// 今日もう記録していれば「今日の記録はまだです」は出さない（せかさない）
		expect(hatadyLookTodos({ fresh: false, recordedToday: true, streakDays: 3, books: [], works: [] }, now)).toEqual([]);
	});

	test('はじめて使う人は「最初の記録」と「本や作品の追加」', () => {
		expect(hatadyLookTodos({ fresh: true, recordedToday: false, streakDays: 0, books: [], works: [] }, now).map(item => [item.title, item.action])).toEqual([
			['最初の記録をつけてみよう', '記録する'],
			['読んでいる本や作品を追加', '追加する'],
		]);
	});

	test('軌跡の記録：今月の記録日・連続・合計時間と種類の内訳', () => {
		const trail = hatadyLookRecordTrail({
			streakDays: 12, totalSeconds: 24 * 3600 + 1800,
			daily: [{ date: '2026-11-01', count: 2 }, { date: '2026-11-03', count: 1 }, { date: '2026-10-31', count: 4 }, { date: '2026-11-04', count: 0 }],
			activityKinds: [{ kind: 'study', count: 44 }, { kind: 'exercise', count: 18 }, { kind: 'movie', count: 16 }, { kind: 'game', count: 14 }, { kind: 'work', count: 8 }, { kind: 'cooking', count: 0 }],
		}, now);
		expect(trail.stats.map(stat => stat.n)).toEqual([2, 12, 24]);
		expect(trail.segments.map(segment => [Math.round(segment.width), segment.tone])).toEqual([[44, 'accent'], [18, 'sub'], [16, 'muted'], [14, 'line']]);
		expect(trail.barLabel).toBe('記録の内訳：学習 44%・運動 18%・映画 16%・ゲーム 14%・作業 8%');
		expect(hatadyLookRecordTrail(null, now)).toMatchObject({ segments: [], barLabel: '記録はまだありません' });
	});

	test('軌跡の本：読書中・読了・積読（読みたいは数えない）', () => {
		const books = [...Array(2).fill('reading'), ...Array(9).fill('finished'), ...Array(5).fill('tsundoku'), 'want'].map((status, index) => ({ id: String(index), title: '', status }));
		const trail = hatadyLookBookTrail(books);
		expect(trail.stats.map(stat => stat.n)).toEqual([2, 9, 5]);
		expect(trail.segments.map(segment => segment.width)).toEqual([12.5, 56.25, 31.25]);
		expect(trail.barLabel).toBe('本 16冊のうち、読書中 2冊・読了 9冊・積読 5冊');
		expect(hatadyLookBookTrail([])).toMatchObject({ segments: [], barLabel: '本はまだありません' });
	});
});

// 旗鯖fork(2026-11-28 利用者の指示): 軌跡の「記録の草」。日曜始まりの週の列に並べる。数は stats の daily（全期間）、今日は heatmap（140日・古い順）の最後の日
describe('軌跡の記録の草', () => {
	/** 2026-07-09〜2026-11-25（水）の140日。11月の日はその日の数だけ記録がある */
	const heatmap = Array.from({ length: 140 }, (_, index) => {
		const date = new Date(Date.UTC(2026, 10, 25) - (139 - index) * 86400000).toISOString().slice(0, 10);
		return { date, count: date.startsWith('2026-11-') ? Number(date.slice(8)) % 6 : 0 };
	});

	test('新しい週が右。最後の列は今日（水）まで、木〜土は空き。最初の列は19週前の日曜', () => {
		const grass = hatadyLookGrass({ heatmap }, 20);
		expect(grass.weeks).toHaveLength(20);
		const last = grass.weeks[19].cells;
		expect(last.map(cell => cell?.date ?? null)).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', null, null, null]);
		expect(grass.weeks[0].cells[0]?.date).toBe('2026-07-12');
		expect(grass.weeks.every(week => week.cells.length === 7)).toBe(true);
	});

	test('濃さは記録の数で5段階（0・1・2・3・4件以上）。マスの名前と、まとめの読み上げ', () => {
		const grass = hatadyLookGrass({ heatmap }, 20);
		const cells = grass.weeks.flatMap(week => week.cells).filter(cell => cell != null);
		const at = (date: string) => cells.find(cell => cell.date === date)!;
		expect(['2026-11-06', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'].map(date => at(date).level)).toEqual([0, 1, 2, 3, 4, 4]);
		expect(at('2026-11-03').label).toBe('11月3日 記録3件');
		expect(at('2026-07-12').label).toBe('7月12日 記録なし');
		// 11月1〜25日のうち、6で割り切れる日（6・12・18・24日）を除く21日
		expect(grass.recordedDays).toBe(21);
		expect(grass.label).toBe('直近20週で記録した日 21日');
	});

	test('月の名前は、その月の1日を含む列に付ける', () => {
		const grass = hatadyLookGrass({ heatmap }, 20);
		const months = grass.weeks.map((week, index) => [index, week.month]).filter(([, month]) => month != null);
		expect(months).toEqual([[2, '8月'], [7, '9月'], [11, '10月'], [16, '11月']]);
	});

	test('週の数は1〜53（1年）に収める。幅が狭いときは新しい週から残す', () => {
		expect(hatadyLookGrass({ heatmap }, 80).weeks).toHaveLength(53);
		expect(hatadyLookGrass({ heatmap }, 0).weeks).toHaveLength(1);
		const narrow = hatadyLookGrass({ heatmap }, 4);
		expect(narrow.weeks[0].cells[0]?.date).toBe('2026-11-01');
		expect(narrow.label).toBe('直近4週で記録した日 21日');
	});

	test('数は daily（全期間）を使い、140日より前の週も出せる。今日は heatmap の最後の日', () => {
		// daily には今日（11/25）が無く、heatmap より前の 2026-05-04 がある
		const daily = [{ date: '2026-05-04', count: 2 }, { date: '2026-11-03', count: 1 }];
		const grass = hatadyLookGrass({ daily, heatmap }, 40);
		const cells = grass.weeks.flatMap(week => week.cells).filter(cell => cell != null);
		expect(grass.weeks).toHaveLength(40);
		expect(cells.at(-1)?.date).toBe('2026-11-25');
		expect(cells.find(cell => cell.date === '2026-05-04')?.level).toBe(2);
		// heatmap の数（11/3 は3件）より daily（1件）が勝つ
		expect(cells.find(cell => cell.date === '2026-11-03')?.level).toBe(1);
		expect(grass.label).toBe('直近40週で記録した日 2日');
	});

	test('heatmap が無いとき（古い API・読み込み前）は、今日を端にした空の草', () => {
		const grass = hatadyLookGrass(undefined, 2, new Date(2026, 10, 28, 9));
		expect(grass.weeks[1].cells.map(cell => cell?.date ?? null)).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
		expect(grass.recordedDays).toBe(0);
		expect(grass.label).toBe('直近2週で記録した日 0日');
	});
});

// 旗鯖fork(2026-11-27 段階8g): スマホの記録状況のボタンは短い名前（キャンバス HatadyMobile の HD_TODO）
describe('スマホの記録状況のボタンの名前', () => {
	test('記録する→記録・続きを記録→続き・進みを記録→進み・観たら記録／遊んだら記録→記録・追加する→追加。知らない名前はそのまま', () => {
		expect(['記録する', '続きを記録', '進みを記録', '観たら記録', '遊んだら記録', '追加する', 'ほかの名前'].map(hatadyLookShortAction)).toEqual(['記録', '続き', '進み', '記録', '記録', '追加', 'ほかの名前']);
	});
});
