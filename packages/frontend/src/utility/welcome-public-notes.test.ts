/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test, vi } from 'vitest';
import { normalizeWelcomeNotes, publicAssetUrl } from './welcome-public-notes.js';

vi.mock('@@/js/config.js', () => ({ url: 'https://server.test', lang: 'ja-JP', version: 'test' }));

const note = (id = 'note1', fields: Record<string, unknown> = {}) => ({ id, createdAt: '2026-09-15T00:00:00Z', visibility: 'public', text: '今日の記録', user: { id: 'user1', name: '投稿者', username: 'visitor', host: null }, ...fields });
const file = { id: 'file1', name: 'photo.png', type: 'image/png', url: 'https://server.test/photo.png' };

describe('welcome public notes', () => {
	test('公開ローカル投稿を陽性対照に、非公開・チャンネル・対象指定・隠された投稿を除く', () => {
		const rows = [note(), ...[
			{ visibility: 'home' }, { visibility: 'followers' }, { visibility: 'specified' },
			{ isHidden: true }, { channelId: 'privatechannel' }, { channel: { id: 'channel1' } },
			{ hasDeliveryTargets: true }, { visibleUserIds: ['user1'] },
			{ isDeleted: true }, { deletedAt: '2026-09-15T01:00:00Z' },
			...[{ isDeleted: true }, { isSuspended: true }, { requireSigninToViewContents: true }].map(fields => ({ user: { id: 'user1', username: 'visitor', host: null, ...fields } })),
			{ user: { username: 'remote', host: 'remote.test' } }, { text: null, renoteId: 'original' },
		].map((fields, i) => note(`excluded${i}`, fields)), note()];
		expect(normalizeWelcomeNotes(rows).map(row => row.id)).toEqual(['note1']);
		expect(normalizeWelcomeNotes([note('bad/path'), null, {}, note('quoted', { renoteId: 'original', text: '公開の引用' })]).map(row => row.id)).toEqual(['quoted']);
	});

	test('実リアクションと添付を保ち、URLのスキーム・資格情報・不正件数を取り除く', () => {
		const [row] = normalizeWelcomeNotes([note('note1', {
			cw: '', files: [file, { ...file, id: 'unsafe', url: 'javascript:alert(1)' }],
			reactions: { '🌼': 3, ':wave:': 2, ':remote@remote.test:': 1, ':bad@remote.test:': 1, zero: 0, negative: -2, invalid: '4' },
			reactionEmojis: { 'remote@remote.test': 'https://remote.test/emoji.png', 'bad@remote.test': 'data:image/svg+xml,bad' },
		})]);
		expect(row.cw).toBe('');
		expect(row.files.map(item => item.id)).toEqual(['file1']);
		expect(row.reactions).toEqual([
			{ name: '🌼', count: 3, image: null }, { name: ':wave:', count: 2, image: 'https://server.test/emoji/wave.webp' },
			{ name: ':remote@remote.test:', count: 1, image: 'https://remote.test/emoji.png' }, { name: ':bad@remote.test:', count: 1, image: null },
		]);
		expect(publicAssetUrl('/photo.png')).toBe('https://server.test/photo.png');
		expect(publicAssetUrl('/photo.png', 'http://localhost:3000')).toBe('http://localhost:3000/photo.png');
		for (const value of ['javascript:alert(1)', 'data:text/html,unsafe', 'file:///secret', 'https://user:password@server.test/file', 'http://remote.test/file']) expect(publicAssetUrl(value)).toBeNull();
	});
});
