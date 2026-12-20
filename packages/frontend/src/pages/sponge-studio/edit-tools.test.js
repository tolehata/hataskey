// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import { test, expect, vi, afterEach } from 'vitest';
import { makeMold } from './mold.js';
import { brush } from './image.js';
import { drivePhoto, readPhoto, editHistory } from './edit-tools.js';
import { bindBrush } from './edit-input.js';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const limit = 32 * 1024 * 1024;
const file = {
	size: 500,
	type: 'image/png',
	url: 'https://files.example.test/photo.png',
	name: 'secret',
	id: 'id',
	isSensitive: true,
};

test('ドライブで選んだ1枚を認証情報・リファラーなしで取得する', async () => {
	const request = vi.fn(async () => new globalThis.Response(new Uint8Array([1, 2, 3])));
	vi.stubGlobal('fetch', request);
	const signal = new globalThis.AbortController().signal;
	const blob = await drivePhoto(file, signal);
	expect(request).toHaveBeenCalledTimes(1);
	expect(request).toHaveBeenCalledWith(
		file.url,
		expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer', signal }),
	);
	expect(blob.size).toBe(3);
	expect(blob.name).toBeUndefined();
});

test('ドライブの対象外の形式・サイズ・取得先は通信前に拒否する', async () => {
	const request = vi.fn();
	vi.stubGlobal('fetch', request);
	for (const override of [
		{ size: limit + 1 },
		{ type: 'image/svg+xml' },
		{ url: 'data:image/png,abc' },
		{ url: undefined },
		{ url: '' },
		{ properties: { width: 9000, height: 6000 } },
	]) {
		await expect(drivePhoto({ ...file, ...override }, new globalThis.AbortController().signal)).rejects.toBeInstanceOf(
			RangeError,
		);
	}
	expect(request).not.toHaveBeenCalled();
});

test('申告より大きいストリームは上限で打ち切り、非成功応答はデコードしない', async () => {
	const cancel = vi.fn();
	const chunk = new Uint8Array(1024 * 1024);
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => ({
			ok: true,
			headers: new globalThis.Headers(),
			body: new globalThis.ReadableStream({
				pull(c) {
					c.enqueue(chunk);
				},
				cancel,
			}),
		})),
	);
	await expect(drivePhoto(file, new globalThis.AbortController().signal)).rejects.toMatchObject({
		code: 'photoFileLarge',
	});
	expect(cancel).toHaveBeenCalled();
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new globalThis.Response(null, { status: 403 })),
	);
	await expect(drivePhoto(file, new globalThis.AbortController().signal)).rejects.toThrow();
});

function png(width, height) {
	const bytes = new Uint8Array(24);
	bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return new globalThis.Blob([bytes], { type: 'image/png' });
}

