/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction, calendarDay, calendarDate, calendarTime, eventDraft } from './intents.js';
import { dateRange } from './bot-filters.js';

// 対応する項目だけを抽出し、名前に含まれる「削除」「ストップ」などは文字列のまま扱う。
const recordInstruction = readInstruction;
const quotedWords = (s) => recordInstruction(s).words;
const unquoteCommand = (s) => recordInstruction(s).plain.trim();
const priorityWord = /(?:大至急|至急|最優先|急ぎ|早急|緊急|優先度(?:を|は|が|:|=)?\s*高め?|高優先度)(?:の|で|に|です|な)?/;
const laterWord = /(?:急ぎではない|急ぎじゃない|急がない|急ぎません|急ぎでない|優先度(?:を|は|が|:|=)?\s*低め?|低優先度)(?:の|で|に|な)?/;

function mealStatement(raw, now) {
	const s = unquoteCommand(raw);
	if (
		/タスク|todo|やること|学習|読書|勉強|教科|目標|絵文字|ノート|予定|投稿|検索|知りたい|見せて|教えて|さん|友だち|友達|子供|子ども|昨日から|朝から|何を|何食べ|[?？]|編集|取り消|変更|削除|消して|修正|設定|イシュー|書き出|エクスポート/.test(
			s,
		)
	) return;
	const ate =
		/(?:食べた|食べました|食べられた|たべた|たべました|食った|いただきました|食べられなかった|抜いた|食べなかった|飲んだ|飲みました|ごちそうさま)(?:よ|んだ|んです|な|けど|から|ので|んだけど|のを)?(?:[、, \u3000]*(?:ごはん|食事|それ)?(?:を)?(?:記録|登録|メモ)(?:して|しといて|してください|しておいて)?)?[!！。~〜]*$/;
	const slotExp =
		/(?:朝(?:ごはん|ご飯|食|飯)?|モーニング|お?昼(?:ごはん|ご飯|食|飯)?|ランチ|夕(?:ごはん|ご飯|食|飯)|夜(?:ごはん|ご飯|食|飯)?|晩(?:ごはん|ご飯|飯)|ディナー|間食|おやつ|夜食)/;
	const period = s.match(slotExp)?.[0];
	const foodLabel = /ご飯|ごはん|食事|ランチ|朝食|昼食|夕食|朝飯|昼飯|夕飯|晩飯|間食|夜食|おやつ/;
	const statement = ate.test(s) || (!!period && /(?:朝|昼|夜|ご飯|ごはん|朝食|昼食|夕食|ランチ|間食|おやつ)は.+(?:だった|でした)/.test(s));
	if (!statement && !foodLabel.test(s)) return;
	if (
		!ate.test(s) &&
		!(period && /(?:記録|メモ|登録|追加|食べたよ|(?:ごはん|ご飯|朝食|昼食|夕食|ランチ|おやつ|お?昼|朝|夜)は.+(?:だった|でした)?)/.test(s))
	) return;
	if (!ate.test(s) && /(?:したい|食べたい|行きたい|食べる予定|何|ほしい|したら|食べよう|かも|かな|食べに行|どうしよう)/.test(s)) return;
	if (/ごはん|ご飯|食事/.test(s) && !period && !ate.test(s)) return;
	const range = dateRange;
	const { from, to, invalid, rest } = range(s, now);
	const day = calendarDay;
	const slot = /朝|モーニング/.test(period) ? '朝' : /昼|ランチ/.test(period) ? '昼' : /おやつ|間食/.test(period) ? '間食' : period ? '夜' : '';
	const negative = /食べられなかった|抜いた|食べなかった/.test(s);
	const level = negative ? '食べられなかった' : /少し|ちょっと/.test(s) ? '少しだけ' : '食べられた';
	let title =
		quotedWords(raw).join('と') ||
		rest
			.replace(ate, '')
			.replace(/^(?:私|僕|わたし|俺)(?:は|が)/, '')
			.replace(/さっき|先ほど|ついさっき|今しがた/, '')
			.replace(slotExp, ' ')
			.replace(/(?:少し(?:だけ)?|ちょっと(?:だけ)?|しっかり|いっぱい)/g, ' ')
			.replace(/(?:記録|メモ|登録|追加)(?:して|してください)?$/, '')
			.replace(/^[\s、,にのはでを]+|[、,\sをにでとは!?！]+$/gu, '')
			.replace(/(?:でした|です|だった)$/, '')
			.replace(/^(?:食べた|食べていた|食べました)(?=.+)/, '');
	if (/^(ご飯|ごはん|食事)$/.test(title) && !ate.test(s)) title = '';
	if (!period && !title && !negative && !foodLabel.test(s)) return;
	return {
		kind: 'meal',
		verb: 'create',
		slot,
		level,
		title,
		statement,
		date: from || day(now),
		invalidDate: !!(invalid || (from && from !== to) || /明日|明後日|先日|さっきから/.test(s)),
	};
}

