/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// サムネイルの無い動画は、押すまで <video> も <source> も描かない（描いた時点で相手のサーバーに IP が届くため）。

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import ConcrntMediaList from './ConcrntMediaList.vue';
import { concrntDriveFiles } from '@/utility/concrnt/content.js';

const pref = vi.hoisted(() => ({ nsfw: 'respect', dataSaver: { media: false }, confirmWhenRevealingSensitiveMedia: false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: pref } }));
vi.mock('@/os.js', () => ({ confirm: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
// MkMediaVideo の代わり。描かれたものを見て、<video> の有無を確かめる。
vi.mock('@/components/MkMediaList.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return {
		default: defineComponent({
			props: ['mediaList'],
			setup: p => () => h('div', { 'data-media-list': '' }, p.mediaList.map((file: { type: string; url: string; thumbnailUrl: string | null }) =>
				file.type.startsWith('video/') && !file.thumbnailUrl ? h('video', [h('source', { src: file.url })]) : h('img', { src: file.thumbnailUrl ?? file.url }))),
		}),
	};
});

const cleanups: (() => void)[] = [];
const owner = { uri: 'cckv://x', createdAt: '2026-12-13T00:00:00Z' };

async function mount(media: Parameters<typeof concrntDriveFiles>[1]): Promise<HTMLElement> {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntMediaList, { mediaList: concrntDriveFiles(owner, media) }) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	for (let tick = 0; tick < 5; tick++) { await Promise.resolve(); await nextTick(); }
	return target;
}

async function click(el: Element | null): Promise<void> {
	(el as HTMLElement).click();
	for (let tick = 0; tick < 5; tick++) { await Promise.resolve(); await nextTick(); }
}

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); pref.nsfw = 'respect'; });

describe('ConcrntMediaList', () => {
	test('サムネイルの無い動画は、押す前は video・source・元のホストがどこにも無く、押すと video が出る', async () => {
		const el = await mount([{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: false }]);
		expect(el.querySelector('video')).toBeNull();
		expect(el.querySelector('source')).toBeNull();
		expect(el.innerHTML).not.toContain('cdn.example');
		expect(el.querySelector('.ti-player-play')).not.toBeNull();
		expect(el.textContent).toContain('再生すると元のサーバーから読み込みます');
		await click(el.querySelector('[data-concrnt-play-cover]'));
		expect(el.querySelector('video source')?.getAttribute('src')).toBe('https://cdn.example/v.mp4');
		expect(el.querySelector('[data-concrnt-play-cover]')).toBeNull();
	});

	test('HLS も同じ。プロキシ経由のサムネイルがある動画と画像は、覆わずそのまま MkMediaList に渡す', async () => {
		const el = await mount([
			{ url: 'https://cdn.example/live.m3u8', type: 'application/vnd.apple.mpegurl', sensitive: false },
			{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', thumbnailUrl: 'https://cdn.example/v.jpg', sensitive: false },
			{ url: 'https://cdn.example/a.png', type: 'image/png', sensitive: false },
		]);
		expect(el.querySelectorAll('[data-concrnt-play-cover]')).toHaveLength(1);
		const srcs = [...el.querySelectorAll('img')].map(img => img.getAttribute('src'));
		expect(srcs).toHaveLength(2);
		for (const src of srcs) expect(src?.startsWith('https://proxy.example/')).toBe(true);
		expect(el.querySelector('video')).toBeNull();
	});

	test('センシティブの覆いが先。外してから「押すと再生」の覆いが出て、押すまで video は出ない', async () => {
		const el = await mount([{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: true }]);
		expect(el.querySelector('[data-concrnt-sensitive-cover]')).not.toBeNull();
		expect(el.querySelector('[data-concrnt-play-cover]')).toBeNull();
		expect(el.innerHTML).not.toContain('cdn.example');
		await click(el.querySelector('[data-concrnt-sensitive-cover]'));
		expect(el.querySelector('[data-concrnt-sensitive-cover]')).toBeNull();
		expect(el.querySelector('[data-concrnt-play-cover]')).not.toBeNull();
		expect(el.querySelector('video')).toBeNull();
		await click(el.querySelector('[data-concrnt-play-cover]'));
		expect(el.querySelector('video')).not.toBeNull();
	});

	test('AP の動画の覆いは ConcrntNote の添付でも同じ（サムネイル無し）', async () => {
		const el = await mount([{ url: 'https://cdn.example/ap.mp4', type: 'video/mp4', sensitive: false }, { url: 'http://cdn.example/bad.png', type: 'image/png', sensitive: false }]);
		expect(el.querySelectorAll('[data-concrnt-play-cover]')).toHaveLength(1);
		expect(el.innerHTML).not.toContain('bad.png');
	});
});
