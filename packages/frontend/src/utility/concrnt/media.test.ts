/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it, vi } from 'vitest';
import { concrntAvatarUrl, concrntBannerUrl, concrntEmojiUrl } from './media.js';

const pref = vi.hoisted(() => ({ disableShowingAnimatedImages: false, dataSaver: { avatar: false } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: pref } }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
// 静止画は、emoji=1・avatar=1 の手がかりを付けたプロキシの URL に static を足した形（Hataskey と同じ）。
const still = (url: string, type: string): string => proxy(proxy(url, type), 'static');
const proxy = (url: string, type: string): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

describe('concrntAvatarUrl', () => {
	it('uses the avatar proxy, and a still image when animated images are turned off', () => {
		expect(concrntAvatarUrl('https://cdn.example/a.gif')).toBe(proxy('https://cdn.example/a.gif', 'avatar'));
		pref.disableShowingAnimatedImages = true;
		expect(concrntAvatarUrl('https://cdn.example/a.gif')).toBe(still('https://cdn.example/a.gif', 'avatar'));
		pref.disableShowingAnimatedImages = false;
		pref.dataSaver.avatar = true;
		expect(concrntAvatarUrl('https://cdn.example/a.gif')).toBe(still('https://cdn.example/a.gif', 'avatar'));
		pref.dataSaver.avatar = false;
	});
	it('refuses what is not a safe https URL', () => {
		expect(concrntAvatarUrl('javascript:alert(1)')).toBeUndefined();
		expect(concrntAvatarUrl(undefined)).toBeUndefined();
	});
	it('uses a still image for emoji and the banner when animated images are turned off', () => {
		expect(concrntEmojiUrl('https://cdn.example/e.gif')).toBe(proxy('https://cdn.example/e.gif', 'emoji'));
		expect(concrntBannerUrl('https://cdn.example/b.gif')).toBe(proxy('https://cdn.example/b.gif', 'image'));
		pref.disableShowingAnimatedImages = true;
		expect(concrntEmojiUrl('https://cdn.example/e.gif')).toBe(still('https://cdn.example/e.gif', 'emoji'));
		expect(concrntBannerUrl('https://cdn.example/b.gif')).toBe(proxy('https://cdn.example/b.gif', 'static'));
		expect(concrntEmojiUrl('http://cdn.example/e.gif')).toBeUndefined();
		pref.disableShowingAnimatedImages = false;
	});
});
