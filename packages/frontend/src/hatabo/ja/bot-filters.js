/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readInstruction } from './intents.js';

// 解析時はタイムラインを取得しない。参照元の制限は対象の選択時と実行直前にも確認する。
const forbiddenFeed =
	/(?:グローバル|トレンド|世界タイムライン|人気(?:の)?(?:ノート|投稿|タイムライン)|global|trending|trend(?:s|tl)?|(?:^|[^a-z])g[ -]?tl(?:[^a-z]|$))/iu;
const filterText = readInstruction;

function restrictedPrompt(raw) {
	const value = raw.normalize('NFKC').toLowerCase();
	const plain = filterText(value).plain;
	// 引用した名前だけでは参照の依頼と見なさない。「読んで」などを伴う場合は参照元の制限を適用する。
	if (
		forbiddenFeed.test(plain) ||
		(forbiddenFeed.test(value) && /タイムライン|tl|投稿を検索|ノートを検索|読んで|読み込|リノート|見せて|の投稿|のノート/.test(plain))
	) return 'timeline';
	return /リモート|外部(?:の)?(?:投稿|ノート|サーバー?|タイムライン)|連合先|他(?:の)?サーバー?|海外(?:の)?(?:ノート|投稿)/.test(plain)
		? 'external'
		: '';
}

function dateRange(input, now = new Date()) {
	const day = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join('-');
	const shift = (d, amount) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + amount, 12);
	let from = '',
		to = '',
		invalid = false,
		startOfMonth = false;
	const relative = input.match(
		/(?:直近|過去|最近)(?:の)?\s*(\d{1,4})\s*(日|週間|週|か月|ヶ月|カ月)(?:間)?|今日|きょう|本日|昨日|きのう|一昨日|おととい|先週|今週|来週|先月|今月|来月|今年|去年/,
	);
	let rest = input;
	const points = [];
	rest = rest.replace(/(?:(\d{4})[年\/.-])?(\d{1,2})[月\/.-](\d{1,2})日?|今日|きょう|本日|昨日|きのう|一昨日|おととい/g, (token, y, m, d) => {
		if (m) {
			const local = new Date(+(y || now.getFullYear()), +m - 1, +d, 12);
			if (local.getDate() !== +d || local.getMonth() + 1 !== +m || (y && Number(y) < 1000)) invalid = true;
			points.push(day(local));
		} else points.push(day(shift(now, /一昨日|おととい/.test(token) ? -2 : /昨日|きのう/.test(token) ? -1 : 0)));
		return ' ';
	});
	if (points.length) {
		if (points.length > 2) invalid = true;
		if (points.length === 2) {
			[from, to] = points;
		} else if (/以前|まで/.test(rest)) to = points[0];
		else if (/以降|から/.test(rest)) from = points[0];
		else from = to = points[0];
	} else if (relative) {
		rest = rest.replace(relative[0], ' ');
		const [token, n, unit] = relative;
		if (n) {
			if (Number(n) < 1) invalid = true;
			const start = shift(now, 0);
			if (unit.endsWith('月')) start.setMonth(start.getMonth() - Number(n));
			else start.setDate(start.getDate() - (unit === '日' ? 1 : 7) * Number(n) + 1);
			from = day(start);
			to = day(now);
		} else if (/週/.test(token)) {
			const monday = shift(now, (-(now.getDay() + 6) % 7) + (token === '先週' ? -7 : token === '来週' ? 7 : 0));
			from = day(monday);
			to = day(shift(monday, 6));
		} else if (/年/.test(token)) {
			const year = now.getFullYear() - (token === '去年' ? 1 : 0);
			from = year + '-01-01';
			to = year + '-12-31';
		} else {
			startOfMonth = true;
			const offset = token === '先月' ? -1 : token === '来月' ? 1 : 0;
			from = day(new Date(now.getFullYear(), now.getMonth() + offset, 1));
			to = day(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0));
		}
	}
	if (!startOfMonth && !points.length && !relative) {
		rest = rest.replace(/(?:(\d{4})年)?(\d{1,2})月/g, (_, year, m) => {
			if (+m < 1 || +m > 12 || from) invalid = true;
			from = day(new Date(Number(year || now.getFullYear()), +m - 1, 1));
			to = day(new Date(Number(year || now.getFullYear()), +m, 0));
			return ' ';
		});
	}
	return { from, to, invalid: invalid || !!(from && to && from > to), rest };
}

function noteFilters(input, now = new Date()) {
	const { plain, words } = filterText(input);
	const range = dateRange(plain, now);
	let text = range.rest,
		who = '',
		host = '',
		scope = 'local';
	if (/ホーム|htl/i.test(text)) scope = 'home';
	else if (/ローカル(?:タイムライン|[ \u3000]*(?:の|で|から))|ltl/i.test(text)) scope = 'ltl';
	const handle = /@([a-z0-9_]+)(?:@([a-z0-9_.-]+))?/i.exec(text);
	if (handle) {
		who = handle[1];
		host = handle[2] || '';
		text = text.replace(handle[0], ' ');
	}
	const domain = /(?:^|[\s:：\/@]|サーバー?)([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=$|[^\w.-])/i.exec(text);
	if (domain) {
		host = domain[1];
		text = text.replace(domain[0], ' ');
	}
	text = text.replace(/(?:ユーザ[ー]?(?:名)?|投稿者|対象者)\s*[:=]\s*([ぁ-んァ-ン一-龠a-zA-Z0-9_]+)/gu, (_, name) => {
		who = name.replace(/さん$|の(?:ノート|投稿).*$/g, '');
		return ' ';
	});
	text = text.replace(/(?:サーバー?(?:名)?)\s*[:=]\s*([^\s、,]+)/gu, (_, name) => {
		host = name.replace(/の(?:ノート|投稿).*$/, '');
		return ' ';
	});
	text = text.replace(
		/(?:ホーム|ローカル|タイムライン|HTL|LTL|全て|すべて|全件|このサーバー?|自サーバー?|サーバー?内|検索範囲|対象ユーザ(?:ー)?|期間|日付|投稿日|キーワード|を含(?:む|んだ)|に投稿された|の間|から|まで|以降|以前|[〜~]|[:=])/gi,
		' ',
	);
	const person = /(?:^|\s|の|で|に)([ぁ-んァ-ン一-龠a-z0-9_]{1,32}?)さん(?:の|が|を|$|\s)/iu.exec(text);
	if (person) {
		who = person[1].replace(/^(?:の|で|に)+/, '');
		text = text.replace(person[0], ' ');
	}
	const server = /(?:^|\s|の|で|に)([^\s]+?)サーバー?(?:の|で|を|$|\s)/u.exec(text);
	if (server) {
		host = server[1].replace(/^(?:の|で|に)+/, '');
		text = text.replace(server[0], ' ');
	}
	const query =
		words.join(' ') ||
		text
			.replace(
				/(?:の|が|を|で|に)?(?:ノート|投稿|ポスト|notes?|検索|探して|見つけて|探す|見せて|一覧|表示|教えて|調べて|読み込んで|読んで|してください|して|ください|ほしい|お願い|最新|最近|[。?!])/gi,
				' ',
			)
			.split(/\s+/)
			.map((t) => t.replace(/^(の|に|で|を)+|(の|に|で|を)+$/g, ''))
			.filter(Boolean)
			.join(' ');
	return { scope, who, host, query, from: range.from, to: range.to, invalid: range.invalid };
}

export { restrictedPrompt, noteFilters, dateRange };
