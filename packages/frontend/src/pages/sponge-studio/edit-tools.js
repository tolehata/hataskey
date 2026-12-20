// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { PhotoError } from './mold.js';
import { checkPhoto, checkSize, photoField } from './image.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';

function canvas(w, h) {
	const el = globalThis.document.createElement('canvas');
	el.width = w;
	el.height = h;
	return el.getContext('2d', { willReadFrequently: true });
}

const limit = 32 * 1024 * 1024;

function checkBytes(size) {
	if (size > limit) throw new PhotoError('photoFileLarge');
}

// 選択したファイルだけを匿名で読む。申告値や Content-Length にかかわらず上限で止める。
export async function drivePhoto(file, signal) {
	checkBytes(file.size);
	if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new PhotoError('photoFormat');
	if (typeof file.url !== 'string' || !file.url.trim()) throw new PhotoError('photoFormat');
	const url = new globalThis.URL(file.url, globalThis.location.href);
	if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new PhotoError('photoFormat');
	if (file.properties) checkSize(file.properties.width ?? 0, file.properties.height ?? 0);
	return fetchImage(url.href, signal, url.origin !== globalThis.location.origin);
}
export async function fetchImage(url, signal, allowOriginProxy = false) {
	signal.throwIfAborted();
	const options = { credentials: 'omit', referrerPolicy: 'no-referrer', signal };
	let response;
	try {
		response = await globalThis.fetch(url, options);
	} catch (error) {
		if (!allowOriginProxy || signal.aborted || !(error instanceof TypeError)) throw error;
		// CORS を許可していない別オリジンのドライブだけ、代替画像なしで自サーバーに一度問い合わせる。
		const route = new globalThis.URL(getProxiedImageUrl(url, undefined, true, true));
		const proxy = new globalThis.URL(globalThis.location.origin);
		proxy.pathname = route.pathname;
		proxy.search = route.search;
		response = await globalThis.fetch(proxy.href, { ...options, mode: 'same-origin', redirect: 'error' });
	}
	signal.throwIfAborted();
	if (!response.ok || !response.body) {
		await response.body?.cancel();
		throw new PhotoError('photoFailed');
	}
	const reader = response.body.getReader();
	const chunks = [];
	let length = 0;
	try {
		checkBytes(Number(response.headers.get('Content-Length')));
		for (;;) {
			signal.throwIfAborted();
			const { done, value } = await reader.read();
			if (done) break;
			length += value.byteLength;
			checkBytes(length);
			chunks.push(value);
		}
		return new globalThis.Blob(chunks, { type: response.headers.get('Content-Type') ?? '' });
	} catch (error) {
		await reader.cancel().catch(() => {});
		throw error;
	} finally {
		reader.releaseLock();
	}
}
export async function readPhoto(file, signal) {
	checkBytes(file.size);
	signal.throwIfAborted();
	checkPhoto(new Uint8Array(await file.arrayBuffer()));
	signal.throwIfAborted();
	const src = await globalThis.createImageBitmap(file, { imageOrientation: 'from-image' });
	try {
		signal.throwIfAborted();
		checkSize(src.width, src.height);
		const read = (x, y, w, h) => {
			const scale = Math.min(1, 960 / Math.max(w, h));
			const width = Math.max(1, Math.round(w * scale)),
				height = Math.max(1, Math.round(h * scale));
			const ctx = canvas(width, height);
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(src, x, y, w, h, 0, 0, width, height);
			return ctx.getImageData(0, 0, width, height);
		};
		let image = read(0, 0, src.width, src.height);
		// 透明な余白が特に大きい場合、元の解像度から被写体の周囲だけを読み直す。
		const { width: w, height: h, data } = image;
		let left = w,
			top = h,
			right = -1,
			bottom = -1;
		for (let i = 0; i < w * h; i++) if (data[4 * i + 3]) {
				const x = i % w,
					y = (i / w) | 0;
				left = Math.min(left, x);
				top = Math.min(top, y);
				right = Math.max(right, x);
				bottom = Math.max(bottom, y);
			}
		const span = Math.max(right - left + 1, bottom - top + 1);
		if (span > 0 && span < 0.52 * Math.max(w, h)) {
			const pad = Math.ceil(0.09 * span) + 2;
			const x = Math.max(0, Math.floor(((left - pad) * src.width) / w));
			const y = Math.max(0, Math.floor(((top - pad) * src.height) / h));
			const x1 = Math.min(src.width, Math.ceil(((right + 1 + pad) * src.width) / w));
			const y1 = Math.min(src.height, Math.ceil(((bottom + 1 + pad) * src.height) / h));
			image = read(x, y, x1 - x, y1 - y);
		}
		return photoField(image.data, image.width, image.height);
	} finally {
		src.close?.();
	}
}

