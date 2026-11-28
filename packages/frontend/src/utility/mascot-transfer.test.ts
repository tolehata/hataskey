/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// @vitest-environment node

import { Buffer } from 'node:buffer';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	exportMascotImages, importMascotImages, MAX_MASCOT_ASSET_BYTES, MAX_MASCOT_IMAGE_BYTES, resolveMascotImageUrl, resolveMascotPreviewImages,
} from './mascot-transfer.js';
import type { MascotTransferAsset, MascotTransferDeps, MascotTransferFile, MascotTransferImage } from './mascot-transfer.js';
import { createMascotTransferDeps } from './mascot-transfer-client.js';

const clientMocks = vi.hoisted(() => ({ show: vi.fn(), upload: vi.fn(), proxy: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ url: 'https://mascot.example' }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: clientMocks.upload }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: clientMocks.show }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: clientMocks.proxy }));

const ORIGIN = 'https://mascot.example';
// A real 1x1 PNG; byte-level validation must also reject non-images carrying an image MIME.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0e0AAAAASUVORK5CYII=';
const pngBytes = Uint8Array.from(atob(PNG_BASE64), char => char.charCodeAt(0));
const png = () => new Blob([pngBytes], { type: 'image/png' });
const image = (name = 'portrait'): MascotTransferImage => ({ url: `${ORIGIN}/files/${name}.png`, driveFileId: name, label: name });
const file = (name = 'portrait', patch: Partial<MascotTransferFile> = {}): MascotTransferFile => ({ id: name, url: `${ORIGIN}/files/${name}.png`, type: 'image/png', size: pngBytes.length, userId: 'me', ...patch });
const asset = (references = [image()]): MascotTransferAsset => ({ mimeType: 'image/png', base64: PNG_BASE64, references: references.map(item => ({ url: item.url ?? '', driveFileId: item.driveFileId ?? null })) });

