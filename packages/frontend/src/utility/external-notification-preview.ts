/* SPDX-License-Identifier: AGPL-3.0-only */
import type { entities } from 'cherrypick-js';
import type { ExternalEmojiUrls } from '@/utility/external-text-emoji.js';
import { i18n } from '@/i18n.js';

type ExternalPreviewNote = {
	text?: string | null;
	cw?: string | null;
	user?: entities.UserLite | null;
	emojis?: ExternalEmojiUrls;
	isHidden?: boolean;
	deletedAt?: string | null;
	renoteId?: string | null;
	renote?: ExternalPreviewNote | null;
};

export function externalNotificationPreview(notification?: { type?: string; note?: ExternalPreviewNote | null } | null): { text: string; note?: ExternalPreviewNote } | null {
	let note = notification?.note;
	if (!note) return null;
	const isRenote = notification?.type === 'renote' || notification?.type === 'renote:grouped';
	if (isRenote && note.cw == null && !note.deletedAt && !note.isHidden && (note.renote || note.renoteId)) {
		note = note.renote;
		if (!note) return { text: '' };
	}
	if (note.deletedAt) return { text: `(${i18n.ts.deletedNote})` };
	if (note.isHidden) return { text: `(${i18n.ts.invisibleNote})` };
	if (note.cw == null && !note.text) return null;
	return { text: note.cw ?? note.text ?? '', note };
}
