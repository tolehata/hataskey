/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey の投稿をコンカレにも同時投稿するときの、送るかの判定と、本文の MFM→CFM の置き換え。
// DOM も通信も使わない純粋な関数だけを置く。
import * as mfm from 'mfm-js';
import { CONCRNT_CFM_INLINE, CONCRNT_CFM_ZWSP, escapeConcrntCfmText } from './cfm.js';

export interface ConcrntCrosspostSource {
	text: string | null;
	cw: string | null;
	visibility: 'public' | 'home' | 'followers' | 'specified';
	localOnly: boolean;
	scheduledAt: number | null;
	replyId: string | null;
	renoteId: string | null;
	quoteId?: string | null;
	channelId: string | null;
	hasPoll: boolean;
	files: { id: string; type: string; isSensitive: boolean; url: string; comment: string | null }[];
}

export type ConcrntCrosspostSkip = 'cw' | 'visibility' | 'localOnly' | 'scheduled' | 'reply' | 'quote' | 'renote' | 'channel' | 'empty';

export type ConcrntCrosspostWarning =
	| { kind: 'customEmoji'; count: number; example: string }
	| { kind: 'poll' }
	| { kind: 'hataskeyOnlyFn'; names: string[] }
	| { kind: 'mention' }
	| { kind: 'nonImageFile'; count: number }
	| { kind: 'mfmMotionDropped'; names: string[] };

export type ConcrntCrosspostPlan =
	| { send: false; skip: ConcrntCrosspostSkip }
	| { send: true; schema: 'mfm' | 'media'; body: string; images: ConcrntCrosspostSource['files']; warnings: ConcrntCrosspostWarning[] };

/** コンカレの MFM では動かない、Hataskey だけの関数。 */
export const HATASKEY_ONLY_MFM_FNS = ['fade', 'unixtime', 'clickable'];

type Node = mfm.MfmNode;

const BLOCK_TYPES: ReadonlySet<string> = new Set(['blockCode', 'quote', 'center', 'mathBlock', 'search']);

function walk(nodes: Node[], visit: (n: Node) => void): void {
	for (const n of nodes) {
		visit(n);
		if (n.children) walk(n.children as Node[], visit);
	}
}

function uniq(xs: string[]): string[] {
	return [...new Set(xs)];
}

export function planConcrntCrosspost(source: ConcrntCrosspostSource, customEmojiNames: ReadonlySet<string>): ConcrntCrosspostPlan {
	const text = source.text ?? '';
	const hasText = text.trim() !== '';
	const images = source.files.filter(f => f.type.startsWith('image/'));

	if (source.cw != null) return { send: false, skip: 'cw' };
	if (source.visibility !== 'public') return { send: false, skip: 'visibility' };
	if (source.localOnly) return { send: false, skip: 'localOnly' };
	if (source.scheduledAt != null) return { send: false, skip: 'scheduled' };
	if (source.replyId != null) return { send: false, skip: 'reply' };
	// 本文つきのリノートは引用。
	if (source.quoteId != null || (source.renoteId != null && hasText)) return { send: false, skip: 'quote' };
	if (source.renoteId != null) return { send: false, skip: 'renote' };
	if (source.channelId != null) return { send: false, skip: 'channel' };
	if (!hasText && images.length === 0) return { send: false, skip: 'empty' };

	const warnings: ConcrntCrosspostWarning[] = [];
	const tree = hasText ? mfm.parse(text) : [];
	const emojis: string[] = [];
	const fns: string[] = [];
	let mention = false;
	walk(tree, (n) => {
		if (n.type === 'emojiCode' && customEmojiNames.has(n.props.name)) emojis.push(`:${n.props.name}:`);
		else if (n.type === 'fn') fns.push(n.props.name);
		else if (n.type === 'mention') mention = true;
	});

	if (emojis.length > 0) warnings.push({ kind: 'customEmoji', count: emojis.length, example: emojis[0] });
	if (source.hasPoll) warnings.push({ kind: 'poll' });
	if (mention) warnings.push({ kind: 'mention' });
	const nonImage = source.files.length - images.length;
	if (nonImage > 0) warnings.push({ kind: 'nonImageFile', count: nonImage });

	if (images.length === 0) {
		const only = uniq(fns.filter(n => HATASKEY_ONLY_MFM_FNS.includes(n)));
		if (only.length > 0) warnings.push({ kind: 'hataskeyOnlyFn', names: only });
		return { send: true, schema: 'mfm', body: text, images: [], warnings };
	}

	const { body, droppedFns } = mfmToConcrntCfm(text);
	if (droppedFns.length > 0) warnings.push({ kind: 'mfmMotionDropped', names: droppedFns });
	return { send: true, schema: 'media', body, images, warnings };
}

