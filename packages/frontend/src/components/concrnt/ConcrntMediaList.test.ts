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
const lightbox = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/os.js', () => ({ confirm: vi.fn(), popupAsyncWithDialog: async (_component: Promise<unknown>, props: unknown) => { lightbox.open(props); return { dispose: vi.fn() }; } }));
vi.mock('@/components/MkLightbox.vue', () => ({ default: {} }));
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

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); pref.nsfw = 'respect'; pref.dataSaver.media = false; lightbox.open.mockClear(); });

describe('ConcrntMediaList', () => {
	test('サムネイルの無い動画は、押す前は video・source・元のホストがどこにも無く、押すとビューアが 1 回で開く', async () => {
		const el = await mount([{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: false }]);
		expect(el.querySelector('video')).toBeNull();
		expect(el.querySelector('source')).toBeNull();
		expect(el.innerHTML).not.toContain('cdn.example');
		expect(el.querySelector('.ti-player-play')).not.toBeNull();
		expect(el.textContent).toContain('再生すると元のサーバーから読み込みます');
		await click(el.querySelector('[data-concrnt-play-cover]'));
		expect(lightbox.open).toHaveBeenCalledTimes(1);
		const props = lightbox.open.mock.calls[0][0] as { contents: { type: string; url: string }[]; initiallyRevealedContentIds: string[] };
		expect(props.contents).toHaveLength(1);
		expect(props.contents[0]).toMatchObject({ type: 'video', url: 'https://cdn.example/v.mp4' });
		expect(props.initiallyRevealedContentIds).toEqual([(props.contents[0] as unknown as { id: string }).id]);
		// MkMediaVideo を挟まないので、最初のこまに替わらず、覆いも二重にならない。
		expect(el.querySelector('video')).toBeNull();
	});

	test('HLS も覆う。プロキシ経由のサムネイルがある動画と画像は、覆わずそのまま MkMediaList に渡す', async () => {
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
		// ビューアで開けない型は、押したあとに MkMediaList の行を出す。
		await click(el.querySelector('[data-concrnt-play-cover]'));
		expect(lightbox.open).not.toHaveBeenCalled();
		expect(el.querySelector('[data-concrnt-play-cover]')).toBeNull();
	});

	test('サムネイルのある動画も、ビューアで再生すると元のサーバーから読むので、その一言を添える（画像だけなら出さない）', async () => {
		const video = await mount([
			{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', thumbnailUrl: 'https://cdn.example/v.jpg', sensitive: false },
			{ url: 'https://cdn.example/a.png', type: 'image/png', sensitive: false },
		]);
		const note = video.querySelector('[data-concrnt-origin-note]');
		expect(note?.textContent).toContain('再生すると元のサーバーから読み込みます');
		expect(note?.querySelector('i')?.className).toMatch(/^ti ti-/);
		expect(video.querySelectorAll('[data-concrnt-play-cover]')).toHaveLength(0);
		const image = await mount([{ url: 'https://cdn.example/a.png', type: 'image/png', sensitive: false }]);
		expect(image.querySelector('[data-concrnt-origin-note]')).toBeNull();
	});

	test('センシティブの覆いが先。外してから「押すと再生」の覆いが出て、押すまでビューアも video も出ない', async () => {
		const el = await mount([{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: true }]);
		expect(el.querySelector('[data-concrnt-sensitive-cover]')).not.toBeNull();
		expect(el.querySelector('[data-concrnt-play-cover]')).toBeNull();
		expect(el.innerHTML).not.toContain('cdn.example');
		await click(el.querySelector('[data-concrnt-sensitive-cover]'));
		expect(el.querySelector('[data-concrnt-sensitive-cover]')).toBeNull();
		expect(el.querySelector('[data-concrnt-play-cover]')).not.toBeNull();
		expect(lightbox.open).not.toHaveBeenCalled();
		await click(el.querySelector('[data-concrnt-play-cover]'));
		expect(lightbox.open).toHaveBeenCalledTimes(1);
		expect(el.querySelector('video')).toBeNull();
	});

	test('「常に隠す」・データセーバーの覆いはこちらが受け持ち、外したあとにもう一度出ない。音声は ti-music と音声の字', async () => {
		pref.dataSaver.media = true;
		const el = await mount([
			{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: false },
			{ url: 'https://cdn.example/s.mp3', type: 'audio/mpeg', sensitive: false },
		]);
		const covers = [...el.querySelectorAll('[data-concrnt-sensitive-cover]')];
		expect(covers).toHaveLength(2);
		expect(covers[0].querySelector('.ti-movie')).not.toBeNull();
		expect(covers[0].textContent).toContain('動画');
		expect(covers[1].querySelector('.ti-music')).not.toBeNull();
		expect(covers[1].textContent).toContain('音声');
		await click(covers[0]);
		await click(el.querySelector('[data-concrnt-sensitive-cover]'));
		expect(el.querySelectorAll('[data-concrnt-play-cover]')).toHaveLength(2);
		expect(el.querySelector('[data-concrnt-sensitive-cover]')).toBeNull();
		expect(el.querySelector('video')).toBeNull();
		await click(el.querySelectorAll('[data-concrnt-play-cover]')[1]);
		expect((lightbox.open.mock.calls[0][0] as { contents: { type: string }[] }).contents[0].type).toBe('audio');
	});

	test('安全でない URL の画像は並びから外れる', async () => {
		const el = await mount([{ url: 'https://cdn.example/ap.mp4', type: 'video/mp4', sensitive: false }, { url: 'http://cdn.example/bad.png', type: 'image/png', sensitive: false }]);
		expect(el.querySelectorAll('[data-concrnt-play-cover]')).toHaveLength(1);
		expect(el.innerHTML).not.toContain('bad.png');
	});
});
