/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import cfmRaw from '@concrnt/cfm';
import { describe, expect, test } from 'vitest';
import { CONCRNT_CFM_INLINE, CONCRNT_CFM_ZWSP, escapeConcrntCfmText, parseConcrntCfm } from './cfm.js';
import type { ConcrntCfmNode } from './cfm.js';

function findTypes(nodes: ConcrntCfmNode[], out = new Set<string>()): Set<string> {
	for (const n of nodes) {
		out.add(n.type);
		if ('body' in n && Array.isArray(n.body)) findTypes(n.body, out);
	}
	return out;
}

// 読んだ結果から字を並べ直す。Line は末尾の改行を食うので、末尾の改行は比べるときに落とす。
function flatten(nodes: ConcrntCfmNode[]): string {
	let s = '';
	for (const n of nodes) {
		switch (n.type) {
			case 'Text': s += n.body; break;
			case 'URL': s += n.body; break;
			case 'Emoji': s += `:${n.body}:`; break;
			case 'newline': s += '\n'; break;
			case 'Line': s += flatten(n.body) + '\n'; break;
			default: throw new Error(`unexpected ${n.type}`);
		}
	}
	return s;
}

function normalize(s: string): string {
	return s.split(CONCRNT_CFM_ZWSP).join('').replace(/＊/g, '*').replace(/｀/g, '`').replace(/［/g, '[').replace(/\n+$/, '');
}

// escape の結果を読み手に直接渡し、投げずに読めることを確かめる（parseConcrntCfm は投げると Text に落ちて隠れる）。
function expectParsesWithoutThrow(esc: string): void {
	if (esc === '') return;
	expect(() => cfmRaw.parse(esc), JSON.stringify(esc)).not.toThrow();
}

const ALLOWED = new Set(['Text', 'Line', 'newline', 'URL', 'Emoji']);

describe('parseConcrntCfm', () => {
	test('太字・消し・斜体・隠し・コードを読む', () => {
		const t = findTypes(parseConcrntCfm('**太字** と ~~消し~~ と *斜* と ||隠|| と `code`'));
		for (const k of ['Bold', 'Strike', 'Italic', 'Spoiler', 'InlineCode']) expect(t.has(k)).toBe(true);
	});

	test('画像は Image として url と alt を持つ', () => {
		const r = parseConcrntCfm('![空](https://a.example/b.png)');
		expect(r[0]).toMatchObject({ type: 'Line' });
		const line = r[0] as { body: ConcrntCfmNode[] };
		expect(line.body[0]).toEqual({ type: 'Image', url: 'https://a.example/b.png', alt: '空' });
	});

	test('[alt](url) は alt 付きの URL になる', () => {
		const line = parseConcrntCfm('[見て](https://a.example/)')[0] as { body: ConcrntCfmNode[] };
		expect(line.body[0]).toEqual({ type: 'URL', body: 'https://a.example/', alt: '見て' });
	});

	test('タグ・メンション・絵文字・タイムライン', () => {
		const line = parseConcrntCfm('#写真 @abc :neko: #a@b.example')[0] as { body: ConcrntCfmNode[] };
		expect(line.body).toContainEqual({ type: 'Tag', body: '写真' });
		expect(line.body).toContainEqual({ type: 'Mention', body: 'abc' });
		expect(line.body).toContainEqual({ type: 'Emoji', body: 'neko' });
		expect(line.body).toContainEqual({ type: 'Timeline', body: 'a@b.example' });
	});

	test('見出し・引用は body が配列になる', () => {
		const r = parseConcrntCfm('## 題\n> 引用');
		expect(r[0]).toEqual({ type: 'Heading', level: 2, body: [{ type: 'Text', body: '題' }] });
		expect(r[1]).toEqual({ type: 'Quote', body: [{ type: 'Text', body: '引用' }] });
	});

	test('コードブロックと details', () => {
		const r = parseConcrntCfm('```js\nlet a\n```\n<details>\n<summary>要約</summary>\n中身\n</details>');
		expect(r[0]).toEqual({ type: 'CodeBlock', lang: 'js', body: 'let a' });
		expect(r[1]).toMatchObject({ type: 'Details', summary: { type: 'Summary', body: '要約' } });
		expect((r[1] as { body: ConcrntCfmNode[] }).body[0]).toMatchObject({ type: 'Line' });
	});

	test('summary が無い details は summary が null', () => {
		const r = parseConcrntCfm('<details>\n中身\n</details>');
		expect(r[0]).toMatchObject({ type: 'Details', summary: null });
	});

	test('読み手が投げる入力（0.0.0 の marquee）は本文まるごとの Text に落ちる', () => {
		const body = '<marquee>流れる</marquee>';
		expect(parseConcrntCfm(body)).toEqual([{ type: 'Text', body }]);
	});

	test('空の本文は空の配列', () => {
		expect(parseConcrntCfm('')).toEqual([]);
	});
});

