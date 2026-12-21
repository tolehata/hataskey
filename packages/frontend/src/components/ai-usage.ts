// SPDX-License-Identifier: AGPL-3.0-only
import * as Misskey from 'cherrypick-js';

type Usage = Misskey.note.AiUsage;
export type AiAttachment = Pick<Misskey.entities.DriveFile, 'id' | 'type' | 'comment'>;

// Uploads receive their Drive IDs only at submission. Keep the selection tied
// to the upload item, even if files are reordered or finish out of order.
export function aiAttachments(files: AiAttachment[], items: { id: string; file: File; caption?: string | null }[]): AiAttachment[] {
	return [...files, ...items.map(item => ({ id: 'upload:' + item.id, type: item.file.type, comment: item.caption ?? null }))];
}

export function resolveAiUpload(usage: Usage | null, itemId: string, fileId: string): Usage | null {
	if (!usage?.images?.some(i => i.fileId === 'upload:' + itemId)) return usage;
	return {
		...usage,
		images: usage.images.map(image => image.fileId === 'upload:' + itemId ? { ...image, fileId } : image),
	};
}

export function aiOffset(text: string, selection: number): number {
	const start = text.length - text.trimStart().length;
	const body = text.trim();
	const at = Math.max(0, Math.min(selection - start, body.length));
	return at > 0 && (body.codePointAt(at - 1) ?? 0) > 0xffff ? at + 1 : at;
}

export function activeAiUsage(usage: Usage | null, text: string, files: AiAttachment[]): Usage | null {
	if (!usage) return null;
	const images = usage.images?.filter(image => files.some(f => f.id === image.fileId && f.type.startsWith('image/')));
	const scope = text.trim() ? usage.text : undefined;
	if (!scope && !images?.length) return null;
	return {
		text: scope,
		offset: scope && usage.offset != null ? aiOffset(text.trim(), usage.offset) : undefined,
		images,
		append: usage.append ?? true,
	};
}

// Edit the original content, not its decorated projection. Preserve the newline
// already present on either side of a cursor insertion.
export function sourceAiText(text: string, usage?: Usage): string {
	if (!usage?.text || usage.append === false) return text;
	const tag = Misskey.note.aiLabel(usage.text);
	const at = usage.offset ?? text.length - tag.length - 1;
	if (at < 0) return text;
	const pos = at === 0 ? at : at + 1;
	if (!text.startsWith(tag, pos)) return text;
	const right = text.slice(pos + tag.length);
	return text.slice(0, at) + (right.startsWith('\n') ? right.slice(1) : right);
}

export function sourceAiFiles(files: Misskey.entities.DriveFile[], usage?: Usage): Misskey.entities.DriveFile[] {
	if (!usage?.images?.length || usage.append === false) return files;
	return files.map(file => {
		const tag = Misskey.note.aiCaption(null, file.id, usage, true);
		if (!tag || !file.comment?.endsWith(tag)) return file;
		return { ...file, comment: file.comment.slice(0, -tag.length).replace(/\n$/, '') || null };
	});
}