// 「5日15時の予定を16時に変更」では最初の日時が照合条件、最後の時刻だけが変更値。
// 日付と時刻を別々に先頭から拾うと、変更先を誤ったり開始変更が終了追加になったりする。
const stamp = new RegExp('(?:' + calendarDate.source + ')(?:の?(?:' + calendarTime.source + '))?|' + calendarTime.source, 'gu');
export function plannerChangeTimes(input, plain, now) {
	if (!['edit', 'complete', 'reopen', 'delete', 'restore'].includes(input.verb)) return input;
	return parsePlannerTimes(input, plain, now);
}

// 属性変更・子項目・出欠の日時はすべて対象の指定。値が曖昧な場合は条件を捨てず操作を止める。
export function plannerTarget(plain, now) {
	const fields = parsePlannerTimes({}, plain, now);
	return fields.declined ? null : { filterDate: fields.filterDate, filterTime: fields.filterTime };
}

function parsePlannerTimes(input, plain, now) {
	const s = plain.replace(/\s+/gu, '');
	const parts = [...s.matchAll(stamp)];
	const uncertain = { kind: 'unsupported', declined: true };
	if (!parts.length) return /(?:先週|今週|来週|先月|今月|来月|[0-9]日)(?:の|から|に|へ)/u.test(s) ? uncertain : input;
	const d = { ...input };
	delete d.date;
	delete d.time;
	delete d.end;
	const edit = d.verb === 'edit';
	for (const [index, hit] of parts.entries()) {
		const before = s.slice(0, hit.index);
		const after = s.slice(hit.index + hit[0].length);
		const next = parts[index + 1];
		const gap = next && s.slice(hit.index + hit[0].length, next.index);
		const range = gap && /^(?:から|〜|~)$/.test(gap) && (gap !== 'から' || s.slice(next.index + next[0].length).startsWith('まで'));
		const end = edit && d.kind === 'event' && (/終了(?:時刻|時間)?(?:を|は|が)?$/.test(before) || /^まで/.test(after) || /[〜~]$/.test(before));
		const target = !edit || /^(?:の|にある|に入っている|開始の|予定|タスク|イベント)/.test(after) || (gap === 'から' && !range);
		if (gap && /か|または|もしくは|あるいは|と$/.test(gap.replace(/^から$/, ''))) return uncertain;
		if (edit && !target && !end && !range && !/^(?:に|へ|で|まで|から)/.test(after) &&
			!/(?:日付|日時|開始|時刻|時間|期限|締切|締め切り|期日)(?:を|は|が)?$/.test(before)) return uncertain;
		const { date, time } = eventDraft(hit[0], '', now);
		if ((calendarDate.test(hit[0]) && !date) || (calendarTime.test(hit[0]) && !time)) return uncertain;
		if (date) {
			const key = target ? 'filterDate' : 'date';
			if (d[key] || end) return uncertain;
			d[key] = date;
		}
		if (time) {
			const key = target ? 'filterTime' : end ? 'end' : 'time';
			if (d[key]) return uncertain;
			d[key] = time;
		}
	}
	return d;
}