describe('escapeConcrntCfmText', () => {
	test('記法の混ざった字を読んでも、字の並びだけになる', () => {
		const src = '![x](https://a.example/b.png) **y** #z';
		const r = parseConcrntCfm(escapeConcrntCfmText(src));
		const t = findTypes(r);
		for (const k of ['Image', 'Bold', 'Tag']) expect(t.has(k)).toBe(false);
		expect(normalize(flatten(r))).toBe(src);
	});

	test('ふつうの字・URL・絵文字・日本語はそのまま', () => {
		for (const s of ['こんにちは。今日は良い天気', 'https://a.example/x#y?z=*1* で見て', ':neko: かわいい', 'a * b', 'a ` b', 'a ~ b | c', '5 > 3', 'a#b']) {
			expect(escapeConcrntCfmText(s)).toBe(s);
		}
	});

	test('URL の中は触らない', () => {
		const s = 'https://a.example/**x**/[a](b)#c';
		expect(escapeConcrntCfmText(s)).toBe(s);
	});

	test('行頭の見出し・引用・コードフェンス・details・marquee を崩す', () => {
		for (const s of ['# a', '### a', '> a', '```js\nx\n```', '<details>\n<summary>s</summary>\nb\n</details>', '<marquee>a</marquee>', '<emojipack src="https://a.example/p">']) {
			const esc = escapeConcrntCfmText(s);
			expectParsesWithoutThrow(esc);
			const r = parseConcrntCfm(esc);
			for (const k of findTypes(r)) expect(ALLOWED.has(k)).toBe(true);
			expect(normalize(flatten(r))).toBe(s);
		}
	});

	test('marquee は崩れて、読み手が投げない', () => {
		for (const s of ['<marquee>a</marquee>', 'x\n<marquee>流れる</marquee>\ny']) {
			const esc = escapeConcrntCfmText(s);
			expect(esc).not.toBe(s);
			expectParsesWithoutThrow(esc);
			expect(findTypes(parseConcrntCfm(esc)).has('Marquee')).toBe(false);
		}
	});

	test('行頭の字や行の途中のタグ・メンションを崩す', () => {
		const s = '#a @b 見て #c@d.example\n@e';
		const r = parseConcrntCfm(escapeConcrntCfmText(s));
		for (const k of findTypes(r)) expect(ALLOWED.has(k)).toBe(true);
		expect(normalize(flatten(r))).toBe(s);
	});

	test('[a](b) が MDURL にならない', () => {
		const r = parseConcrntCfm(escapeConcrntCfmText('[a](b) と [c]\n(d)'));
		for (const k of findTypes(r)) expect(ALLOWED.has(k)).toBe(true);
	});

	test('細かい混ぜ入力でも、記法が出ず、字が戻る（乱数 4000 通り）', () => {
		const parts = ['*', '**', '***', '~~', '~', '||', '|', '`', '```', '``', '[', ']', '](', '![', '(', ')', '#', '# ', '## ', '> ', '>', '@a', '@', ' ', '  ', '\n', '\n\n', ':a:', ':', 'https://a.example/x', 'http://b/*', '<details>', '<summary>', '</summary>', '</details>', '<marquee>', '</marquee>', '<emojipack src="a">', '<emojipack', '[a https://b](c)', 'https://x`y', '日本語', 'あ', 'x', '#a@b', '＊', '［', CONCRNT_CFM_ZWSP, '　'];
		let seed = 12345;
		const rnd = (): number => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 0x100000000;
		};
		for (let i = 0; i < 4000; i++) {
			const n = 1 + Math.floor(rnd() * 14);
			let s = '';
			for (let j = 0; j < n; j++) s += parts[Math.floor(rnd() * parts.length)];
			const esc = escapeConcrntCfmText(s);
			expectParsesWithoutThrow(esc);
			const r = parseConcrntCfm(esc);
			for (const k of findTypes(r)) {
				if (!ALLOWED.has(k)) throw new Error(`${JSON.stringify(s)} -> ${JSON.stringify(esc)} has ${k}`);
			}
			expect(normalize(flatten(r))).toBe(normalize(s));
		}
	});
});

describe('CONCRNT_CFM_INLINE', () => {
	test('書く側の記法', () => {
		expect(CONCRNT_CFM_INLINE.bold('a')).toBe('**a**');
		expect(CONCRNT_CFM_INLINE.italic('a')).toBe('*a*');
		expect(CONCRNT_CFM_INLINE.strike('a')).toBe('~~a~~');
		expect(CONCRNT_CFM_INLINE.inlineCode('a')).toBe('`a`');
		expect(CONCRNT_CFM_INLINE.quote('a')).toBe('> a');
		expect(CONCRNT_CFM_INLINE.codeBlock('x\ny', 'js')).toBe('```js\nx\ny\n```');
		expect(CONCRNT_CFM_INLINE.codeBlock('x')).toBe('```\nx\n```');
		expect(CONCRNT_CFM_INLINE.link('見て', 'https://a.example/')).toBe('[見て](https://a.example/)');
	});

	test('書いた記法を読むと元の型になる', () => {
		const t = findTypes(parseConcrntCfm([CONCRNT_CFM_INLINE.bold('a'), CONCRNT_CFM_INLINE.italic('b'), CONCRNT_CFM_INLINE.strike('c'), CONCRNT_CFM_INLINE.inlineCode('d'), CONCRNT_CFM_INLINE.link('e', 'https://a.example/')].join(' ')));
		for (const k of ['Bold', 'Italic', 'Strike', 'InlineCode', 'URL']) expect(t.has(k)).toBe(true);
		const q = parseConcrntCfm(CONCRNT_CFM_INLINE.quote('q') + '\n' + CONCRNT_CFM_INLINE.codeBlock('c', 'ts'));
		expect(q.map(n => n.type)).toEqual(['Quote', 'CodeBlock']);
	});
});
