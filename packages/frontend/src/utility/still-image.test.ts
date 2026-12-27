/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { hasStillThumbnail, isStillAvatarUrl } from './still-image.js';

const own = 'https://example.test/files/thumbnail-a.webp';

describe('動かないと分かっている画像', () => {
	test('コマを持てない形式は、縮小版も動かない', () => {
		expect(hasStillThumbnail({ type: 'image/jpeg', thumbnailUrl: own })).toBe(true);
		expect(hasStillThumbnail({ type: 'image/bmp', thumbnailUrl: own })).toBe(true);
	});

	test('動くことがある形式と、分からない形式は、動かないとは言わない', () => {
		for (const type of ['image/webp', 'image/png', 'image/apng', 'image/gif', 'image/avif', 'image/svg+xml', 'application/octet-stream', '']) {
			expect(hasStillThumbnail({ type, thumbnailUrl: own }), type).toBe(false);
		}
	});

	test('サーバーが静止版として返した縮小版は、形式によらず動かない', () => {
		expect(hasStillThumbnail({ type: 'image/webp', thumbnailUrl: 'https://proxy.test/proxy/static.webp?url=https%3A%2F%2Fremote.test%2Fa.webp&static=1' })).toBe(true);
		expect(hasStillThumbnail({ type: 'image/webp', thumbnailUrl: 'https://proxy.test/proxy/image.webp?url=https%3A%2F%2Fremote.test%2Fstatic.webp%3Fstatic%3D1' })).toBe(false);
	});

	test('縮小版が無い・URL として読めないときは、動かないとは言わない', () => {
		expect(hasStillThumbnail({ type: 'image/jpeg', thumbnailUrl: null })).toBe(false);
		expect(hasStillThumbnail({ type: 'image/webp', thumbnailUrl: 'http://[' })).toBe(false);
	});

	test('アイコンは、このサーバーが作る模様だけを動かないとみなす', () => {
		expect(isStillAvatarUrl(`${window.location.origin}/identicon/alice@example.test`)).toBe(true);
		expect(isStillAvatarUrl('https://remote.test/identicon/alice')).toBe(false);
		expect(isStillAvatarUrl(`${window.location.origin}/proxy/avatar.webp?url=a&avatar=1`)).toBe(false);
		expect(isStillAvatarUrl(null)).toBe(false);
	});
});
