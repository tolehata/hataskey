/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './ja/intents.js';
import { dateRange } from './ja/bot-filters.js';
import type { Intent } from './types.js';

const reading = /読了冊数|読んだページ数|何冊(?:の本を)?(?:読|よ)|(?:読了|読書|本).*何(?:冊|ページ)|読書.*月別/;
const monthly = /月別|月ごと|各月|月毎|毎月の|月単位|月間推移/;
const comparisons = [['昨日', '今日'], ['先週', '今週'], ['先月', '今月']];

const schoolSubject = /(?:数学|算数|国語|英語|英会話|日本語|現代文|古文|漢文|理科|地理|社会|日本史|世界史|歴史|公民|物理|生物|化学|地学|美術|音楽|情報|プログラミング)(?=を|の|に|って|は|だけ)/;

export function activityReportIntent(raw: string, now: Date): Intent | undefined {
	const { plain, balanced, words } = readInstruction(raw);
	const s = plain.replace(/[\s、。]/g, '');
	if (!balanced || words.length > 1 || /@|他の人|みんなの|フォロ|通知|投稿|ノート|タイムライン|目標|予定|タスク|申請|コメント|リアクション|編集|登録|追加|記録して|変更|記入|直して|修正|作成|メモ|消し|削除|しないで|連続|ストリーク/.test(s)) return;
	const books = reading.test(s);
	const type = /勉強|学習|教科|科目/.test(s) ? 'study' : /運動|筋トレ|トレーニング/.test(s) ? 'exercise' : /作業/.test(s) ? 'work' :
		/映画|鑑賞/.test(s) ? 'movie' : /ゲーム/.test(s) ? 'game' : undefined;
	if (!books && (!type || !/何分|何時間|ど(?:れ|の)(?:ぐ|く)らい|どれだけ|合計|内訳|集計|何日|何回|記録数|(?:勉強|学習|運動|作業|鑑賞|プレイ)(?:の)?時間|時間帯別/.test(s))) return;
	if (!books && /(?:\d+|半)(?:時間|分)/.test(s) && !/比較|比べ|集計|何回|何日/.test(s)) return;
	const subjectFilter = words[0] ?? (type === 'study' ? s.match(schoolSubject)?.[0] : undefined);
	const base: Intent = { kind: 'activityReport', list: true, verb: 'list', type, subjectFilter };
	const months = s.match(/(\d+)(?:か|ヶ|カ|ケ|箇)月/);
	const compare = comparisons.find(([last, current]) => s.includes(last) && (s.includes(current) || /より|比較|比べ/.test(s)));
	const group = /教科別|科目別|教科ごと|科目ごと|分野別|内訳|一番.*(?:教科|科目)/.test(s) ? 'subjects' :
		/曜日別|曜日ごと|何曜日/.test(s) ? 'weekdays' : /時間帯|何時台/.test(s) ? 'hours' :
		/日別|日ごと|一日ずつ|毎日|日毎|日単位/.test(s) ? 'daily' : monthly.test(s) ? 'months' : 'total';
	if (books || (group === 'months' && !subjectFilter && (months || !/月|日|週|年/.test(s.replace(monthly, ''))))) {
		const thisMonth = /今月/.test(s);
		const lastMonth = /先月/.test(s);
		if (words.length || (books && /日|週|年|\d+月/.test(s))) return { kind: 'unsupported' };
		return { ...base, field: books ? 'books' : 'monthly', count: months ? Number(months[1]) : lastMonth ? 2 : thisMonth ? 1 : 6,
			filterDate: !compare && lastMonth ? dateRange('先月', now).from.slice(0, 7) : undefined };
	}
	if (type === 'movie' || type === 'game') return;
	if (compare) {
		if (group !== 'total' && group !== 'subjects') return { kind: 'unsupported' };
		const previous = dateRange(compare[0], now);
		const current = dateRange(compare[1], now);
		return { ...base, field: group === 'subjects' ? 'subjectCompare' : 'compare', from: previous.from, date: current.from, to: current.to };
	}
	const range = dateRange(s, now);
	if (range.invalid) return { ...base, invalid: true };
	return { ...base, field: group, from: range.from || undefined, to: range.to || undefined };
}
