/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from 'vitest';
import { externalNotificationReactionUrl } from './external-notification-reaction.js';

const connected = 'connected.test';
const catalog = { wave: 'https://connected.test/catalog.png' };
const reaction = ':wave@remote.test:';

describe('external notification reaction image', () => {
	it('prefers the qualified reaction entry over the note body and connected catalog', () => {
		const note = {
			reactionEmojis: { wave: catalog.wave, 'wave@remote.test': 'https://cdn.test/reaction.png' },
			emojis: { wave: 'https://remote.test/body.png' }, user: { host: 'remote.test' },
		};
		expect(externalNotificationReactionUrl({ reaction, note }, connected, catalog)).toBe('https://cdn.test/reaction.png');
	});

	it('uses an older note dictionary when the author owns the emoji', () => {
		const note = { user: { host: 'remote.test' }, emojis: [{ name: 'wave', url: 'https://remote.test/body.png' }] };
		expect(externalNotificationReactionUrl({ reaction, note }, connected, catalog)).toBe('https://remote.test/body.png');
	});

	it.each([{ isHidden: true }, { deletedAt: '2026-11-18' }, { cw: '' }])('skips the protected body dictionary for %j', protection => {
		const note = { user: { host: 'remote.test' }, emojis: { wave: 'https://remote.test/private.png' }, ...protection };
		expect(externalNotificationReactionUrl({ reaction, note }, connected, catalog)).toBe('https://connected.test/emoji/wave@remote.test.webp');
	});

	it.each([':wave:', ':wave@.:', ':wave@CONNECTED.TEST:'])('resolves the connected catalog for %s', localReaction => {
		expect(externalNotificationReactionUrl({ reaction: localReaction }, connected, catalog)).toBe(catalog.wave);
	});

	it('preserves nonstandard ports and plus signs in the remote lookup', () => {
		expect(externalNotificationReactionUrl({ reaction: ':+1@other.test:8443:' }, connected, catalog))
			.toBe('https://connected.test/emoji/%2B1@other.test%3A8443.webp');
	});

	it('uses the exact dictionary key when an external server returns a Unicode hostname', () => {
		const note = { reactionEmojis: { 'wave@旗.test': 'https://cdn.test/wave.png' } };
		expect(externalNotificationReactionUrl({ reaction: ':wave@旗.test:', note }, connected, catalog)).toBe('https://cdn.test/wave.png');
	});

	it('builds a connected fallback route for dictionary names present on Object.prototype', () => {
		expect(externalNotificationReactionUrl({ reaction: ':constructor:', note: { reactionEmojis: {} } }, connected, {}))
			.toBe('https://connected.test/emoji/constructor.webp');
	});

	it('leaves the Unicode reaction to the emoji renderer', () => {
		expect(externalNotificationReactionUrl({ reaction: '🌸' }, connected, catalog)).toBeUndefined();
	});
});
