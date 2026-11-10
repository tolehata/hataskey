/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { url } from '@@/js/config.js';
import { $i } from '@/i.js';
import { uploadFile } from '@/utility/drive.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { MAX_MASCOT_IMAGE_BYTES, MascotTransferError } from '@/utility/mascot-transfer.js';
import type { MascotTransferDeps } from '@/utility/mascot-transfer.js';

async function readImage(response: Response): Promise<Blob> {
	if (!response.ok || !response.body) throw new MascotTransferError('IMAGE_FETCH_FAILED');
	const declared = Number(response.headers.get('content-length'));
	if (declared > MAX_MASCOT_IMAGE_BYTES) {
		await response.body.cancel();
		throw new MascotTransferError('IMAGE_TOO_LARGE');
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let length = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			length += value.byteLength;
			if (length > MAX_MASCOT_IMAGE_BYTES) throw new MascotTransferError('IMAGE_TOO_LARGE');
			chunks.push(new Uint8Array(value));
		}
	} catch (error) {
		await reader.cancel().catch(() => {});
		throw error;
	} finally {
		reader.releaseLock();
	}
	return new Blob(chunks, { type: response.headers.get('content-type')?.split(';')[0] ?? '' });
}

/** Network dependencies are separate so transfer validation can be tested without requests. */
export function createMascotTransferDeps(signal?: AbortSignal): MascotTransferDeps {
	if (!$i) throw new MascotTransferError('IMAGE_LOOKUP_FAILED');
	return {
		origin: url,
		currentUserId: $i.id,
		signal,
		showFile: (query, requestSignal) => misskeyApi('drive/files/show', query, undefined, requestSignal),
		fetchImage: async (imageUrl, requestSignal) => {
			const options = { credentials: 'omit', referrerPolicy: 'no-referrer', signal: requestSignal } as const;
			let response: Response;
			try {
				response = await window.fetch(imageUrl, options);
			} catch (error) {
				if (requestSignal.aborted || !(error instanceof TypeError) || new URL(imageUrl).origin === window.location.origin) throw error;
				// Cross-origin drive storage may not permit CORS. Use the existing origin proxy;
				// no thumbnail/static flags, and no dummy-image fallback, preserve the original bytes.
				const proxy = new URL(getProxiedImageUrl(imageUrl, undefined, true, true));
				proxy.protocol = window.location.protocol;
				proxy.host = window.location.host;
				response = await window.fetch(proxy.href, options);
			}
			return readImage(response);
		},
		uploadImage: async (blob, name, requestSignal) => {
			requestSignal.throwIfAborted();
			const upload = uploadFile(blob, { name });
			requestSignal.addEventListener('abort', upload.abort, { once: true });
			try {
				return await upload.filePromise;
			} finally {
				requestSignal.removeEventListener('abort', upload.abort);
			}
		},
	};
}
