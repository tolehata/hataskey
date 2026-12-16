/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask の保存形式で使う通知時刻と、同じ長さを表す入力のゆれ。
export const reminderOffsets = Object.freeze({ quarter: '15分前', half: '30分前', hour: '1時間前', day: '1日前' });

export function reminderOffset(input) {
	return input === '60分前' ? reminderOffsets.hour : input === '24時間前' ? reminderOffsets.day : input;
}

// ここでは依頼を解析するだけで、書き込みは行わない。命令部分だけを正規化し、名前や本文の記号、改行、入れ子の引用、全角文字を保つ。
function readInstruction(raw) {
	const pairs = { '「': '」', '『': '』', '“': '”', '"': '"', '＂': '＂', '｢': '｣' };
	const spans = [];
	let offset = 0,
		text = '',
		plain = '',
		balanced = true;
	const add = (part) => {
		const value = part.normalize('NFKC');
		text += value;
		plain += value;
	};
	for (let i = 0; i < raw.length; i++) {
		const open = raw[i],
			close = pairs[open];
		if (!close) continue;
		add(raw.slice(offset, i));
		const start = text.length;
		let j = i + 1,
			depth = 1;
		for (; j < raw.length; j++) {
			if (raw[j] === close) {
				if (!--depth) break;
			} else if (raw[j] === open) depth++;
		}
		if (depth) {
			balanced = false;
			text += raw.slice(i);
			offset = raw.length;
			break;
		}
		const content = raw.slice(i + 1, j);
		text += open.normalize('NFKC') + content + close.normalize('NFKC');
		spans.push({ start, end: text.length, value: content.trim() });
		plain += ' ';
		i = j;
		offset = j + 1;
	}
	add(raw.slice(offset));
	return { text, plain, spans, words: spans.map((span) => span.value), balanced };
}

