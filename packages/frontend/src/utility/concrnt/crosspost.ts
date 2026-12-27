/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey の投稿をコンカレにも同時投稿するときの、送るかの判定と、本文の MFM→CFM の置き換え。
// DOM も通信も使わない純粋な関数だけを置く。
import * as mfm from 'mfm-js';
import { CONCRNT_CFM_INLINE, CONCRNT_CFM_ZWSP, escapeConcrntCfmText } from './cfm-text.js';

export interface ConcrntCrosspostSource {
	text: string | null;
	cw: string | null;
	visibility: 'public' | 'home' | 'followers' | 'specified';
	localOnly: boolean;
	scheduledAt: number | null;
	/** 削除の予約（〇時間後に削除・日時で削除）がある。期限で消える投稿は、コンカレントには送らない（裁定 P16）。 */
	scheduledDelete: boolean;
	replyId: string | null;
	renoteId: string | null;
	quoteId?: string | null;
	channelId: string | null;
	hasPoll: boolean;
	files: { id: string; type: string; isSensitive: boolean; url: string; comment: string | null }[];
}

export type ConcrntCrosspostSkip = 'cw' | 'visibility' | 'localOnly' | 'scheduled' | 'scheduledDelete' | 'reply' | 'quote' | 'renote' | 'channel' | 'empty';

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

/** コンカレントに画像として上げられる型か（ConcrntService.prepareImageUpload と同じ決まり。SVG は上げない）。 */
export function isConcrntUploadableImage(type: string): boolean {
	return type.startsWith('image/') && type !== 'image/svg+xml';
}

/** コンカレの MFM では動かない、Hataskey だけの関数。 */
export const HATASKEY_ONLY_MFM_FNS = ['fade', 'unixtime', 'clickable'];

type Node = mfm.MfmNode;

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
	// 上げられない画像（SVG など）は、画像以外の添付ファイルとして数える（送ってから失敗しないように）。
	const images = source.files.filter(f => isConcrntUploadableImage(f.type));

	if (source.cw != null) return { send: false, skip: 'cw' };
	if (source.visibility !== 'public') return { send: false, skip: 'visibility' };
	if (source.localOnly) return { send: false, skip: 'localOnly' };
	if (source.scheduledAt != null) return { send: false, skip: 'scheduled' };
	// Hataskey では期限で消えても、コンカレントの投稿は、つないだ端末が無いと消せず残ってしまう。
	if (source.scheduledDelete) return { send: false, skip: 'scheduledDelete' };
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

	const { body, droppedFns } = hasText ? mfmToConcrntCfm(text) : { body: '', droppedFns: [] as string[] };
	if (droppedFns.length > 0) warnings.push({ kind: 'mfmMotionDropped', names: droppedFns });
	return { send: true, schema: 'media', body, images, warnings };
}

/** 並べた部品。run は逃がす前の字、fmt は CFM に置き換え済みの記法、brk はブロックの切れ目。 */
type Piece = { k: 'run'; s: string } | { k: 'fmt'; s: string; block: boolean } | { k: 'brk' };

