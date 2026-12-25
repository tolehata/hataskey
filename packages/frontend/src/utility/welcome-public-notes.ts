/* SPDX-License-Identifier: AGPL-3.0-only */
import { url as instanceUrl } from '@@/js/config.js';
import { i18n } from '@/i18n.js';

export type WelcomePublicFile = { id: string; name: string; type: string; url: string; thumbnailUrl: string | null; isSensitive: boolean; comment: string | null };
export type WelcomePublicNote = {
	id: string; createdAt: string; text: string; cw: string | null;
	user: { id: string; name: string; username: string; avatarUrl: string | null };
	files: WelcomePublicFile[]; reactions: { name: string; count: number; image: string | null }[];
};

export function publicAssetUrl(value: unknown, base = instanceUrl): string | null {
	if (typeof value !== 'string' || !value) return null;
	try {
		const parsed = new URL(value, base);
		const local = parsed.origin === new URL(base).origin;
		return !parsed.username && !parsed.password && (parsed.protocol === 'https:' || (local && parsed.protocol === 'http:')) ? parsed.href : null;
	} catch { return null; }
}

function object(value: unknown): Record<string, unknown> | null {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function normalizeWelcomeNotes(values: unknown, base = instanceUrl): WelcomePublicNote[] {
	if (!Array.isArray(values)) throw new Error('Invalid public timeline');
	const seen = new Set<string>();
	return values.flatMap(value => {
		const note = object(value), user = object(note?.user);
		// The preview is always anonymous, including when opened by a signed-in
		// visitor. No channel, targeted, hidden or remote note enters these feeds.
		if (!note || !user || note.visibility !== 'public' || note.isHidden || user.host !== null || note.channelId != null || note.channel != null || note.hasDeliveryTargets || (Array.isArray(note.visibleUserIds) && note.visibleUserIds.length) || typeof note.id !== 'string' || !/^[a-zA-Z0-9]+$/.test(note.id) || seen.has(note.id) || typeof user.username !== 'string') return [];
		if (note.isDeleted || note.deletedAt != null || user.isDeleted || user.isSuspended || user.requireSigninToViewContents) return [];
		const rawFiles = Array.isArray(note.files) ? note.files : [];
		if (!note.text && !rawFiles.length && note.renoteId) return [];
		seen.add(note.id);
		const files = rawFiles.flatMap(value => {
			const file = object(value), url = publicAssetUrl(file?.url, base);
			return file && url && typeof file.id === 'string' ? [{ id: file.id, name: String(file.name ?? i18n.ts.file), type: String(file.type ?? ''), url, thumbnailUrl: publicAssetUrl(file.thumbnailUrl, base), isSensitive: file.isSensitive === true, comment: typeof file.comment === 'string' ? file.comment : null }] : [];
		});
		const emojis = object(note.reactionEmojis) ?? {};
		const reactions = Object.entries(object(note.reactions) ?? {}).flatMap(([name, count]) => {
			if (typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) return [];
			const custom = /^:([a-zA-Z0-9_+-]+)(?:@([^:]+))?:$/.exec(name);
			const image = custom ? (!custom[2] || custom[2] === '.' ? new URL(`/emoji/${encodeURIComponent(custom[1])}.webp`, base).href : publicAssetUrl(emojis[`${custom[1]}@${custom[2]}`], base)) : null;
			return [{ name, count, image }];
		}).sort((a, b) => b.count - a.count);
		return [{ id: note.id, createdAt: typeof note.createdAt === 'string' ? note.createdAt : '', text: typeof note.text === 'string' ? note.text : '', cw: typeof note.cw === 'string' ? note.cw : null, user: { id: String(user.id ?? ''), name: String(user.name || user.username), username: user.username, avatarUrl: publicAssetUrl(user.avatarUrl, base) }, files, reactions }];
	});
}
