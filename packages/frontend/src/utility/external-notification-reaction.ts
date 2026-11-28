/* SPDX-License-Identifier: AGPL-3.0-only */
import type { ExternalEmojiUrls } from '@/utility/external-text-emoji.js';
import { isSafeExternalHost } from '@/utility/external-text-emoji.js';

type ReactionNotification = {
	reaction?: string;
	note?: {
		reactionEmojis?: Record<string, string>;
		emojis?: ExternalEmojiUrls;
		user?: { host?: string | null } | null;
		cw?: string | null;
		isHidden?: boolean;
		deletedAt?: string | null;
	} | null;
};

function emojiUrl(emojis: ExternalEmojiUrls, ...keys: string[]): string | undefined {
	if (!emojis) return undefined;
	for (const key of keys) {
		const url = Array.isArray(emojis) ? emojis.find(emoji => emoji?.name === key)?.url
			: Object.hasOwn(emojis, key) ? emojis[key] : undefined;
		if (typeof url === 'string' && url.length > 0) return url;
	}
	return undefined;
}

export function externalNotificationReactionUrl(
	notification: ReactionNotification | null | undefined,
	connectedHost: string | null | undefined,
	catalog: Record<string, string> | null,
): string | undefined {
	const match = typeof notification?.reaction === 'string' && /^:([\w.+-]+)(?:@([\w\p{L}\p{N}\p{M}.:[\]-]+))?:$/u.exec(notification.reaction);
	if (!match) return undefined;
	const [, name, host] = match;
	const local = !host || host === '.' || host.toLowerCase() === connectedHost?.toLowerCase();
	const owner = local ? connectedHost : host;
	const key = host ? `${name}@${host}` : name;
	const note = notification.note;

	const reactionKeys = [key];
	if (owner) reactionKeys.push(`${name}@${owner.toLowerCase()}`);
	if (local) reactionKeys.push(name, `${name}@.`);
	const reaction = emojiUrl(note?.reactionEmojis, ...reactionKeys);
	if (reaction) return reaction;

	if (note && !note.isHidden && !note.deletedAt && note.cw == null) {
		// Bare entries in the body dictionary belong to the note's author.
		const authorHost = note.user?.host;
		const authorOrigin = authorHost == null || authorHost === '.' ? connectedHost : authorHost;
		const body = (owner ? emojiUrl(note.emojis, `${name}@${owner}`) : undefined)
			?? (note.user && owner && owner.toLowerCase() === authorOrigin?.toLowerCase() ? emojiUrl(note.emojis, name) : undefined);
		if (body) return body;
	}

	const cached = local ? emojiUrl(catalog, name) : undefined;
	if (cached) return cached;
	if (!isSafeExternalHost(connectedHost)) return undefined;
	const path = local ? encodeURIComponent(name) : `${encodeURIComponent(name)}@${encodeURIComponent(host)}`;
	return `https://${connectedHost}/emoji/${path}.webp`;
}