const two = (value) => String(value).padStart(2, '0');
const calendarDay = (d) => [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-');

export const calendarDate = /(?:([0-9]{4})[年\/.-])?(\d{1,2})[月\/.-](\d{1,2})日?|明後日|あさって|明日|あした|今日|きょう|本日|一昨日|おととい|昨日|きのう|(?:(来週|今週)の?)?([月火水木金土日])曜(?:日)?/;
export const calendarTime = /(午前|午後)?\s*(\d{1,2})(?:時(?!間)(?:(半)|(\d{1,2})分?)?|:(\d{1,2}))/;

function eventDraft(input, quoted, now) {
	let date = '',
		time = '',
		rest = input;
	const when = calendarDate.exec(input);
	if (when) {
		const [, y, m, d, week, weekday] = when;
		const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
		if (m) {
			const year = y ? +y : day.getFullYear() + Number(+m < day.getMonth() + 1 || (+m === day.getMonth() + 1 && +d < day.getDate()));
			day.setFullYear(year, +m - 1, +d);
			if (day.getDate() === +d && day.getMonth() + 1 === +m) date = calendarDay(day);
		} else {
			const delta = weekday ? '月火水木金土日'.indexOf(weekday) - ((day.getDay() + 6) % 7) : 0;
			const offset = weekday
				? week === '来週'
					? delta + 7
					: week
						? delta
						: (delta + 7) % 7
				: /明後日|あさって/.test(when[0])
					? 2
					: /明日|あした/.test(when[0])
						? 1
						: /一昨日|おととい/.test(when[0])
							? -2
							: /昨日|きのう/.test(when[0]) ? -1 : 0;
			day.setDate(day.getDate() + offset);
			date = calendarDay(day);
		}
		rest = rest.replace(when[0], ' ');
	}
	const clock = calendarTime.exec(rest);
	if (clock) {
		const h = +clock[2],
			minutes = clock[3] ? 30 : Number(clock[4] || clock[5] || 0);
		const hours = clock[1] ? (h % 12) + (clock[1] === '午後' ? 12 : 0) : h;
		if (hours < 24 && minutes < 60 && (!clock[1] || h <= 12)) time = two(hours) + ':' + two(minutes);
		rest = rest.replace(clock[0], ' ');
	}
	const title = quoted || stripPrompt(rest.replace(/hatask|カレンダー|スケジュール|予定|イベント/gi, ' '));
	return { kind: 'event', title, date, time };
}

function stripPrompt(raw) {
	return raw
		.replace(/(?:作成|追加|登録)(?:して)?\s*:\s*/u, ' ')
		.replace(
			/(?:追加|登録|作成|入れ|申請|つくっ|作っ|いれ|お願い|入れて|入れる)(?:する|したい|し|て|てほしい|ください|ほしい|ます|たい|です)*[。!！\s]*$/u,
			'',
		)
		.replace(/^(?:(?:について|という|として|から|へ|に|の|を|で|は|と|、|:|\s))+/u, '')
		.replace(/(?:(?:について|という|として|へ|に|の|を|で|は|と|、|:|\s))+$/u, '')
		.trim();
}

function interpret(text, now = new Date()) {
	const { text: value, plain, words, balanced } = readInstruction(text.trim());
	if (!balanced) return { kind: 'unsupported' };
	const quoted = words[0] || '',
		body = plain.trim();
	const wantsLink = /ウィザード|リンク|追加できる場所|申請できる場所|作成できる場所|フォームを開/.test(body);
	const wantsList = !wantsLink && !/追加|登録|作成|入れて|作って/.test(body) && /一覧|見せて|確認|教えて|を表示|ある[?？]/.test(body);
	const search = /検索|探|さが|どこ|見つけ|教えて|調べ|見せ|知りたい|表示|search/i;
	const searchTerm = (pattern) => {
		if (quoted) return quoted;
		return stripPrompt(
			body
				.replace(pattern, ' ')
				.replace(
					/検索(?:する|したい|して|を|し)?|(?:探|さが)(?:して|す|したい)|どこ|見つけて|教えて|調べて|見せて|開いて|知りたい|表示|search|ください|ほしい|ですか|[?。!]/gi,
					' ',
				)
				.replace(/さん|@/g, ' ')
				.trim(),
		);
	};
	const post = /ノート|投稿|ポスト|notes?/gi;
	const member = /ユーザ(?:ー)?|アカウント|users?/gi;
	if (/設定|settings?/i.test(body) && (!quoted || !body.match(post) || /の設定|設定を/.test(body))) return { kind: 'settings', query: searchTerm(/設定|settings?/gi) };
	if (search.test(body) && body.match(post)) return { kind: 'posts', query: searchTerm(post) };
	if (body.match(member) || /^@[a-z0-9_]+$/i.test(body) || (/@|さん/.test(body) && search.test(body))) return { kind: 'users', query: searchTerm(member) };
	if (/絵文字|emoji/i.test(body)) {
		const direct = /追加|登録|管理/.test(body) && !/申請|リクエスト/.test(body);
		const title =
			quoted.replace(/^:|:$/g, '') || /:([a-z0-9_]+):/i.exec(value)?.[1] || /[a-z0-9_]+/i.exec(body.replace(/hatafeed|emoji/gi, ''))?.[0] || '';
		return { kind: direct ? 'add' : 'request', title };
	}
	if (/イシュー|不具合を報告|issue/i.test(body)) {
		if (wantsList) return { kind: 'issue', list: true };
		const title = quoted || (wantsLink ? '' : stripPrompt(body.replace(/hatafeed|イシュー|issue|不具合を報告/gi, ' ')));
		return { kind: 'issue', title };
	}
	if (/hatask(?!ey)|カレンダー|イベント|予定|スケジュール/i.test(body)) {
		const draft = eventDraft(body, quoted, now);
		if (wantsList) return { kind: 'event', date: draft.date, list: true };
		if (wantsLink && !quoted) draft.title = '';
		return draft;
	}
	if (/recap|ふり返り|振り返り/i.test(body)) return { kind: 'recap' };
	if (search.test(body) && searchTerm(post)) return { kind: 'posts', query: searchTerm(post) };
	return { kind: 'help' };
}

export { interpret, calendarDay, eventDraft, stripPrompt, readInstruction };