test('32MiB超過と不明な画像や巨大画像は展開せず、処理を中断したらビットマップを破棄する', async () => {
	const controller = new globalThis.AbortController();
	const close = vi.fn();
	const decode = vi.fn(async () => {
		controller.abort();
		return { width: 100, height: 100, close };
	});
	vi.stubGlobal('createImageBitmap', decode);
	for (const input of [{ size: limit + 1 }, png(16385, 10), png(9000, 6000), new globalThis.Blob(['not an image'])]) {
		await expect(readPhoto(input, controller.signal)).rejects.toBeInstanceOf(RangeError);
	}
	expect(decode).not.toHaveBeenCalled();
	await expect(readPhoto(png(100, 100), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
	expect(close).toHaveBeenCalledOnce();
});

test('写真の長辺を960以内に収めてから自動選択する', async () => {
	const close = vi.fn();
	vi.stubGlobal('createImageBitmap', async () => ({ width: 4800, height: 2400, close }));
	vi.spyOn(globalThis.HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		drawImage: vi.fn(),
		getImageData: (_x, _y, width, height) => ({
			width,
			height,
			data: new Uint8ClampedArray(width * height * 4).fill(255),
		}),
	});
	const image = await readPhoto(png(4800, 2400), new globalThis.AbortController().signal);
	expect([image.width, image.height, image.mask[1000]]).toEqual([960, 480, 255]);
	expect(close).toHaveBeenCalledOnce();
});

test('輪郭と凹凸を一筆ずつ取り消し、やり直し、描き直したら先の履歴を捨てる', () => {
	const field = makeMold({ width: 32, height: 32, radius: 0 });
	const journal = editHistory(field);

	function draw(key, tool, x) {
		journal.begin(key);
		brush(field, { x, y: 10, radius: 3, tool });
		journal.commit();
	}

	draw('mask', 'erase', 3);
	draw('relief', 'raise', 12);
	expect(field.mask[323]).toBe(0);
	expect(field.relief[332]).toBeGreaterThan(1);
	expect(journal.swap(false)).toBe('relief');
	expect(field.relief[332]).toBe(1);
	expect(journal.swap(false)).toBe('mask');
	expect(field.mask[323]).toBe(255);
	journal.swap(true);
	expect(field.mask[323]).toBe(0);
	draw('relief', 'dent', 12);
	expect(journal.canRedo).toBe(false);
	expect(field.relief[332]).toBeLessThan(1);
});

function brushSurface() {
	const canvas = globalThis.document.createElement('canvas');
	canvas.getBoundingClientRect = () => ({ left: 312, top: 99 });
	const captured = new Set();
	canvas.setPointerCapture = (id) => captured.add(id);
	canvas.hasPointerCapture = (id) => captured.has(id);
	canvas.releasePointerCapture = (id) => captured.delete(id);
	return canvas;
}

function touchBrush() {
	const canvas = brushSurface();
	const edit = {
		signal: new globalThis.AbortController().signal,
		point: (p) => p,
		tool: 'erase',
		radius: 2,
		showCursor: vi.fn(),
		begin: vi.fn(),
		mark: vi.fn(),
		end: vi.fn(),
		navigate: vi.fn(),
	};
	const input = bindBrush(canvas, edit);

	function send(type, pointerId, x = 20) {
		canvas.dispatchEvent(
			new globalThis.PointerEvent(type, { pointerId, pointerType: 'touch', button: 0, clientX: 312 + x, clientY: 109 }),
		);
	}

	return { canvas, edit, input, send };
}

test('ペイン内の筆の位置を使い、ピンチとキャンセル時は筆を取り消す', () => {
	const { edit, input, send } = touchBrush();
	send('pointerdown', 1);
	expect(edit.mark).toHaveBeenCalledWith({ x: 20, y: 10 });
	send('pointerdown', 2);
	expect(edit.end).toHaveBeenCalledWith(false);
	send('pointercancel', 1);
	expect(input.active).toBe(false);
	send('pointerdown', 3);
	send('pointercancel', 3);
	expect(edit.end.mock.calls).toEqual([[false], [false]]);
});

test.each(['pointerleave', 'pointermove', 'lostpointercapture', 'pointerup'])(
	'写真を拡大中に2本目の追跡が切れても1本目を保ち、消し筆には戻らない (%s)',
	(type) => {
		const { canvas, edit, input, send } = touchBrush();
		send('pointerdown', 1, 4);
		send('pointerdown', 2, 14);
		canvas.releasePointerCapture(2);
		send(type, 2, 14);
		expect(input.active).toBe(true);
		send('pointermove', 1, 12);
		expect(edit.mark).toHaveBeenCalledOnce();
		send('pointerdown', 3, 22);
		send('pointermove', 3, 32);
		expect(edit.navigate).toHaveBeenCalledWith({ x: 17, y: 10 }, { x: 22, y: 10 }, 2);
		send('pointerup', 3, 32);
		send('pointerup', 1, 12);
		expect(input.active).toBe(false);
		expect(edit.end.mock.calls).toEqual([[false]]);
	},
);

test.each(['移動', '追加'])('写真のピンチで2本目の解除通知が届く前に指を%sする', (action) => {
	const { canvas, edit, send } = touchBrush();
	send('pointerdown', 1, 4);
	send('pointerdown', 2, 14);
	canvas.releasePointerCapture(2);
	// 2本目からは何も届かないまま、残る指を動かすか、新しい指を置く。
	const x = action === '移動' ? 12 : 4;
	if (action === '移動') send('pointermove', 1, x);
	expect(edit.navigate).not.toHaveBeenCalled();
	send('pointerdown', 3, x + 10);
	send('pointermove', 3, x + 20);
	expect(edit.navigate).toHaveBeenCalledWith({ x: x + 5, y: 10 }, { x: x + 10, y: 10 }, 2);
	expect(edit.mark).toHaveBeenCalledOnce();
	expect(edit.end.mock.calls).toEqual([[false]]);
});

test.each(['complete', 'silent', 'pointerleave', 'pointermove', 'lostpointercapture', 'pointerup'])(
	'消し筆は正常に放した時だけ一筆として残し、戻っても描き続けない (%s)',
	(mode) => {
		const canvas = brushSurface();
		const field = makeMold({ width: 32, height: 32, radius: 0 });
		const history = editHistory(field);
		const input = bindBrush(canvas, {
			signal: new globalThis.AbortController().signal,
			tool: 'erase',
			radius: 2,
			point: (p) => p,
			showCursor: vi.fn(),
			begin: () => history.begin('mask'),
			mark: (p) => brush(field, { ...p, tool: 'erase', radius: 2 }),
			end: (keep) => keep ? history.commit() : history.rollback(),
		});
		const send = (type, x) => canvas.dispatchEvent(
			new globalThis.PointerEvent(type, { pointerId: 1, pointerType: 'pen', button: 0, clientX: 312 + x, clientY: 109 }),
		);
		const before = field.mask.slice();
		if (mode === 'silent') canvas.setPointerCapture = () => {};
		send('pointerdown', 5);
		if (mode === 'complete') {
			send('pointermove', 20);
			send('pointerup', 20);
			canvas.releasePointerCapture(1);
			send('lostpointercapture', 20);
			expect(field.mask[325]).toBe(0);
			expect(field.mask[339]).toBe(0);
			expect(history.swap(false)).toBe('mask');
		} else if (mode !== 'silent') {
			expect(field.mask[325]).toBe(0);
			canvas.releasePointerCapture(1);
			send(mode, 14);
		}
		expect(input.active).toBe(false);
		send('pointermove', 24);
		expect(field.mask).toEqual(before);
		expect(history.canUndo).toBe(false);
		if (mode === 'complete') {
			expect(history.swap(true)).toBe('mask');
			expect(field.mask[339]).toBe(0);
			expect(history.canRedo).toBe(false);
		}
	},
);

const proxy = vi.hoisted(() => vi.fn(() => 'https://remote-proxy.example.test/proxy/image.webp?origin=1&url=selected'));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: proxy }));

