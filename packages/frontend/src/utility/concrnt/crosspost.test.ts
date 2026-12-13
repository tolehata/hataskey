/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { CONCRNT_CFM_INLINE, parseConcrntCfm } from './cfm.js';
import type { ConcrntCfmNode } from './cfm.js';
import { HATASKEY_ONLY_MFM_FNS, mfmToConcrntCfm, planConcrntCrosspost } from './crosspost.js';
import type { ConcrntCrosspostSource } from './crosspost.js';

function src(over: Partial<ConcrntCrosspostSource> = {}): ConcrntCrosspostSource {
	return {
		text: 'こんにちは',
		cw: null,
		visibility: 'public',
		localOnly: false,
		scheduledAt: null,
		scheduledDelete: false,
		replyId: null,
		renoteId: null,
		quoteId: null,
		channelId: null,
		hasPoll: false,
		files: [],
		...over,
	};
}

const img = (id: string, type = 'image/png') => ({ id, type, isSensitive: false, url: `https://m.example/${id}`, comment: null });
const none = new Set<string>();

function types(nodes: ConcrntCfmNode[], out = new Set<string>()): Set<string> {
	for (const n of nodes) {
		out.add(n.type);
		if ('body' in n && Array.isArray(n.body)) types(n.body, out);
	}
	return out;
}

function text(nodes: ConcrntCfmNode[]): string {
	let s = '';
	for (const n of nodes) {
		if (n.type === 'Text' || n.type === 'URL' || n.type === 'InlineCode' || n.type === 'CodeBlock' || n.type === 'Tag') s += n.body;
		else if ('body' in n && Array.isArray(n.body)) s += text(n.body);
	}
	return s;
}

describe('planConcrntCrosspost: 送らない', () => {
	const skip = (over: Partial<ConcrntCrosspostSource>) => planConcrntCrosspost(src(over), none);
	test('各条件', () => {
		expect(skip({ cw: 'x' })).toEqual({ send: false, skip: 'cw' });
		expect(skip({ visibility: 'home' })).toEqual({ send: false, skip: 'visibility' });
		expect(skip({ visibility: 'followers' })).toEqual({ send: false, skip: 'visibility' });
		expect(skip({ visibility: 'specified' })).toEqual({ send: false, skip: 'visibility' });
		expect(skip({ localOnly: true })).toEqual({ send: false, skip: 'localOnly' });
		expect(skip({ scheduledAt: 1 })).toEqual({ send: false, skip: 'scheduled' });
		expect(skip({ scheduledDelete: true })).toEqual({ send: false, skip: 'scheduledDelete' });
		expect(skip({ scheduledDelete: true, files: [img('a')] })).toEqual({ send: false, skip: 'scheduledDelete' });
		expect(skip({ replyId: 'r' })).toEqual({ send: false, skip: 'reply' });
		expect(skip({ quoteId: 'q' })).toEqual({ send: false, skip: 'quote' });
		expect(skip({ renoteId: 'n', text: null })).toEqual({ send: false, skip: 'renote' });
		expect(skip({ renoteId: 'n' })).toEqual({ send: false, skip: 'quote' });
		expect(skip({ channelId: 'c' })).toEqual({ send: false, skip: 'channel' });
		expect(skip({ text: null })).toEqual({ send: false, skip: 'empty' });
		expect(skip({ text: '  \n' })).toEqual({ send: false, skip: 'empty' });
		expect(skip({ text: null, files: [{ ...img('a', 'application/pdf') }] })).toEqual({ send: false, skip: 'empty' });
	});
	test('CW は公開範囲より先', () => {
		expect(skip({ cw: 'x', visibility: 'home', localOnly: true })).toEqual({ send: false, skip: 'cw' });
	});
});

