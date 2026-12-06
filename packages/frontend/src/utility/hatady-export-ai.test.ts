/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import locales from '../../../../locales/index.js';
import { buildHatadyAiMarkdown, hatadyAiDuration } from '@/utility/hatady-export-ai.js';
import type { HatadyFullArchive } from '@/utility/hatady-export.js';
import { updateI18n } from '@/i18n.js';

const archive = (value: Partial<HatadyFullArchive> = {}): HatadyFullArchive => ({
	format: 'hatady-media', formatVersion: 1, serverVersion: 'test', exportedAt: '2026-11-26T05:03:00.000Z', timezone: 'Asia/Tokyo',
	works: [], sessions: [], logs: [], books: [], bookmarks: [], bookMemos: [], ...value,
});

// 旗鯖fork(2026-11-26 利用者の裁定)：AI に渡す書き出しは Markdown 1つ。本文とタグ・本や作品や作業・目標と統計・自分のみの記録も
describe('Hatady の AI 向けの書き出し（Markdown）', () => {
	// 文言は表示中の言語で書く。ここでは日本語の形を確かめる（テストの既定は en-US）
	beforeAll(() => updateI18n(locales['ja-JP']));
	afterAll(() => updateI18n(locales['en-US']));

	test('読み方 → まとめ → 目標 → 本 → 作品 → 記録（月ごと・古い順）。自分のみの記録も入る', () => {
		const md = buildHatadyAiMarkdown(archive({
			books: [{ id: 'b1', title: 'やさしい|統計入門', author: '山田', status: 'reading', currentPage: 120, totalPages: 300, isFavorite: true }],
			bookMemos: [{ bookId: 'b1', page: 98, body: '回帰の\n考え方' }],
			works: [{ id: 'w1', kind: 'movie', title: '夜の駅', status: 'completed', recommendationRating: 9, genres: ['ドラマ'], review: '音楽が良い' }, { id: 'w2', kind: 'work', title: '発表資料づくり', status: 'in_progress' }],
			logs: [
				{ id: 'l2', kind: 'study', studiedAt: '2026-11-24T10:30:00.000Z', title: '回帰分析の例題', body: '第4章の例題を3問', subject: '数学', durationSeconds: 2700, tags: ['effort', 'progress'], visibility: 'private', bookId: 'b1', details: {} },
				{ id: 'l1', kind: 'exercise', studiedAt: '2026-10-31T22:00:00.000Z', title: 'ランニング', body: '', durationSeconds: 1920, tags: [], visibility: 'public', details: { calories: 310 } },
			],
			sessions: [{ id: 's1', kind: 'movie_viewing', workId: 'w1', occurredAt: '2026-11-20T12:00:00.000Z', note: '結末が良い', noteSpoiler: true, durationSeconds: 7080, visibility: 'followers' }],
		}), {
			goals: [{ title: '統計を10時間', termType: 'short', targetDate: '2026-12-01T00:00:00.000Z', metricType: 'minutes', done: false, progress: { current: 390, target: 600, percent: 65 } }, { title: '英語の本を1冊', termType: 'long', targetDate: null, metricType: null, done: true }],
			stats: { recordedDays: 98, totalSeconds: 670000, streakDays: 12, activityKinds: [{ kind: 'study', count: 120, seconds: 360000 }, { kind: 'cooking', count: 0 }] },
			since: '', until: '', kindLabel: 'すべて',
		});
		const order = ['# Hatady の記録', '## まとめ', '## 目標', '## 本', '## 映画・ゲーム・作業', '## 記録'].map(head => md.indexOf(`${head}\n`));
		expect(order.every(index => index >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(md).toContain('「自分のみ」の記録も含みます');
		expect(md).toContain('記録の期間：すべての期間');
		expect(md).toContain('- この期間の記録：3件（学習 1・映画 1・運動 1）');
		expect(md).toContain('- 全体：記録した日 98日・合計 186時間7分・今の連続 12日');
		expect(md).toContain('- [短期] 統計を10時間 — 6時間30分 / 10時間（65%）・期限 2026-12-01');
		expect(md).toContain('- [長期] 英語の本を1冊 — 達成・期限なし');
		// 表の縦線は逃がす（表が崩れない）。内容メモの改行は1行に
		expect(md).toContain('| やさしい\\|統計入門 | 山田 | 読書中 | 120 / 300 | ★ |');
		expect(md).toContain('- 『やさしい|統計入門』 p.98：回帰の 考え方');
		expect(md).toContain('| 夜の駅 | 映画 | 鑑賞済み | 4.5 / 5 | ドラマ | 音楽が良い |');
		// 記録は月ごと・古い順。時刻は書き出した人の時間帯（JST）
		expect(md).toContain('#### 2026-11-01（日） 07:00 運動・32分「ランニング」');
		expect(md).toContain('- 310 kcal ／ 公開範囲：公開');
		expect(md).toContain('#### 2026-11-24（火） 19:30 学習・45分「回帰分析の例題」');
		expect(md).toContain('- 分野：数学 ／ 本：『やさしい|統計入門』 ／ 公開範囲：自分のみ');
		expect(md).toContain('- タグ：がんばった、進捗');
		expect(md).toContain('[ネタバレ] 結末が良い');
		expect(md.indexOf('「ランニング」')).toBeLessThan(md.indexOf('「夜の駅」'));
		expect(md.indexOf('「夜の駅」')).toBeLessThan(md.indexOf('「回帰分析の例題」'));
	});

	test('空のときと、期間・種類を選んだときの書き方', () => {
		const md = buildHatadyAiMarkdown(archive(), { goals: [], stats: null, since: '2026-11-01', until: '', kindLabel: '学習' });
		expect(md).toContain('記録の期間：2026-11-01 〜 今日／活動の種類：学習');
		expect(md).toContain('- まだ目標がありません');
		expect(md).toContain('- まだ本がありません');
		expect(md).toContain('- この期間の記録はありません');
		expect(md).not.toContain('- 全体：');
	});

	test('時間の書き方', () => {
		expect([hatadyAiDuration(2700), hatadyAiDuration(5400), hatadyAiDuration(3600), hatadyAiDuration(0), hatadyAiDuration(null)]).toEqual(['45分', '1時間30分', '1時間', '', '']);
	});
});

describe('Hatady の AI 向けの書き出し（英語）', () => {
	test('英語の見出しとラベルで書く', () => {
		const md = buildHatadyAiMarkdown(archive({
			logs: [{ id: 'l1', kind: 'study', studiedAt: '2026-11-24T10:30:00.000Z', title: 'Regression', body: '', durationSeconds: 5400, tags: ['effort'], visibility: 'private', details: {} }],
		}), { goals: [], stats: null, since: '', until: '', kindLabel: 'All' });
		expect(md).toContain('# Hatady records\n');
		expect(md).toContain('Period: All time');
		expect(md).toContain('- Records in this period: 1 (Study 1)');
		expect(md).toContain('#### 2026-11-24 (Tue) 19:30 Study, 1h 30m “Regression”');
		expect(md).toContain('- Visibility: Only me');
		expect(md).toContain('- Tags: Worked hard');
		expect(md).toContain('- No goals yet');
		expect(hatadyAiDuration(2700)).toBe('45m');
	});
});
