import type { Note, PureRenote } from './entities.js';

export function isPureRenote(note: Note): note is PureRenote {
	return (
		note.renoteId != null &&
		note.replyId == null &&
		note.text == null &&
		note.cw == null &&
		(note.fileIds == null || note.fileIds.length === 0) &&
		note.poll == null &&
		note.event == null
	);
}

// Per-note disclosure. A Drive file can be reused with different declarations.
export type AiScope = 'partial' | 'full';
export type AiUsage = {
	text?: AiScope;
	/** UTF-16 boundary in the trimmed source. Omitted means the end. */
	offset?: number;
	images?: { fileId: string; scope: AiScope }[];
	append?: boolean;
};

export function aiLabel(scope: AiScope): string {
	return scope === 'partial' ? '[一部に生成AIを使用]' : '[すべてに生成AIを使用]';
}

export function aiText(text: string, usage: AiUsage | null | undefined, federated: boolean): string {
	if (!usage?.text || !text || (!federated && usage.append === false)) return text;
	const offset = usage.offset ?? text.length;
	const left = text.slice(0, offset);
	const right = text.slice(offset);
	const tag = aiLabel(usage.text);
	if (left.endsWith(tag) || right.startsWith(tag)) return text;
	return [left, tag, right].filter(Boolean).join('\n');
}

export function aiCaption(comment: string | null, id: string, usage: AiUsage | null | undefined, federated: boolean): string | null {
	if (!usage || (!federated && usage.append === false)) return comment;
	const match = usage.images?.find(image => image.fileId === id);
	if (!match) return comment;
	const tag = aiLabel(match.scope);
	if (comment?.trimEnd().endsWith(tag)) return comment;
	return comment ? comment + '\n' + tag : tag;
}