describe('planConcrntCrosspost: 送る', () => {
	test('画像なしは mfm の元の字のまま', () => {
		const p = planConcrntCrosspost(src({ text: '$[tada 空] **太**' }), none);
		expect(p).toMatchObject({ send: true, schema: 'mfm', body: '$[tada 空] **太**', images: [], warnings: [] });
	});
	test('fade は hataskeyOnlyFn', () => {
		expect(HATASKEY_ONLY_MFM_FNS).toEqual(['fade', 'unixtime', 'clickable']);
		const p = planConcrntCrosspost(src({ text: '$[fade 薄] $[tada 空]' }), none);
		expect(p).toMatchObject({ send: true, schema: 'mfm' });
		if (p.send) expect(p.warnings).toContainEqual({ kind: 'hataskeyOnlyFn', names: ['fade'] });
	});
	test('画像ありは media で変換済みの本文', () => {
		const p = planConcrntCrosspost(src({ text: '$[tada 空] **太**', files: [img('a'), img('b', 'video/mp4'), img('c', 'image/jpeg')] }), none);
		expect(p.send).toBe(true);
		if (!p.send) return;
		expect(p.schema).toBe('media');
		expect(p.body).toBe(mfmToConcrntCfm('$[tada 空] **太**').body);
		expect(p.images.map(f => f.id)).toEqual(['a', 'c']);
		expect(p.warnings).toContainEqual({ kind: 'nonImageFile', count: 1 });
		expect(p.warnings).toContainEqual({ kind: 'mfmMotionDropped', names: ['tada'] });
	});
	test('SVG（コンカレントに上げられない画像）は画像以外の添付ファイルに数え、画像付きにしない', () => {
		const p = planConcrntCrosspost(src({ text: 'ロゴ', files: [img('s', 'image/svg+xml')] }), none);
		expect(p).toMatchObject({ send: true, schema: 'mfm', body: 'ロゴ', images: [] });
		if (p.send) expect(p.warnings).toContainEqual({ kind: 'nonImageFile', count: 1 });
		expect(planConcrntCrosspost(src({ text: null, files: [img('s', 'image/svg+xml')] }), none)).toEqual({ send: false, skip: 'empty' });
		const mixed = planConcrntCrosspost(src({ text: null, files: [img('s', 'image/svg+xml'), img('a')] }), none);
		expect(mixed).toMatchObject({ send: true, schema: 'media' });
		if (mixed.send) expect(mixed.images.map(f => f.id)).toEqual(['a']);
	});
	test('画像だけで本文なしも送る', () => {
		const p = planConcrntCrosspost(src({ text: null, files: [img('a')] }), none);
		expect(p).toMatchObject({ send: true, schema: 'media', body: '' });
	});
	test('絵文字・アンケート・メンション', () => {
		const names = new Set(['hata_sunrise', 'hatakyu_wave']);
		const p = planConcrntCrosspost(src({ text: ':hata_sunrise: :hatakyu_wave: 😀 :other:' }), names);
		if (!p.send) throw new Error('x');
		expect(p.warnings).toContainEqual({ kind: 'customEmoji', count: 2, example: ':hata_sunrise:' });
		const q = planConcrntCrosspost(src({ text: '😀', hasPoll: true }), names);
		if (!q.send) throw new Error('x');
		expect(q.warnings).toEqual([{ kind: 'poll' }]);
		const m = planConcrntCrosspost(src({ text: 'こんにちは @a@b.example' }), none);
		if (!m.send) throw new Error('x');
		expect(m.warnings).toContainEqual({ kind: 'mention' });
	});
});