// 部品のつなぎ目で、前後の字から CFM の記法ができやすい字。
const JOIN_SIGNIFICANT = /[!*`~|\[\]()#@<>_:]/;

/**
 * MFM の本文を CFM に置き換える。CFM で表せない装飾（fn・center・small など）は中の字だけ残し、fn の名前を返す。
 * 本文にもともとある CFM だけの記法（画像・メンションなど）は、字として読まれるよう逃がす。
 * 逃がすのは、fn などを外して隣り合った字をひとつながりにしてから行う（つなぎ目で記法ができないように）。
 */
export function mfmToConcrntCfm(text: string): { body: string; droppedFns: string[] } {
	const dropped: string[] = [];

	const collect = (nodes: Node[], out: Piece[]): void => {
		for (const n of nodes) {
			switch (n.type) {
				// center・small は行の途中だと MFM の木にならず字のまま来るので、その開き閉じの印は落とす。
				case 'text': out.push({ k: 'run', s: n.props.text.replace(/<\/?(?:center|small)>/g, '') }); break;
				case 'fn':
					dropped.push(n.props.name);
					collect(n.children as Node[], out);
					break;
				case 'small':
				case 'plain':
					collect(n.children as Node[], out);
					break;
				case 'center':
					out.push({ k: 'brk' });
					collect(n.children as Node[], out);
					out.push({ k: 'brk' });
					break;
				case 'mathInline': out.push({ k: 'run', s: n.props.formula }); break;
				case 'mathBlock': out.push({ k: 'brk' }, { k: 'run', s: n.props.formula }, { k: 'brk' }); break;
				case 'search': out.push({ k: 'brk' }, { k: 'run', s: n.props.query }, { k: 'brk' }); break;
				case 'mention': out.push({ k: 'run', s: n.props.acct }); break;
				case 'emojiCode': out.push({ k: 'run', s: `:${n.props.name}:` }); break;
				case 'unicodeEmoji': out.push({ k: 'run', s: n.props.emoji }); break;
				case 'bold': out.push({ k: 'fmt', block: false, s: CONCRNT_CFM_INLINE.bold(assemble(n.children as Node[], 2, 0)) }); break;
				case 'italic': out.push({ k: 'fmt', block: false, s: CONCRNT_CFM_INLINE.italic(assemble(n.children as Node[], 2, 0)) }); break;
				case 'strike': out.push({ k: 'fmt', block: false, s: CONCRNT_CFM_INLINE.strike(assemble(n.children as Node[], 0, 0)) }); break;
				case 'quote': {
					const inner = assemble(n.children as Node[], 0, 0);
					out.push({ k: 'fmt', block: true, s: inner.split('\n').map(l => CONCRNT_CFM_INLINE.quote(l)).join('\n') });
					break;
				}
				case 'blockCode': out.push({ k: 'fmt', block: true, s: CONCRNT_CFM_INLINE.codeBlock(n.props.code, n.props.lang ?? undefined) }); break;
				case 'inlineCode': out.push({ k: 'fmt', block: false, s: CONCRNT_CFM_INLINE.inlineCode(n.props.code) }); break;
				case 'url': out.push({ k: 'fmt', block: false, s: n.props.url }); break;
				case 'link': out.push({ k: 'fmt', block: false, s: CONCRNT_CFM_INLINE.link(assemble(n.children as Node[], 0, 0), n.props.url) }); break;
				case 'hashtag': out.push({ k: 'fmt', block: false, s: `#${n.props.hashtag}` }); break;
				default: break;
			}
		}
	};

	// extraStars・extraTicks：この範囲の外側（太字の ** など）にある、記法の字の数。
	const assemble = (nodes: Node[], extraStars: number, extraTicks: number): string => {
		const raw: Piece[] = [];
		collect(nodes, raw);

		// 隣り合った run をひとつにまとめて、まとめた字を 1 回で逃がす。
		const merged: Piece[] = [];
		for (const p of raw) {
			const last = merged[merged.length - 1];
			if (p.k === 'run' && last?.k === 'run') last.s += p.s;
			else merged.push(p.k === 'run' ? { ...p } : p);
		}
		for (const p of merged) if (p.k === 'run') p.s = escapeConcrntCfmText(p.s);

		// 記法の部品の「*」「`」と、逃がしきれなかった字が行をまたいで対になるのを避ける。
		let stars = extraStars;
		let ticks = extraTicks;
		for (const p of merged) {
			if (p.k === 'fmt') {
				stars += p.s.split('*').length - 1;
				ticks += p.s.split('`').length - 1;
			} else if (p.k === 'run') {
				stars += p.s.split('*').length - 1;
				ticks += p.s.split('`').length - 1;
			}
		}
		if (stars >= 2 && merged.some(p => p.k === 'fmt' || extraStars > 0)) {
			for (const p of merged) if (p.k === 'run') p.s = p.s.replace(/\*/g, '＊');
		}
		if (ticks >= 2 && merged.some(p => p.k === 'fmt' || extraTicks > 0)) {
			for (const p of merged) if (p.k === 'run') p.s = p.s.replace(/`/g, '｀');
		}

		let out = '';
		let prev: Piece | null = null;
		let pendingBreak = false;
		for (const p of merged) {
			if (p.k === 'brk') {
				pendingBreak = true;
				continue;
			}
			if (p.s === '') continue;
			const block = p.k === 'fmt' && p.block;
			const prevBlock = prev?.k === 'fmt' && prev.block;
			if (out !== '') {
				// MFM は行ごとのブロックの前後の改行を木に残さないので、CFM では改行を入れ直す。
				if ((block || prevBlock || pendingBreak) && !out.endsWith('\n') && !p.s.startsWith('\n')) {
					out += '\n';
				} else if (prev && prev.k !== p.k && JOIN_SIGNIFICANT.test(prev.k === 'run' ? out.slice(-1) : p.s[0])) {
					// 字と記法のつなぎ目から別の記法ができないよう、幅ゼロの空白で割る。
					out += CONCRNT_CFM_ZWSP;
				}
			}
			out += p.s;
			prev = p;
			pendingBreak = false;
		}
		return out;
	};

	const body = assemble(mfm.parse(text), 0, 0);
	return { body, droppedFns: uniq(dropped) };
}