test('別オリジンの取得で TypeError のときだけ、元画像を自サーバーのプロキシで一度取得する', async () => {
	vi.stubGlobal('location', new globalThis.URL('http://hataskey.example.test:61812'));
	const request = vi
		.fn()
		.mockRejectedValueOnce(new TypeError())
		.mockResolvedValueOnce(new globalThis.Response(new Uint8Array([1, 2, 3])));
	vi.stubGlobal('fetch', request);
	const signal = new globalThis.AbortController().signal;
	const result = await drivePhoto(file, signal);
	expect(result.size).toBe(3);
	expect(proxy).toHaveBeenCalledWith(file.url, undefined, true, true);
	expect(request).toHaveBeenCalledTimes(2);
	expect(request).toHaveBeenNthCalledWith(
		2,
		'http://hataskey.example.test:61812/proxy/image.webp?origin=1&url=selected',
		expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer', signal }),
	);
});

test('ドライブのプロキシ経由でも画像サイズの上限を守る', async () => {
	vi.stubGlobal('location', new globalThis.URL('https://hataskey.example.test/'));
	const request = vi
		.fn()
		.mockRejectedValueOnce(new TypeError())
		.mockResolvedValueOnce(
			new globalThis.Response(new Uint8Array([1]), {
				headers: { 'content-length': String(limit + 1) },
			}),
		);
	vi.stubGlobal('fetch', request);
	await expect(drivePhoto(file, new globalThis.AbortController().signal)).rejects.toMatchObject({
		code: 'photoFileLarge',
	});
	expect(request).toHaveBeenCalledTimes(2);
});

test.each(['same', 'aborted', 'http', 'stream', 'size', 'other'])(
	'プロキシに再試行してはいけない取得失敗 (%s)',
	async (kind) => {
		vi.stubGlobal('location', new globalThis.URL('https://hataskey.example.test/'));
		const controller = new globalThis.AbortController();
		const request = vi.fn(async () => {
			if (kind === 'aborted') controller.abort();
			if (kind === 'http') return new globalThis.Response(null, { status: 403 });
			if (kind === 'stream') return {
					ok: true,
					headers: new globalThis.Headers(),
					body: new globalThis.ReadableStream({
						pull(c) {
							c.error(new TypeError());
						},
					}),
				};
			if (kind === 'size') return new globalThis.Response('x', { headers: { 'content-length': String(limit + 1) } });
			if (kind === 'other') throw new Error();
			throw new TypeError();
		});
		const input = kind === 'same' ? { ...file, url: '/files/one.png' } : file;
		vi.stubGlobal('fetch', request);
		await expect(drivePhoto(input, controller.signal)).rejects.toThrow();
		expect(request).toHaveBeenCalledOnce();
	},
);

test('取得先は元のプロキシのポートを残さず、画面のオリジンに固定する', async () => {
	vi.stubGlobal('location', new globalThis.URL('https://hataskey.example.test/'));
	proxy.mockReturnValueOnce('https://media.example.test:4443/proxy/image.webp?origin=1&url=selected');
	const request = vi.fn().mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(new globalThis.Response('ok'));
	vi.stubGlobal('fetch', request);
	await drivePhoto(file, new globalThis.AbortController().signal);
	expect(request.mock.calls[1][0]).toBe('https://hataskey.example.test/proxy/image.webp?origin=1&url=selected');
	expect(request.mock.calls[1][1]).toMatchObject({ mode: 'same-origin', redirect: 'error' });
});