function recordDetails(base, raw, now) {
	const d = { ...base },
		k = d.kind;
	if (d.list && ['event', 'task', 'log', 'session'].includes(k)) {
		const range = dateRange;
		const { from, to, invalid } = range(unquoteCommand(raw), now);
		if (from || to) {
			d.verb = 'list';
			d.from = from;
			d.to = to;
			d.invalidDate = invalid;
			delete d.date;
		}
		return d;
	}
	if (d.list || !['task', 'log', 'meal', 'event', 'book', 'media', 'session', 'goal', 'subject', 'memo', 'bookmark', 'issue', 'add'].includes(k)) return d;
	const words = quotedWords(raw),
		s = unquoteCommand(raw);
	const assign = (key, label) => {
		const token = new RegExp('(?:' + label + ')(?:を|は|に|が|:|=)?\\s*$', 'u');
		const value = recordInstruction(raw).spans.find((part) => token.test(raw.slice(0, part.start)))?.value;
		if (!value) return;
		if (words.includes(value) && d.title === value && words[0] !== value && key !== 'title') d.title = '';
		d[key] = value;
	};
	if (k === 'task' || k === 'issue') {
		if (laterWord.test(s)) d.priority = '低';
		else if (priorityWord.test(s)) d.priority = '高';
		if (k === 'issue' && (!d.verb || d.verb === 'create')) {
			if (!words[0]) d.title = (d.title || '').replace(laterWord, '').replace(priorityWord, '').trim();
			const category = s.match(/不具合|改善|新機能の提案|その他/);
			if (category) d.category = category[0];
			assign('description', '説明|内容|本文');
		}
		if (k === 'task' && d.verb === 'create' && !words[0]) {
			d.title = (d.title || '')
				.replace(laterWord, '')
				.replace(priorityWord, '')
				.replace(/(?:作りたい|つくりたい|にして|メモして)$/, '')
				.replace(/(?:の|を)?(?:期限|締め切り|締切|までに|まで|高め|[、,])|^(?:に|で|を|の)|(?:の|を|に|で|優先度)$/g, '')
				.trim()
				.replace(/^(?:に|で|を|の)\s*/, '');
		}
	}
	if (k === 'event' || k === 'task') {
		if (k === 'event' && (!d.verb || d.verb === 'create')) {
			const clocks = s.match(new RegExp(calendarTime.source, 'g')) || [];
			if (clocks[1]) {
				d.end = eventDraft(clocks[1], '', now).time;
				d.invalidEnd = !d.end || d.end <= d.time || clocks.length > 2;
				if (!words[0] && !d.verb) d.title = eventDraft(s.replace(clocks[1], ' ').replace(/まで|から|〜|~/g, ' '), '', now).title;
			}
		}
		if (k === 'task' && !words[0] && d.verb === 'create' && /^\d{1,4}[月/.-]/.test(d.title || '')) d.title = d.title.replace(/^(?:\d{4}[年/.-])?\d{1,2}[月/.-]\d{1,2}日?(?:までに|に|が)?/, '').trim();
	}
	if (k === 'task' || k === 'event' || k === 'log' || k === 'goal' || k === 'session' || k === 'bookmark') assign('description', 'メモ|説明|備考|感想');
	if (k === 'log' || k === 'session') {
		assign('description', 'ひとこと|一言|コメント欄|本文');
		if (d.verb === 'create' && k === 'log' && d.description && d.description === d.title) d.title = d.subject || '';
	}

	if (k === 'add' && d.verb === 'edit') {
		assign('aliases', '別名|エイリアス');
		assign('category', 'カテゴリー?');
		assign('license', 'ライセンス');
	}
	if (k === 'book') {
		assign('author', '著者|作者');
		if (/お気に入り/.test(s)) d.favorite = !/解除|外す|外し/.test(s);
		if (/おすすめ/.test(s)) d.recommend = !/解除|外す|外し/.test(s);
		if (/読書中/.test(s)) d.status = '読書中';
	}
	if (k === 'media') {
		assign('creator', '制作者|作者|監督');
		assign('genres', 'ジャンル');
		assign('platforms', 'プラットフォーム');
		assign('review', '感想|レビュー');
		assign('description', 'あらすじ');
		assign('originalTitle', '原題');
		assign('developer', '開発元|開発会社');
		assign('publisher', '発売元|販売元');
		assign('highlights', '見どころ|見所');
		assign('officialUrl', '公式URL|公式サイト');
		assign('primaryLanguage', '主言語|言語');
		if (/字幕|吹き替え|吹替|オリジナル音声/.test(s)) d.viewingMode = /字幕/.test(s) ? 'subtitled' : /オリジナル音声/.test(s) ? 'original' : 'dubbed';
		if (/邦画|洋画|共同製作/.test(s)) d.origin = /邦画/.test(s) ? 'domestic' : /洋画/.test(s) ? 'foreign' : 'co_production';
		if (/ネタバレ/.test(s)) {
			const has = !/なし|含まない|外し|解除/.test(s);
			if (/あらすじ/.test(s)) d.synopsisSpoiler = has;
			else if (/見どころ|見所/.test(s)) d.highlightsSpoiler = has;
			else d.spoiler = has;
		}
		if (/上映時間|作品の長さ|収録時間/.test(s)) {
			const duration = Number(s.match(/(\d+)時間/)?.[1] || 0) * 60 + Number(s.match(/(\d+)分/)?.[1] || 0) + (/時間半/.test(s) ? 30 : 0);
			if (duration) d.minutes = duration;
		}
		const release = s.match(/(?:公開日|発売日|リリース日)(?:を|は|:)?\s*(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})/);
		if (release) d.releaseDate = [release[1], release[2].padStart(2, '0'), release[3].padStart(2, '0')].join('-');
		if (/進行中|プレイ中/.test(s)) d.status = '進行中';
		if (/保留|中断|やり込み済み/.test(s)) d.status = s.match(/保留|中断|やり込み済み/)[0];
		const year = s.match(/(\d{4})年/);
		if (year) d.year = +year[1];
	}
	if (k === 'log' || k === 'session') {
		if (k === 'log') {
			assign('subject', '教科|科目');
			if (d.verb === 'create' && !d.title) d.title = d.subject || '';
			if (d.verb === 'edit' && !words.length && /分|時間|削除/.test(s)) {
				const subject = s.match(/英語|数学|国語|理科|社会|読書|歴史|科学|物理|地理|プログラミング|日本語|情報|生物|化学/)?.[0];
				if (subject) {
					d.subjectFilter = subject;
					d.match = '';
				}
			}
			if (d.verb === 'edit' && /に(?:科目|教科)を変更/.test(s) && words[1]) {
				d.subject = words[1];
				d.title = '';
			}
		}
		const range = dateRange;
		const dates = range(s, now);
		if (dates.from) {
			if (
				d.verb === 'delete' ||
				(d.verb === 'edit' &&
					!/(?:実施日|日付|学習日|日時)(?:を|は)|(?:昨日|今日|\d+日)(?:の?\d{1,2}時(?:半|\d+分)?)?に(?:修正|変更|移動)/.test(s))
			) {
				d.filterDate = dates.from;
				delete d.date;
			} else d.date = dates.from;
		}
		if (dates.invalid || (dates.from && dates.from !== dates.to)) d.invalidDate = true;
		if (/ネタバレ/.test(s)) d.spoiler = !/なし|含まない/.test(s);
	}
	if (
		d.verb === 'edit' &&
		!words[1] &&
		words[0] &&
		!d.targetId &&
		/(?:名前|タイトル|書名|名称|タスク名|教科名|科目名|予定名)(?:を|は)\s*[「『"“]/.test(raw)
	) {
		d.title = words[0];
		d.match = '';
	}
	return k === 'event' || k === 'task' ? plannerChangeTimes(d, s, now) : d;
}

export { recordDetails, mealStatement, quotedWords, unquoteCommand };