function dependencies(patch: Partial<MascotTransferDeps> = {}): MascotTransferDeps {
	return {
		origin: ORIGIN, currentUserId: 'me',
		showFile: vi.fn(async () => Promise.reject({ code: 'NO_SUCH_FILE' })),
		fetchImage: vi.fn(async () => png()),
		uploadImage: vi.fn(async () => file('uploaded')),
		...patch,
	};
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('embedded mascot selection previews', () => {
	test('resolves archived bytes by reference even when the original image no longer exists', async () => {
		const reference = { ...image(), url: 'https://gone.example/deleted.png' };
		const previews = resolveMascotPreviewImages([reference, reference, image('other')], [asset([reference])], ORIGIN);
		expect(previews[0]).toBeInstanceOf(Blob);
		expect(new Uint8Array(await previews[0]!.arrayBuffer())).toEqual(pngBytes);
		expect(previews[1]).toBe(previews[0]);
		expect(previews[2]).toBeNull();
	});

	test('leaves legacy references available for URL fallback', () => {
		expect(resolveMascotPreviewImages([image(), image('smile')], undefined, ORIGIN)).toEqual([null, null]);
	});

	test('rejects invalid embedded bytes and excessive image counts before creating previews', () => {
		expect(() => resolveMascotPreviewImages([image()], [{ ...asset(), base64: 'AAAA' }], ORIGIN)).toThrow('IMAGE_TYPE');
		expect(() => resolveMascotPreviewImages([image()], [{ ...asset(), base64: '!' }], ORIGIN)).toThrow('INVALID_ASSETS');
		expect(() => resolveMascotPreviewImages(Array.from({ length: 65 }, () => image()), undefined, ORIGIN)).toThrow('TOTAL_TOO_LARGE');
		expect(() => resolveMascotPreviewImages([image()], Array.from({ length: 65 }, () => asset()), ORIGIN)).toThrow('INVALID_ASSETS');
	});

	test('retains per-image and total embedded size limits for preview decoding', () => {
		const bytes = new Uint8Array(MAX_MASCOT_IMAGE_BYTES);
		bytes.set(pngBytes);
		const base64 = Buffer.from(bytes).toString('base64');
		const tooLarge = Buffer.from(new Uint8Array(MAX_MASCOT_IMAGE_BYTES + 1)).toString('base64');
		expect(() => resolveMascotPreviewImages([image()], [{ ...asset(), base64: tooLarge }], ORIGIN)).toThrow('IMAGE_TOO_LARGE');
		const assets = Array.from({ length: Math.floor(MAX_MASCOT_ASSET_BYTES / bytes.length) + 1 }, (_, i) => ({ ...asset([image(String(i))]), base64 }));
		expect(() => resolveMascotPreviewImages([image()], assets, ORIGIN)).toThrow('TOTAL_TOO_LARGE');
	});
});

describe('portable mascot images', () => {
	test('exports every image slot, deduplicates identical bytes and preserves source data', async () => {
		const original = {
			name: 'character', expressions: [image(), image('smile')],
			notifyExpression: image('notice'), notifyExpression2: image('notice-two'),
			birthdayExpression: image('birthday'), charBirthdayExpression: image('character-birthday'),
		};
		const before = JSON.stringify(original);
		const deps = dependencies();
		const result = await exportMascotImages(original, deps);
		expect(result.assets).toHaveLength(1);
		expect(result.assets[0].references).toHaveLength(6);
		expect(result.assets[0].base64).toBe(PNG_BASE64);
		expect(result.character).toEqual(original);
		expect(result.character).not.toBe(original);
		expect(JSON.stringify(original)).toBe(before);
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('exports an owned ID with its current URL and downloads repeated references once', async () => {
		const original = { expressions: [image(), image()], notifyExpression: image() };
		const deps = dependencies({ showFile: vi.fn(async () => file('portrait', { url: `${ORIGIN}/files/current.png` })) });
		const result = await exportMascotImages(original, deps);
		expect(result.character.expressions.every(item => item.url?.endsWith('/current.png'))).toBe(true);
		expect(result.assets[0].references).toEqual([{ url: `${ORIGIN}/files/current.png`, driveFileId: 'portrait' }]);
		expect(deps.fetchImage).toHaveBeenCalledTimes(1);
		expect(original.expressions[0].url).toBe(image().url);
	});

	test('restores v2 bytes when the old server and its IDs no longer exist', async () => {
		const reference = { ...image(), url: 'https://old.example/deleted.png' };
		const original = { expressions: [reference], notifyExpression: reference };
		const deps = dependencies({ fetchImage: vi.fn(async () => { throw new Error('unreachable'); }) });
		const restored = await importMascotImages(original, [asset([reference])], deps);
		expect(restored.expressions[0]).toMatchObject({ url: file('uploaded').url, driveFileId: 'uploaded' });
		expect(restored.notifyExpression).toMatchObject({ driveFileId: 'uploaded' });
		expect(deps.fetchImage).not.toHaveBeenCalled();
		expect(deps.uploadImage).toHaveBeenCalledTimes(1);
		expect(original.expressions[0]).toEqual(reference);
	});

	test('v2 reuses an owned image only after comparing its actual bytes', async () => {
		const deps = dependencies({ showFile: vi.fn(async () => file()) });
		const restored = await importMascotImages({ expressions: [image()] }, [asset()], deps);
		expect(restored.expressions[0].driveFileId).toBe('portrait');
		expect(deps.fetchImage).toHaveBeenCalledTimes(1);
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('all notification and birthday slots can restore from their embedded images', async () => {
		const original = {
			expressions: [image()], notifyExpression: image('notice'), notifyExpression2: image('notice-two'),
			birthdayExpression: image('birthday'), charBirthdayExpression: image('character-birthday'),
		};
		const deps = dependencies();
		const embedded = asset([image(), image('notice'), image('notice-two'), image('birthday'), image('character-birthday')]);
		const restored = await importMascotImages(original, [embedded], deps);
		for (const value of [restored.expressions[0], restored.notifyExpression, restored.notifyExpression2, restored.birthdayExpression, restored.charBirthdayExpression]) {
			expect(value.driveFileId).toBe('uploaded');
		}
		expect(deps.uploadImage).toHaveBeenCalledTimes(1);
	});

	test('v2 does not substitute another image when a local ID collides', async () => {
		const wrongBytes = new Uint8Array([...pngBytes, 12]);
		const deps = dependencies({
			showFile: vi.fn(async () => file()),
			fetchImage: vi.fn(async () => new Blob([wrongBytes], { type: 'image/png' })),
		});
		const restored = await importMascotImages({ expressions: [image()] }, [asset()], deps);
		expect(restored.expressions[0].driveFileId).toBe('uploaded');
		expect(deps.uploadImage).toHaveBeenCalledTimes(1);
		expect(new Uint8Array(await vi.mocked(deps.uploadImage).mock.calls[0][0].arrayBuffer())).toEqual(pngBytes);
	});

	test('v2 can restore an owned image with an unreachable stored URL from the embedded bytes', async () => {
		const deps = dependencies({ showFile: vi.fn(async () => file()), fetchImage: vi.fn(async () => { throw new TypeError('CORS'); }) });
		const restored = await importMascotImages({ expressions: [image()] }, [asset()], deps);
		expect(restored.expressions[0].driveFileId).toBe('uploaded');
	});

	test('legacy same-server sharing creates an owned copy instead of retaining the other user ID', async () => {
		const deps = dependencies({ showFile: vi.fn(async () => Promise.reject({ code: 'ACCESS_DENIED' })) });
		const restored = await importMascotImages({ expressions: [image()] }, undefined, deps);
		expect(restored.expressions[0].driveFileId).toBe('uploaded');
		expect(deps.uploadImage).toHaveBeenCalledTimes(1);
	});

	test('legacy owned references are reused and relative URLs become the current absolute URL', async () => {
		const deps = dependencies({ showFile: vi.fn(async () => file()) });
		const restored = await importMascotImages({ expressions: [{ ...image(), url: '/files/portrait.png' }] }, undefined, deps);
		expect(restored.expressions[0].url).toBe(file().url);
		expect(deps.fetchImage).not.toHaveBeenCalled();
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('legacy foreign-origin ID collisions and moderator-visible other-user images are copied', async () => {
		const foreign = { ...image(), url: 'https://foreign.example/files/portrait.png' };
		for (const owner of ['me', 'someone-else']) {
			const deps = dependencies({ showFile: vi.fn(async () => file('portrait', { userId: owner })) });
			const restored = await importMascotImages({ expressions: [foreign] }, undefined, deps);
			expect(restored.expressions[0].driveFileId).toBe('uploaded');
			expect(deps.fetchImage).toHaveBeenCalledWith(foreign.url, expect.any(AbortSignal));
		}
	});

	test('an upload response without ownership is checked through show before publishing', async () => {
		const deps = dependencies({
			showFile: vi.fn(async query => 'fileId' in query && query.fileId === 'uploaded' ? file('uploaded') : Promise.reject({ code: 'NO_SUCH_FILE' })),
			uploadImage: vi.fn(async () => file('uploaded', { userId: null })),
		});
		const restored = await importMascotImages({ expressions: [image()] }, [asset()], deps);
		expect(restored.expressions[0].driveFileId).toBe('uploaded');
		expect(deps.showFile).toHaveBeenLastCalledWith({ fileId: 'uploaded' }, expect.any(AbortSignal));
	});

	test('selection may leave unused assets and regenerated expression IDs', async () => {
		const source = image('selected');
		const deps = dependencies();
		const restored = await importMascotImages({ expressions: [{ ...source, id: 'new-expression-id' }] }, [asset([image('unused'), source])], deps);
		expect(restored.expressions[0]).toMatchObject({ id: 'new-expression-id', driveFileId: 'uploaded' });
		expect(deps.uploadImage).toHaveBeenCalledTimes(1);
	});

	test('prepares every image before upload and reports the failed slot without mutating the character', async () => {
		const original = { expressions: [image()], birthdayExpression: image('missing-birthday') };
		const before = JSON.stringify(original);
		const deps = dependencies({ fetchImage: vi.fn(async source => {
			if (source.includes('missing-birthday')) throw new Error('404');
			return png();
		}) });
		await expect(importMascotImages(original, undefined, deps)).rejects.toMatchObject({ code: 'IMAGE_FETCH_FAILED', slot: 'birthdayExpression', label: 'missing-birthday' });
		expect(deps.uploadImage).not.toHaveBeenCalled();
		expect(JSON.stringify(original)).toBe(before);
	});

	test('missing legacy image bytes cannot be silently recovered', async () => {
		const deps = dependencies({ fetchImage: vi.fn(async () => { throw new Error('404'); }) });
		await expect(importMascotImages({ expressions: [image()] }, undefined, deps)).rejects.toMatchObject({ code: 'IMAGE_FETCH_FAILED', slot: 'expressions[0]' });
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'file:///tmp/a.png', '//other.example/a.png', 'https://user:secret@example.com/a.png', '/\\other.example/a.png'])('rejects unsafe image URL %s before requests', async source => {
		const deps = dependencies();
		await expect(importMascotImages({ expressions: [{ url: source }] }, undefined, deps)).rejects.toMatchObject({ code: 'INVALID_IMAGE_URL' });
		expect(deps.fetchImage).not.toHaveBeenCalled();
		expect(deps.showFile).not.toHaveBeenCalled();
		expect(() => resolveMascotImageUrl(source, ORIGIN)).toThrow();
	});

	test.each(['not base64', '!!!!', 'YWJj=', 'YR==', ''])('rejects malformed or noncanonical base64 %s', async base64 => {
		const deps = dependencies();
		await expect(importMascotImages({ expressions: [image()] }, [{ ...asset(), base64 }], deps)).rejects.toMatchObject({ code: 'INVALID_ASSETS' });
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('rejects unsupported MIME, disguised non-images and mismatched signatures', async () => {
		const deps = dependencies();
		await expect(importMascotImages({ expressions: [image()] }, [{ ...asset(), mimeType: 'image/svg+xml' }], deps)).rejects.toMatchObject({ code: 'INVALID_ASSETS' });
		await expect(importMascotImages({ expressions: [image()] }, [{ ...asset(), base64: btoa('<svg></svg>') }], deps)).rejects.toMatchObject({ code: 'IMAGE_TYPE' });
		await expect(importMascotImages({ expressions: [image()] }, [{ ...asset(), mimeType: 'image/jpeg' }], deps)).rejects.toMatchObject({ code: 'IMAGE_TYPE' });
		expect(deps.showFile).not.toHaveBeenCalled();
	});

	test('accepts JPEG, GIF and WebP signatures without converting their bytes', async () => {
		const fixtures = [
			{ mimeType: 'image/jpeg', bytes: new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]) },
			{ mimeType: 'image/gif', bytes: new TextEncoder().encode('GIF89a123456') },
			{ mimeType: 'image/webp', bytes: new TextEncoder().encode('RIFF1234WEBP1234') },
		] as const;
		for (const fixture of fixtures) {
			const deps = dependencies({ uploadImage: vi.fn(async () => file('uploaded', { type: fixture.mimeType, size: fixture.bytes.length })) });
			const embedded = { ...asset(), mimeType: fixture.mimeType, base64: Buffer.from(fixture.bytes).toString('base64') };
			await importMascotImages({ expressions: [image()] }, [embedded], deps);
			expect(new Uint8Array(await vi.mocked(deps.uploadImage).mock.calls[0][0].arrayBuffer())).toEqual(fixture.bytes);
		}
	});

	test('rejects overlarge images before upload', async () => {
		const bytes = new Uint8Array(MAX_MASCOT_IMAGE_BYTES + 1);
		bytes.set(pngBytes);
		const deps = dependencies({ fetchImage: vi.fn(async () => new Blob([bytes], { type: 'image/png' })) });
		await expect(importMascotImages({ expressions: [image()] }, undefined, deps)).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('bounds all embedded assets, including unused assets, before any requests', async () => {
		const bytes = new Uint8Array(MAX_MASCOT_IMAGE_BYTES);
		bytes.set(pngBytes);
		const base64 = Buffer.from(bytes).toString('base64');
		const count = Math.floor(MAX_MASCOT_ASSET_BYTES / MAX_MASCOT_IMAGE_BYTES) + 1;
		const assets = Array.from({ length: count }, (_, index) => ({ ...asset([image(`image-${index}`)]), base64 }));
		const deps = dependencies();
		await expect(importMascotImages({ expressions: [image()] }, assets, deps)).rejects.toMatchObject({ code: 'TOTAL_TOO_LARGE' });
		expect(deps.showFile).not.toHaveBeenCalled();
	});

	test('rejects conflicting references rather than selecting arbitrary bytes', async () => {
		const deps = dependencies();
		await expect(importMascotImages({ expressions: [image()] }, [asset(), asset()], deps)).rejects.toMatchObject({ code: 'INVALID_ASSETS' });
	});

	test('aborts timed-out image work even when a dependency never settles', async () => {
		vi.useFakeTimers();
		let requestSignal: AbortSignal | undefined;
		const deps = dependencies({ timeoutMs: 20, fetchImage: vi.fn(async (_source, signal) => {
			requestSignal = signal;
			return new Promise<Blob>(() => {});
		}) });
		const pending = importMascotImages({ expressions: [image()] }, undefined, deps);
		const rejection = expect(pending).rejects.toMatchObject({ code: 'IMAGE_TIMEOUT', slot: 'expressions[0]' });
		await vi.advanceTimersByTimeAsync(25);
		await rejection;
		expect(requestSignal?.aborted).toBe(true);
		expect(deps.uploadImage).not.toHaveBeenCalled();
	});

	test('reports upload failure and leaves the source character unchanged', async () => {
		const original = { expressions: [image()] };
		const deps = dependencies({ uploadImage: vi.fn(async () => { throw new Error('drive full'); }) });
		await expect(importMascotImages(original, [asset()], deps)).rejects.toMatchObject({ code: 'IMAGE_UPLOAD_FAILED', slot: 'expressions[0]' });
		expect(original.expressions[0]).toEqual(image());
	});

	test('rejects a returned file with the wrong owner or unsupported type', async () => {
		for (const patch of [{ userId: 'other' }, { type: 'image/svg+xml' }, { size: MAX_MASCOT_IMAGE_BYTES + 1 }]) {
			const deps = dependencies({ uploadImage: vi.fn(async () => file('uploaded', patch)) });
			await expect(importMascotImages({ expressions: [image()] }, [asset()], deps)).rejects.toMatchObject({ slot: 'expressions[0]' });
		}
	});
});

// 旗鯖fork(マスコットのパワーアップ): 瞳と投稿フォーム用の装飾の画像も .hmtk で運ぶ。v2 のまま。
describe('eye and post form decoration images', () => {
	test('exports and imports eye and decoration images', async () => {
		const eye = { ...image('eye'), order: 'back', rangeX: 0.05 };
		const deco = { ...image('deco'), enter: 'pop', pc: { x: -2, y: 8, size: 84, layer: 'front', flip: false } };
		const original = { expressions: [{ ...image(), eye }], postFormDeco: deco };
		const exported = await exportMascotImages(original, dependencies());
		expect(exported.assets[0].references.map(r => r.driveFileId)).toEqual(['portrait', 'eye', 'deco']);
		expect(exported.character).toEqual(original);

		const deps = dependencies();
		const restored = await importMascotImages(original, exported.assets, deps);
		expect(restored.expressions[0].eye).toMatchObject({ driveFileId: 'uploaded', url: file('uploaded').url, order: 'back', rangeX: 0.05 });
		expect(restored.postFormDeco).toMatchObject({ driveFileId: 'uploaded', enter: 'pop', pc: { size: 84 } });
		expect(original.expressions[0].eye.driveFileId).toBe('eye');
	});

	test('imports a legacy archive without eye or decoration as before', async () => {
		const legacy = { expressions: [image()], notifyExpression: image('notice') };
		const restored = await importMascotImages(legacy, [asset([image(), image('notice')])], dependencies());
		expect(restored).toEqual({ expressions: [{ ...image(), url: file('uploaded').url, driveFileId: 'uploaded' }], notifyExpression: { ...image('notice'), url: file('uploaded').url, driveFileId: 'uploaded' } });
		expect('postFormDeco' in restored).toBe(false);
	});

	test('ignores an eye or decoration without an image', async () => {
		const eyeWithoutImage = { label: '', order: 'front' };
		const original = { expressions: [{ ...image(), eye: eyeWithoutImage }], postFormDeco: null };
		const exported = await exportMascotImages(original, dependencies());
		expect(exported.assets[0].references).toEqual([{ url: image().url, driveFileId: 'portrait' }]);
		expect(exported.character.expressions![0].eye).toEqual({ label: '', order: 'front' });
	});

	test('names the eye slot when its image cannot be fetched', async () => {
		const deps = dependencies({ fetchImage: vi.fn(async (url: string) => url.includes('eye') ? Promise.reject(new Error('gone')) : png()) });
		await expect(importMascotImages({ expressions: [{ ...image(), eye: image('eye') }] }, undefined, deps)).rejects.toMatchObject({ code: 'IMAGE_FETCH_FAILED', slot: 'expressions[0].eye', label: 'eye' });
	});
});

describe('mascot transfer browser dependencies', () => {
	test('retries a CORS failure through the origin proxy without static conversion or dummy fallback', async () => {
		const source = 'https://drive.example/portrait.png';
		clientMocks.proxy.mockReturnValue(`${ORIGIN}/proxy/image.webp?url=${encodeURIComponent(source)}&origin=1`);
		const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('CORS')).mockResolvedValueOnce(new Response(png(), { headers: { 'content-type': 'image/png' } }));
		vi.stubGlobal('window', { location: new URL(ORIGIN), fetch: fetchMock });
		const deps = createMascotTransferDeps();
		const blob = await deps.fetchImage(source, new AbortController().signal);
		expect(new Uint8Array(await blob.arrayBuffer())).toEqual(pngBytes);
		expect(clientMocks.proxy).toHaveBeenCalledWith(source, undefined, true, true);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		for (const [, options] of fetchMock.mock.calls) expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', signal: expect.any(AbortSignal) });
	});

	test('does not retry HTTP errors as successful proxy placeholders', async () => {
		const fetchMock = vi.fn(async () => new Response(png(), { status: 404 }));
		vi.stubGlobal('window', { location: new URL(ORIGIN), fetch: fetchMock });
		await expect(createMascotTransferDeps().fetchImage('https://drive.example/missing.png', new AbortController().signal)).rejects.toMatchObject({ code: 'IMAGE_FETCH_FAILED' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(clientMocks.proxy).not.toHaveBeenCalled();
	});

	test('rejects declared and streamed responses above the image limit', async () => {
		const responses = [
			new Response(png(), { headers: { 'content-length': String(MAX_MASCOT_IMAGE_BYTES + 1) } }),
			new Response(new Uint8Array(MAX_MASCOT_IMAGE_BYTES + 1)),
		];
		for (const response of responses) {
			vi.stubGlobal('window', { location: new URL(ORIGIN), fetch: vi.fn(async () => response) });
			await expect(createMascotTransferDeps().fetchImage(image().url!, new AbortController().signal)).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
		}
	});

	test('passes cancellation to show and aborts the existing upload handle', async () => {
		const controller = new AbortController();
		clientMocks.show.mockResolvedValue(file());
		let rejectUpload: ((error: Error) => void) | undefined;
		const abort = vi.fn(() => rejectUpload!(new Error('upload canceled')));
		clientMocks.upload.mockReturnValue({ abort, filePromise: new Promise<MascotTransferFile>((_resolve, reject) => { rejectUpload = reject; }) });
		const deps = createMascotTransferDeps();
		await deps.showFile({ fileId: 'portrait' }, controller.signal);
		expect(clientMocks.show).toHaveBeenCalledWith('drive/files/show', { fileId: 'portrait' }, undefined, controller.signal);
		const pending = deps.uploadImage(png(), 'portrait.png', controller.signal);
		const rejection = expect(pending).rejects.toThrow('upload canceled');
		controller.abort();
		expect(abort).toHaveBeenCalledTimes(1);
		await rejection;
	});
});

// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとの画像も .hmtk で運ぶ。
describe('pupil images', () => {
	test('exports and imports every pupil image', async () => {
		const pupils = [{ ...image('left'), x: 0.4, size: 0.12 }, { ...image('right'), x: 0.6, size: 0.12, flip: true }];
		const original = { expressions: [{ ...image(), eye: { pupils } }] };
		const exported = await exportMascotImages(original, dependencies());
		expect(exported.assets[0].references.map(r => r.driveFileId)).toEqual(['portrait', 'left', 'right']);
		expect(exported.character).toEqual(original);

		const restored = await importMascotImages(original, exported.assets, dependencies());
		expect(restored.expressions[0].eye).toMatchObject({ pupils: [
			{ driveFileId: 'uploaded', url: file('uploaded').url, x: 0.4, size: 0.12 },
			{ driveFileId: 'uploaded', url: file('uploaded').url, x: 0.6, size: 0.12, flip: true },
		] });
		expect(original.expressions[0].eye.pupils[0].driveFileId).toBe('left');
	});

	test('skips a pupil without an image', async () => {
		const original = { expressions: [{ ...image(), eye: { pupils: [{ label: '', x: 0.4 }] } }] };
		const exported = await exportMascotImages(original, dependencies());
		expect(exported.assets[0].references).toEqual([{ url: image().url, driveFileId: 'portrait' }]);
	});

	test('names the pupil slot when its image cannot be fetched', async () => {
		const deps = dependencies({ fetchImage: vi.fn(async (url: string) => url.includes('right') ? Promise.reject(new Error('gone')) : png()) });
		await expect(importMascotImages({ expressions: [{ ...image(), eye: { pupils: [image('left'), image('right')] } }] }, undefined, deps)).rejects.toMatchObject({ code: 'IMAGE_FETCH_FAILED', slot: 'expressions[0].eye.pupils[1]', label: 'right' });
	});
});
