/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { entities } from 'misskey-js';

const mocks = vi.hoisted(() => ({ s: { showingAnimatedImages: 'inactive', enableHighQualityImagePlaceholders: true, disableShowingAnimatedImages: false, loadRawImages: false, nsfw: 'ignore', nsfwOpenBehavior: 'click', highlightSensitiveMedia: false, dataSaver: { media: false } } }));
vi.mock('@/preferences.js', () => ({ prefer: mocks }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/utility/get-file-menu.js', () => ({ getFileMenu: () => [] }));
vi.mock('@/components/MkRippleEffect.vue', () => ({ default: {} }));
vi.mock('@/utility/media-proxy.js', () => ({ getStaticImageUrl: (url: string) => `static:${url}` }));
vi.mock('@/components/MkImgWithBlurhash.vue', () => ({ default: {
	props: { src: String, lazy: Boolean },
	render(this: { src: string; lazy: boolean }) { return h('i', { 'data-src': this.src, 'data-lazy': this.lazy }); },
} }));

import MkMediaImage from './MkMediaImage.vue';

let unmount = () => {};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
	unmount();
	vi.useRealTimers();
	mocks.s.showingAnimatedImages = 'inactive';
	mocks.s.disableShowingAnimatedImages = false;
});

function mount(type: string, thumbnailUrl = 'thumb') {
	const host = window.document.createElement('div');
	const image = { id: 'a', name: 'a', type, url: 'full', thumbnailUrl, properties: {}, isSensitive: false } as unknown as entities.DriveFile;
	const app = createApp({ render: () => h(MkMediaImage, { image, controls: false }) });
	app.mount(host);
	unmount = () => app.unmount();
	const img = host.querySelector('i')!;
	return { img, src: () => img.dataset.src };
}

test('動かない形式は、操作が無くても静止版を取り直さない', async () => {
	const { src } = mount('image/jpeg');
	expect(src()).toBe('thumb');
	vi.advanceTimersByTime(6000);
	await nextTick();
	expect(src()).toBe('thumb');
});

test('動くことがある形式は、今までどおり操作が無ければ静止し、触れると戻る', async () => {
	for (const type of ['image/webp', 'image/png', 'image/apng', 'image/avif', 'image/gif']) {
		const { src } = mount(type);
		vi.advanceTimersByTime(6000);
		await nextTick();
		expect(src(), type).toBe('static:full');
		window.dispatchEvent(new Event('touchstart'));
		await nextTick();
		expect(src(), type).toBe('thumb');
		unmount();
	}
});

test('アニメーション画像を再生しない設定では、形式によらず今までどおり静止版を出す', () => {
	mocks.s.disableShowingAnimatedImages = true;
	expect(mount('image/jpeg').src()).toBe('static:full');
});

test('添付画像は、画面に近づいてから読み込む', () => {
	expect(mount('image/jpeg').img.dataset.lazy).toBe('true');
});
