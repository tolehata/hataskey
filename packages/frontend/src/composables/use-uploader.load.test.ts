/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 縮小の部品は分けて読む。読めなかったときに、縮小していない画像を黙って送らないことを確かめる
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp } from 'vue';
import type { App } from 'vue';

const resizer = vi.hoisted(() => ({ resize: null as unknown as (file: File) => Promise<Blob> }));

vi.mock('@misskey-dev/browser-image-resizer', () => ({ readAndCompressImage: (file: File) => resizer.resize(file) }));
vi.mock('@/utility/watermark.js', () => ({ WatermarkRenderer: class {} }));
vi.mock('is-file-animated', () => ({ default: async () => false }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { somethingHappened: 'error', watermark: 'watermark', compress: 'compress', _uploader: {}, _imageEffector: {}, _compression: { _quality: {}, _size: {} } } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { keepOriginalFilename: true, defaultImageCompressionLevel: 2, defaultVideoCompressionLevel: 0, defaultWatermarkPresetId: null, watermarkPresets: [{ id: 'mark', name: 'mark', layers: [] }] } } }));
vi.mock('@/utility/isWebpSupported.js', () => ({ isWebpSupported: () => true }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: vi.fn(), UploadAbortedError: class extends Error {} }));
vi.mock('@/utility/lightbox.js', () => ({ isPreviewable: () => false, getType: () => 'image' }));
vi.mock('@/os.js', () => ({ alert: vi.fn(), cropImageFile: vi.fn() }));
vi.mock('@/i.js', () => ({ ensureSignin: () => ({ alwaysMarkNsfw: false, policies: { watermarkAvailable: true } }) }));

let app: App | undefined;

beforeEach(() => {
	vi.resetModules();
	resizer.resize = vi.fn(async () => new Blob(['s'], { type: 'image/webp' }));
	vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close: vi.fn() }));
});
afterEach(() => {
	app?.unmount();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function mount() {
	const { useUploader } = await import('./use-uploader.js');
	let uploader: ReturnType<typeof useUploader>;
	app = createApp({ setup() { uploader = useUploader(); return () => null; } });
	app.mount(window.document.createElement('div'));
	return uploader!;
}

const image = () => new File(['original image'], 'a.png', { type: 'image/png' });

test('付けた画像を、読んだ部品で縮小する', async () => {
	const uploader = await mount();
	uploader.addFiles([image()]);
	await vi.waitFor(() => expect(uploader.items.value[0].preprocessing).toBe(false));
	expect(resizer.resize).toHaveBeenCalledOnce();
	expect(uploader.items.value[0].compressedSize).toBe(1);
});

test('部品を読めなかったら、元の画像を残さずに知らせる', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.doMock('@misskey-dev/browser-image-resizer', () => { throw new Error('Failed to fetch dynamically imported module'); });
	const uploader = await mount();
	const { alert } = await import('@/os.js');
	uploader.addFiles([image()]);
	await vi.waitFor(() => expect(alert).toHaveBeenCalledOnce());
	expect(uploader.items.value).toHaveLength(0);
});

describe('付けたあとの変更で部品を読めなかったとき', () => {
	type Menu = { icon?: string; text?: unknown; children?: Menu[]; action?: () => unknown };
	const child = (menu: Menu[], icon: string, pick: (child: Menu) => boolean) => menu.find(item => item.icon === icon)!.children!.find(pick)!;

	async function attached() {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const uploader = await mount();
		const os = await import('@/os.js');
		uploader.addFiles([image()]);
		await vi.waitFor(() => expect(uploader.items.value[0].preprocessing).toBe(false));
		const item = uploader.items.value[0];
		item.caption = '説明';
		return { uploader, os, before: { ...item } };
	}

	test.each(['透かし', '切り抜き'] as const)('%s：添付・説明・前の設定と、前に縮小した画像を残して知らせる', async change => {
		vi.doMock('@/utility/watermark.js', () => { throw new Error('Failed to fetch dynamically imported module'); });
		vi.doMock('@misskey-dev/browser-image-resizer', () => ({ readAndCompressImage: (file: File) => resizer.resize(file) }));
		const { uploader, os, before } = await attached();
		const menu = uploader.getMenu(uploader.items.value[0]) as Menu[];
		if (change === '透かし') {
			child(menu, 'ti ti-copyright', item => item.text === 'mark').action!();
		} else {
			vi.mocked(os.cropImageFile).mockResolvedValue(new File(['cropped'], 'a.png', { type: 'image/png' }));
			uploader.items.value[0].watermarkPresetId = before.watermarkPresetId = 'mark';
			child(menu, 'ti ti-photo-edit', item => item.icon === 'ti ti-crop').action!();
		}
		await vi.waitFor(() => expect(os.alert).toHaveBeenCalledOnce());
		expect(uploader.items.value).toHaveLength(1);
		const { objectUrl, thumbnail, ...rest } = uploader.items.value[0];
		const { objectUrl: _url, thumbnail: _thumbnail, ...expected } = before;
		expect(rest).toEqual(expected);
		expect(rest.preprocessedFile).toBe(before.preprocessedFile);
		expect(rest.file).toBe(before.file);
		expect(thumbnail).toBe(objectUrl);
		expect(uploader.readyForUpload.value).toBe(true);
	});
});