describe('mfmToConcrntCfm', () => {
	test('fn・center・太字', () => {
		const r = mfmToConcrntCfm('$[tada 空の色] **太** <center>中</center> $[x2 $[spin 回]]');
		expect(r.body).toContain('空の色');
		expect(r.body).toContain('中');
		expect(r.body).toContain('回');
		expect(r.body).not.toContain('$[');
		expect(r.body).not.toContain('<center>');
		expect(r.body).toContain(CONCRNT_CFM_INLINE.bold('太'));
		expect(r.droppedFns).toEqual(['tada', 'x2', 'spin']);
	});
	test('本文にある CFM の記法は逃がす', () => {
		const nodes = parseConcrntCfm(mfmToConcrntCfm('![x](https://a.example/b.png) a#tag @a').body);
		const t = types(nodes);
		expect(t.has('Image')).toBe(false);
		expect(t.has('Tag')).toBe(false);
		expect(t.has('Mention')).toBe(false);
	});
	test('URL・リンク・コード・引用・ハッシュタグは同じ形に', () => {
		const r = mfmToConcrntCfm('https://a.example/x [名前](https://b.example/y) `code` #tag');
		const t = parseConcrntCfm(r.body);
		const ty = types(t);
		expect(ty.has('URL')).toBe(true);
		expect(ty.has('Tag')).toBe(true);
		expect(ty.has('InlineCode')).toBe(true);
		expect(r.body).toContain(CONCRNT_CFM_INLINE.link('名前', 'https://b.example/y'));
		expect(r.body).toContain(CONCRNT_CFM_INLINE.inlineCode('code'));
		expect(r.body).toContain('#tag');
		const b = mfmToConcrntCfm('```js\nlet a = 1;\n```\n> 引用\n> 二行');
		expect(b.body).toContain(CONCRNT_CFM_INLINE.codeBlock('let a = 1;', 'js'));
		expect(b.body).toContain(CONCRNT_CFM_INLINE.quote('引用'));
		expect(b.body).toContain(CONCRNT_CFM_INLINE.quote('二行'));
		const c = parseConcrntCfm(b.body);
		expect(types(c).has('CodeBlock')).toBe(true);
		expect(types(c).has('Quote')).toBe(true);
		expect(text(c)).toContain('let a = 1;');
	});
	test('メンションと絵文字は字のまま', () => {
		const r = mfmToConcrntCfm(':hata_sunrise: @a@b.example');
		expect(r.body).toContain(':hata_sunrise:');
		expect(types(parseConcrntCfm(r.body)).has('Mention')).toBe(false);
	});
	test('空白だけの本文と画像は本文が空', () => {
		const p = planConcrntCrosspost(src({ text: '  ', files: [img('a')] }), none);
		expect(p).toMatchObject({ send: true, schema: 'media', body: '' });
	});
});

describe('mfmToConcrntCfm: つなぎ目から記法ができない', () => {
	const strip = (s: string) => s.replace(/\u200b/g, '').replace(/＊/g, '*').replace(/｀/g, '`').replace(/［/g, '[');
	// [MFM の入力, 見える字]
	const cases: [string, string][] = [
		['$[tada ![x]](https://e.example/x.png)', '![x](https://e.example/x.png)'],
		['$[a [x]](https://e.example/x.png)', '[x](https://e.example/x.png)'],
		['$[a *]x *y', '*x *y'],
		['a*foo :x: bar*', 'a*foo :x: bar*'],
		['a `b :x: c\nd` e', 'a `b :x: c'],
	];
	for (const [input, visible] of cases) {
		test(input, () => {
			const body = mfmToConcrntCfm(input).body;
			const t = types(parseConcrntCfm(body));
			for (const bad of ['Image', 'Italic', 'Bold', 'Strike', 'Spoiler', 'InlineCode']) expect(t.has(bad), `${bad} in ${JSON.stringify(body)}`).toBe(false);
			expect(strip(body)).toContain(visible);
		});
	}
	test('本物の MFM の太字・斜体・リンク・コードは CFM の形のまま', () => {
		const r = mfmToConcrntCfm('**太** <i>斜</i> [名](https://b.example/y) `c`');
		const t = types(parseConcrntCfm(r.body));
		expect(t.has('Bold')).toBe(true);
		expect(t.has('Italic')).toBe(true);
		expect(t.has('InlineCode')).toBe(true);
		expect(r.body).toContain(CONCRNT_CFM_INLINE.bold('太'));
		expect(r.body).toContain(CONCRNT_CFM_INLINE.italic('斜'));
		expect(r.body).toContain(CONCRNT_CFM_INLINE.link('名', 'https://b.example/y'));
		expect(r.body).toContain(CONCRNT_CFM_INLINE.inlineCode('c'));
	});
});
