/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { isNoteCharmLanePath } from './note-charm-lane-routes.js';

describe('isNoteCharmLanePath', () => {
	test.each([
		'/', '/timeline', '/timeline/antenna/a1', '/timeline/list/l1',
		'/@alice', '/@alice@remote.example', '/@alice/notes', '/@alice/files', '/@alice/pages/hello',
		'/notes/n1', '/notes/n1/reactions', '/channels/c1', '/clips/c1', '/explore', '/explore/users',
		'/search', '/search?q=x', '/tags/misskey', '/roles/r1', '/my/favorites', '/my/notifications',
		'/my/drive/file/f1', '/pages/new', '/pages/edit/p1', '/qr', '/?foo=1#top',
	])('%s shows notes, so it keeps the charm lane', path => {
		expect(isNoteCharmLanePath(path)).toBe(true);
	});

	test.each([
		'/earthquake', '/settings', '/settings/profile', '/settings/note-charm', '/hatagoes', '/hatagoes?view=%2Fhatady',
		'/hatask', '/hatady', '/hatafeed', '/hatafeed/12', '/mascot', '/games', '/about', '/announcements',
		'/my/drive', '/my/drive/folder/d1', '/my/clips', '/my/lists', '/my/lists/l1', '/my/antennas', '/my/achievements',
		'/@alice/following', '/@alice/followers', '/channels', '/channels/new', '/channels/c1/edit',
		'/gallery', '/play', '/admin', '/admin/users', '/chat', '/custom-emojis-manager', '/theme-editor', '/not-a-page',
	])('%s shows no notes, so it uses the full content column', path => {
		expect(isNoteCharmLanePath(path)).toBe(false);
	});
});