/**
 * MFM の本文を CFM に置き換える。CFM で表せない装飾（fn・center・small など）は中の字だけ残し、fn の名前を返す。
 * 本文にもともとある CFM だけの記法（画像・メンションなど）は、字として読まれるよう逃がす。
 */
export function mfmToConcrntCfm(text: string): { body: string; droppedFns: string[] } {
	const dropped: string[] = [];
	const inline = (nodes: Node[]): string => {
		let out = '';
		let prevBlock = false;
		for (const n of nodes) {
			const part = one(n);
			const block = BLOCK_TYPES.has(n.type);
			// MFM は行ごとのブロックの前後の改行を木に残さないので、CFM では改行を入れ直す。
			if (out !== '' && part !== '' && (block || prevBlock) && !out.endsWith('\n') && !part.startsWith('\n')) out += '\n';
			// 「!」の直後のリンクは CFM では画像になるので、幅ゼロの空白で割る。
			else if (out.endsWith('!') && part.startsWith('[')) out += CONCRNT_CFM_ZWSP;
			out += part;
			prevBlock = block && part !== '';
		}
		return out;
	};
	const one = (n: Node): string => {
		switch (n.type) {
			// center・small は行の途中だと MFM の木にならず字のまま来るので、その開き閉じの印は落とす。
			case 'text': return escapeConcrntCfmText(n.props.text.replace(/<\/?(?:center|small)>/g, ''));
			case 'bold': return CONCRNT_CFM_INLINE.bold(inline(n.children as Node[]));
			case 'italic': return CONCRNT_CFM_INLINE.italic(inline(n.children as Node[]));
			case 'strike': return CONCRNT_CFM_INLINE.strike(inline(n.children as Node[]));
			case 'fn':
				dropped.push(n.props.name);
				return inline(n.children as Node[]);
			case 'center':
			case 'small':
			case 'plain':
				return inline(n.children as Node[]);
			case 'quote': {
				const inner = inline(n.children as Node[]);
				return inner.split('\n').map(l => CONCRNT_CFM_INLINE.quote(l)).join('\n');
			}
			case 'blockCode': return CONCRNT_CFM_INLINE.codeBlock(n.props.code, n.props.lang ?? undefined);
			case 'inlineCode': return CONCRNT_CFM_INLINE.inlineCode(n.props.code);
			case 'mathInline': return escapeConcrntCfmText(n.props.formula);
			case 'mathBlock': return escapeConcrntCfmText(n.props.formula);
			case 'search': return escapeConcrntCfmText(n.props.query);
			case 'url': return n.props.url;
			case 'link': return CONCRNT_CFM_INLINE.link(inline(n.children as Node[]), n.props.url);
			case 'hashtag': return `#${n.props.hashtag}`;
			case 'mention': return escapeConcrntCfmText(n.props.acct);
			case 'emojiCode': return `:${n.props.name}:`;
			case 'unicodeEmoji': return n.props.emoji;
			default: return '';
		}
	};
	const body = inline(mfm.parse(text));
	return { body, droppedFns: uniq(dropped) };
}