// 一筆が一手。履歴は差のある範囲だけを取り出し、戻すたびに現在値と交換する。
export function editHistory(m) {
	const undo = [],
		redo = [];
	let current = null;

	function begin(key) {
		current = { key, before: m[key].slice() };
	}

	function rollback() {
		if (current) m[current.key].set(current.before);
		current = null;
	}

	function commit() {
		if (!current) return;
		const { key, before } = current,
			after = m[key];
		current = null;
		const w = m.width;
		let l = w,
			r = -1,
			top = m.height,
			end = 0;
		for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) {
				const x = i % w,
					y = (i / w) | 0;
				if (x < l) l = x;
				if (x > r) r = x;
				if (y < top) top = y;
				if (y > end) end = y;
			}
		if (r < 0) return;
		const width = r - l + 1,
			start = top * w + l;
		const saved = new before.constructor(width * (end - top + 1));
		for (let y = 0; y <= end - top; y++) {
			const offset = start + y * w;
			saved.set(before.subarray(offset, offset + width), y * width);
		}
		redo.length = 0;
		undo.push({ key, start, width, saved });
		let bytes = undo.reduce((n, entry) => n + entry.saved.byteLength, 0);
		while (undo.length > 64 || (bytes > 24 * 1024 * 1024 && undo.length > 1)) bytes -= undo.shift().saved.byteLength;
	}

	function swap(repeat) {
		const entry = (repeat ? redo : undo).pop();
		if (!entry) return;
		const { key, start, width, saved } = entry;
		for (let row = 0; row * width < saved.length; row++) {
			const a = start + row * m.width,
				b = row * width;
			for (let x = 0; x < width; x++) {
				const v = m[key][a + x];
				m[key][a + x] = saved[b + x];
				saved[b + x] = v;
			}
		}
		(repeat ? undo : redo).push(entry);
		return key;
	}

	return {
		begin,
		rollback,
		commit,
		swap,
		get canUndo() {
			return !!undo.length;
		},
		get canRedo() {
			return !!redo.length;
		},
	};
}

// 取り除いた領域を薄く表示し、残す筆で同じ場所を戻せるようにする。
export function paper(m) {
	const { width: w, height: h, pixels } = m;
	const source = canvas(w, h),
		ink = canvas(w, h);
	if (pixels) source.putImageData(new globalThis.ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
	else {
		source.fillStyle = m.color;
		source.fillRect(0, 0, w, h);
	}
	const image = source.getImageData(0, 0, w, h);
	const edge = canvas(w, h),
		stroke = edge.createImageData(w, h);

	function update() {
		const mask = m.mask;
		for (let i = 0; i < mask.length; i++) {
			const a = i * 4 + 3;
			image.data[a] = mask[i];
			const rim =
				mask[i] >= 128 &&
				(i < w ||
					i >= w * (h - 1) ||
					i % w === 0 ||
					i % w === w - 1 ||
					mask[i - 1] < 128 ||
					mask[i + 1] < 128 ||
					mask[i - w] < 128 ||
					mask[i + w] < 128);
			stroke.data[a - 3] = 219;
			stroke.data[a - 2] = 255;
			stroke.data[a - 1] = 244;
			stroke.data[a] = rim ? 237 : 0;
		}
		ink.putImageData(image, 0, 0);
		edge.putImageData(stroke, 0, 0);
	}

	function draw(ctx, { x, y, scale }) {
		ctx.save();
		ctx.translate(x, y);
		ctx.scale(scale, scale);
		ctx.imageSmoothingEnabled = scale < 3;
		ctx.fillStyle = '#f1faf9';
		ctx.fillRect(0, 0, w, h);
		const step = Math.max(4, Math.round(12 / scale));
		ctx.fillStyle = '#dfedea';
		for (let j = 0; j < h; j += step) for (let i = ((j / step) % 2) * step; i < w; i += step * 2) ctx.fillRect(i, j, Math.min(w - i, step), Math.min(h - j, step));
		ctx.globalAlpha = 0.21;
		ctx.drawImage(source.canvas, 0, 0);
		ctx.globalAlpha = 1;
		ctx.shadowColor = 'rgba(12,46,57,.31)';
		ctx.shadowBlur = 12;
		ctx.shadowOffsetY = 5;
		ctx.drawImage(ink.canvas, 0, 0);
		ctx.shadowColor = 'transparent';
		ctx.drawImage(edge.canvas, 0, 0);
		ctx.strokeStyle = '#ffffffda';
		ctx.lineWidth = 2 / scale;
		ctx.strokeRect(0, 0, w, h);
		ctx.restore();
	}

	return { draw, update };
}

// 輪郭が一定の間は物理を止め、成形と同じ面取りで描き直す。
// 消した場所の編集履歴は元の型にだけ残す。
export function sculptPreview(scene, field, frame) {
	const { surface, mesh, world } = scene,
		m = world.mold;
	world.sleeping = true;
	return () => {
		for (let j = 0; j < m.height; j++) {
			const offset = (frame.y + j) * field.width + frame.x;
			for (let x = 0, p = j * m.width; x < m.width; x++, p++) {
				if (m.mask[p] >= 128) m.relief[p] = field.relief[offset + x];
			}
		}
		surface.update({ sculpt: true });
		scene.update();
		const { rest, axis, detail } = mesh.geometry.attributes;
		rest.needsUpdate = true;
		if (axis) axis.needsUpdate = true;
		if (detail) detail.needsUpdate = true;
	};
}
