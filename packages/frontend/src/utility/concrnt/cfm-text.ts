/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// CFM（Concrnt Flavored Markdown）を書く側の小道具。構文を読む `@concrnt/cfm` は使わない。
// 投稿フォームから起動のときに読まれるので、読む側（cfm.ts）と分けておく。

/** 記法を崩すために差し込む幅ゼロの空白（U+200B）。 */
export const CONCRNT_CFM_ZWSP = '​';

const URL_AT = /https?:\/\/[^ \u3000\n]+/y;
const EMOJI_AT = /:[a-zA-Z0-9_]+:/y;

/**
 * 字が CFM の記法として読まれないようにする。CFM に逃がす書き方は無いので、
 * 記法になる所にだけ幅ゼロの空白を差し込む（`*`・`` ` ``・URL の中で割れない所の `[` は、記法になるときだけ全角の `＊`・`｀`・`［` に替える）。
 * 読んだ結果は Text・Line・newline・URL・Emoji だけになる。URL と `:name:` の絵文字はそのまま残す。
 */
export function escapeConcrntCfmText(text: string): string {
	// URL と「:name:」の絵文字は 1 つの塊として、中を触らない。
	// 「:http://」は絵文字の「:http:」が先に読まれて URL にならないので、左から順に切り出して合わせる。
	type Token = { url: true; s: string; i: number } | { url: false; s: string; i: number };
	const tokens: Token[] = [];
	for (let i = 0; i < text.length;) {
		if (text[i] === 'h') {
			URL_AT.lastIndex = i;
			const m = URL_AT.exec(text);
			if (m) {
				tokens.push({ url: true, s: m[0], i });
				i += m[0].length;
				continue;
			}
		}
		if (text[i] === ':') {
			EMOJI_AT.lastIndex = i;
			const m = EMOJI_AT.exec(text);
			if (m) {
				tokens.push({ url: true, s: m[0], i });
				i += m[0].length;
				continue;
			}
		}
		tokens.push({ url: false, s: text[i], i });
		i++;
	}

	// `*`（斜体・太字）は 1 行に 2 つ以上、`` ` ``（コード）は本文に 2 つ以上あるときだけ記法になる。
	const starsPerLine: number[] = [0];
	const starsOutside: number[] = [0];
	let backticks = 0;
	let backticksOutside = 0;
	for (const t of tokens) {
		if (t.url) {
			// 囲みの中の「@abchttp://…」は URL として読まれず、URL の中の「*」「`」も閉じの印になる。
			// 外にある印だけ替えられるので、URL の中の印も数に入れる。
			backticks += t.s.split('`').length - 1;
			starsPerLine[starsPerLine.length - 1] += t.s.split('*').length - 1;
			continue;
		}
		if (t.s === '\n') {
			starsPerLine.push(0);
			starsOutside.push(0);
		} else if (t.s === '*') {
			starsPerLine[starsPerLine.length - 1]++;
			starsOutside[starsOutside.length - 1]++;
		}
		if (t.s === '`') {
			backticks++;
			backticksOutside++;
		}
	}

	// 「[」の次の「]」が URL の中にあって「](」と続くときは、URL の中を割れないので「[」のほうを全角にする。
	const brokenOpen = new Set<number>();
	for (let k = 0; k < tokens.length; k++) {
		if (tokens[k].url || tokens[k].s !== '[') continue;
		for (let j = k + 1; j < tokens.length; j++) {
			const u = tokens[j];
			if (u.url) {
				const at = u.s.indexOf(']');
				if (at >= 0) {
					if (u.s[at + 1] === '(') brokenOpen.add(k);
					break;
				}
			} else if (u.s === ']') {
				break;
			}
		}
	}

	let out = '';
	let line = 0;
	let bracketSeen = false;
	for (let k = 0; k < tokens.length; k++) {
		const t = tokens[k];
		if (t.url) {
			out += t.s;
			continue;
		}
		const c = t.s;
		const prev = t.i > 0 ? text[t.i - 1] : undefined;
		const next = t.i + 1 < text.length ? text[t.i + 1] : undefined;
		const lineStart = prev === undefined || prev === '\n';
		switch (c) {
			case '\n':
				line++;
				out += c;
				break;
			case '*':
				out += starsOutside[line] >= 1 && starsPerLine[line] >= 2 ? '＊' : c;
				break;
			case '`':
				out += backticksOutside >= 1 && backticks >= 2 ? '｀' : c;
				break;
			case '~':
			case '|':
				// 「~~」「||」の囲みは、並んだ 2 字の間を割る。
				out += next === c ? c + CONCRNT_CFM_ZWSP : c;
				break;
			case '[':
				bracketSeen = true;
				out += brokenOpen.has(k) ? '［' : c;
				break;
			case '(':
				// 「[…](」（リンク・画像）は「](」の間を割る。
				out += prev === ']' && bracketSeen ? CONCRNT_CFM_ZWSP + c : c;
				break;
			case '#':
				// 見出し（行頭の「# 」）とタグ（行頭か空白の後の「#字」）は、「#」の前を割る。
				if (lineStart ? (next !== undefined && next !== '\n') : (prev === ' ' && next !== undefined && next !== ' ' && next !== '\n' && next !== '#')) {
					out += CONCRNT_CFM_ZWSP + c;
				} else {
					out += c;
				}
				break;
			case '@':
				out += (lineStart || prev === ' ') && next !== undefined && /[a-zA-Z0-9@]/.test(next) ? CONCRNT_CFM_ZWSP + c : c;
				break;
			case '>':
				out += lineStart && next === ' ' ? CONCRNT_CFM_ZWSP + c : c;
				break;
			case '<': {
				const rest = text.slice(t.i + 1, t.i + 11);
				const hit = rest.startsWith('emojipack') || (lineStart && (rest.startsWith('details>') || rest.startsWith('marquee>')));
				out += hit ? c + CONCRNT_CFM_ZWSP : c;
				break;
			}
			default:
				out += c;
		}
	}
	return out;
}

/**
 * 書く側の記法。中に入れる字は、呼ぶ側が先に `escapeConcrntCfmText` で逃がしておく（ここでは逃がさない）。
 */
export const CONCRNT_CFM_INLINE = {
	bold: (s: string): string => `**${s}**`,
	italic: (s: string): string => `*${s}*`,
	strike: (s: string): string => `~~${s}~~`,
	inlineCode: (s: string): string => `\`${s}\``,
	quote: (s: string): string => `> ${s}`,
	codeBlock: (code: string, lang?: string): string => `\`\`\`${lang ?? ''}\n${code}\n\`\`\``,
	link: (alt: string, url: string): string => `[${alt}](${url})`,
};
