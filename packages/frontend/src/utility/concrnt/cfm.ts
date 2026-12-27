/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレの本文の記法 CFM（Concrnt Flavored Markdown）を読む・書く小さな層。
// 読むのは `@concrnt/cfm`（MIT・依存なし・版を固定）の parse を包む。書く側は cfm-text.ts。
import cfm from '@concrnt/cfm';

export { CONCRNT_CFM_INLINE, CONCRNT_CFM_ZWSP, escapeConcrntCfmText } from './cfm-text.js';

export type ConcrntCfmNode =
	| { type: 'Text'; body: string }
	| { type: 'newline' }
	| { type: 'Line'; body: ConcrntCfmNode[] }
	| { type: 'Bold' | 'Italic' | 'Strike' | 'Spoiler' | 'Quote' | 'Marquee'; body: ConcrntCfmNode[] }
	| { type: 'URL'; body: string; alt?: string }
	| { type: 'Tag' | 'Mention' | 'Emoji' | 'InlineCode' | 'Timeline' | 'EmojiPack'; body: string }
	| { type: 'Image'; url: string; alt?: string }
	| { type: 'CodeBlock'; body: string; lang?: string }
	| { type: 'Heading'; level: number; body: ConcrntCfmNode[] }
	// 文法では summary は {type:'Summary', body:字} か、書かれていなければ null。
	| { type: 'Details'; summary: { type: 'Summary'; body: string } | null; body: ConcrntCfmNode[] };

// 文法が Heading・Quote の body を Line の 1 つで返すので、ほかの型と同じく配列にそろえる。
function normalizeBody(body: unknown): ConcrntCfmNode[] {
	if (Array.isArray(body)) return body.map(normalizeNode);
	if (body != null && typeof body === 'object' && (body as { type?: string }).type === 'Line') {
		return normalizeBody((body as { body: unknown }).body);
	}
	return [];
}

function normalizeNode(raw: unknown): ConcrntCfmNode {
	const n = raw as { type: string; body?: unknown; summary?: unknown };
	switch (n.type) {
		case 'Line':
		case 'Bold':
		case 'Italic':
		case 'Strike':
		case 'Spoiler':
		case 'Quote':
		case 'Marquee':
		case 'Heading':
		case 'Details':
			return { ...(n as object), body: normalizeBody(n.body) } as ConcrntCfmNode;
		default:
			return n as ConcrntCfmNode;
	}
}

/**
 * CFM の本文を読む。読めないとき（文法が投げるとき）は、本文まるごとの Text 1 つにする。
 * 空の本文は空の配列。
 * 注意：`@concrnt/cfm` 0.0.0 は `<marquee>…</marquee>` を読むと ReferenceError を投げる（文法の不具合）。
 * その本文は Text に落ちる。
 */
export function parseConcrntCfm(body: string): ConcrntCfmNode[] {
	if (body === '') return [];
	try {
		const raw = cfm.parse(body) as unknown[];
		return raw.map(normalizeNode);
	} catch {
		return [{ type: 'Text', body }];
	}
}
