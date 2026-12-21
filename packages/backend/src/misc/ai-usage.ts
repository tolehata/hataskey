// SPDX-License-Identifier: AGPL-3.0-only
import type { note } from 'cherrypick-js';
import { ApiError } from '@/server/api/error.js';
import type { MiDriveFile } from '@/models/DriveFile.js';

export const aiUsageErrors = {
	aiUsageDenied: {
		message: 'Your role does not allow AI usage declarations.',
		code: 'AI_USAGE_DENIED',
		id: '917a2f26-7c20-4f10-a431-287e68272c36',
		kind: 'permission',
	},
	invalidAiUsage: {
		message: 'Invalid AI usage target or text position.',
		code: 'INVALID_AI_USAGE',
		id: '5e17f1b4-d34a-40ef-8932-1f9754c1719e',
	},
} as const;

// Only accept the author's own, resolved image attachments. Never edit Drive metadata.
export function validateAiUsage(
	usage: note.AiUsage | null | undefined,
	allowed: boolean,
	userId: string,
	source: string | null | undefined,
	files: Pick<MiDriveFile, 'id' | 'type' | 'userId'>[] | null | undefined,
	previous?: note.AiUsage | null,
): void {
	// Clearing a stored declaration is a change too. Ordinary posts stay available.
	if ((usage != null || previous != null) && allowed !== true) throw new ApiError(aiUsageErrors.aiUsageDenied);
	if (usage == null) return;
	const invalid = (): never => { throw new ApiError(aiUsageErrors.invalidAiUsage); };
	const text = source?.trim() ?? '';
	const scope = (v: unknown) => v === 'partial' || v === 'full';
	if (usage.text != null && (!scope(usage.text) || !text)) invalid();
	if (usage.text == null && !usage.images?.length) invalid();
	const at = usage.offset;
	if (at != null && (usage.text == null || !Number.isInteger(at) || at < 0 || at > text.length || (at > 0 && (text.codePointAt(at - 1) ?? 0) > 0xffff))) invalid();
	const seen = new Set<string>();
	for (const image of usage.images ?? []) {
		const file = files?.find(f => f.id === image.fileId);
		if (seen.has(image.fileId) || !scope(image.scope) || file?.userId !== userId || !file.type.startsWith('image/')) invalid();
		seen.add(image.fileId);
	}
}
