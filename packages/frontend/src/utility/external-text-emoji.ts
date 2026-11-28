/* SPDX-License-Identifier: AGPL-3.0-only */
export function isSafeExternalHost(h: unknown): h is string {
	if (typeof h !== 'string' || h.length === 0 || h.length > 253) return false;
	if (!/^[a-z0-9.\-]+(?::[1-9][0-9]{0,4})?$/i.test(h)) return false;
	return true;
}

// A note and its author can each supply a different URL for the same shortcode.
export type ExternalEmojiUrls = Record<string, string> | ({ name: string; url: string } | null)[] | null | undefined;

export function externalTextEmojiUrls(
	emojis: ExternalEmojiUrls, authorHost: string | null | undefined, texts: (string | null | undefined)[],
	connectedHost: string | null | undefined, catalog: Record<string, string> | null,
): Record<string, string> {
	const map: Record<string, string> = Object.create(null);
	const entries = Array.isArray(emojis)
		? emojis.flatMap(emoji => emoji && typeof emoji.name === 'string' ? [[emoji.name, emoji.url] as const] : [])
		: Object.entries(emojis ?? {});
	for (const [name, url] of entries) {
		if (typeof url === 'string' && url.length > 0) map[name] = url;
	}
	const origin = authorHost == null || authorHost === '.' ? connectedHost : authorHost;
	if (!isSafeExternalHost(origin)) return map;
	const isConnectedHost = origin === connectedHost;
	if (!isConnectedHost && emojis != null) return map;

	// An older API can omit the dictionary. Look up missing names on their owner's host.
	for (const text of texts) {
		if (typeof text !== 'string') continue;
		for (const match of text.matchAll(/(?=:([A-Za-z0-9_+-]+):)/g)) {
			const name = match[1];
			if (map[name]) continue;
			const fromCatalog = isConnectedHost ? catalog?.[name] : undefined;
			map[name] = typeof fromCatalog === 'string' && fromCatalog.length > 0
				? fromCatalog : `https://${origin}/emoji/${encodeURIComponent(name)}.webp`;
		}
	}
	return map;
}
