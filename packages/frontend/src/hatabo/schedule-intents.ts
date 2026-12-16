/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { dateRange } from './ja/bot-filters.js';
import { eventDraft, readInstruction } from './ja/intents.js';
import { day } from './core.js';
import type { Intent } from './types.js';

// 「9時から」の「から」を期間の始まりと誤認しないよう、先に時刻を取り出す。
const clock = /(?:午前|午後)?\d{1,2}(?:時(?!間)(?:半|\d{1,2}分?)?|:\d{1,2})/g;
const task = /タスク|todo|やること|やる事|やるべきこと/i;
const event = /予定|カレンダー|スケジュール|イベント/;
// 「来週の月曜から金曜」の後半も同じ週として解釈する。
export function schedulePeriod(s: string, now: Date) {
	let week = '';
	const dates = s.replace(/明後日|あさって|明日|あした|(?:(来週|今週)の?)?[月火水木金土日]曜(?:日)?/g, (token, prefix) => {
		if (prefix) week = prefix;
		return eventDraft(!prefix && token.includes('曜') ? week + token : token, '', now).date;
	});
	const span = dateRange(dates, now);
	return { from: span.from || undefined, to: span.to || undefined, invalidDate: span.invalid };
}

export function scheduleIntent(raw: string, now: Date): Intent | undefined {
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.replace(/[\s。！!、,]/gu, '');
	if (!balanced || words.length || /タイムライン|ノート|投稿|ユーザー|共有|公開|イシュー|通知|フォルダー?|サブタスク|設定|検索範囲|テンプレ|他の人|@/.test(s)) return;
	const tasks = task.test(s);
	const events = event.test(s);
	const slots = /空き(?:時間|枠|がある|ある|は)|空い(?:ている|てる)(?:時間|ところ|枠)|いつ(?:が)?(?:空いて|あいて)|すきま時間|空いてる[?？]?$/.test(s) && !/お?腹|おなか/.test(s);
	const conflicts = events && /かぶ|被[りっる]|重な|ダブ|重複|バッティング/.test(s);
	const overview = tasks && events || /(?:今日|きょう|本日|明日|あした|明後日|あさって)(?:の|は)?(?:やること|やる事|やるべきこと)(?:を|って|は|[?？]|$)/.test(s);
	const overdue = /期限(?:が|を|の)?(?:切れ|過ぎ|超過|すぎ)|締(?:め)?切(?:り)?(?:を|が)?(?:過ぎ|すぎ)|遅れている/.test(s);
	const undated = /(?:期限|締切|締め切り)(?:の|が)?(?:なし|無い|ない|未設定)/.test(s);
	const priority = /最優先|優先(?:度|順位)(?:の|が|は)?高|急ぎ/.test(s) ? 'high' : /優先度(?:の|が|は)?低/.test(s) ? 'low' : /優先度(?:の|が|は)?中/.test(s) ? 'medium' : undefined;
	if (!slots && !conflicts && !overview && !(tasks && (overdue || undated || priority))) return;
	if (/作成|予定を入れ|追加|登録|にして|完了して|変え|変更|編集|移動|取り消|削除|消し|作って|つくって|記録して|キャンセル|通知|確保|予約|を入れて|しないで|やめて/.test(s)) return;
	if (!slots && !conflicts && !overview && !/教え|表示|見せ|みせ|一覧|ある|残っ|確認|いくつ|何件|だけ|[?？]|(?:タスク|todo)$/.test(s)) return;
	const times = s.match(clock) ?? [];
	const range = schedulePeriod(s.replace(clock, ''), now);
	if (!slots && !conflicts && !overview) {
		return { kind: 'task', verb: 'list', list: true, field: overdue ? 'overdue' : undated ? 'undated' : undefined,
			onlyDone: !overdue && /完了済|終わった/.test(s), priority, ...range };
	}
	const today = day(now);
	const from = range.from || range.to || today;
	const to = range.to || from;
	const base: Intent = { kind: 'schedule', list: true, verb: 'list', from, to, invalidDate: range.invalidDate };
	if (!slots && !conflicts) return { ...base, field: 'overview' };
	const values = times.map((t, i) => {
		if (t === '24時' || t === '24:00') return '24:00';
		const afternoon = i === 1 && times[0]?.startsWith('午後') && /^(?:0?[1-9]|1[01])(?:時|:)/.test(t);
		return eventDraft(afternoon ? '午後' + t : t, '', now).time;
	});
	const until = times.length === 1 && /^(?:まで|以前|より前)/.test(s.slice(s.indexOf(times[0]) + times[0].length));
	const time = (!until && values[0]) || (/午後/.test(s) && !times.length ? '12:00' : '00:00');
	const end = values[until ? 0 : 1] || (/午前/.test(s) && !times.length ? '12:00' : '24:00');
	const duration = s.replace(clock, '').match(/(\d+)時間(半)?(?:(\d+)分)?|(\d+)分/);
	const minutes = duration ? Number(duration[1] || 0) * 60 + (duration[2] ? 30 : 0) + Number(duration[3] || duration[4] || 0) : 1;
	const invalid = values.includes('') || times.length > 2 || time >= end || minutes < 1 || minutes > 1440;
	return { ...base, field: slots ? 'gaps' : 'overlaps', time, end, minutes, invalid };
}
