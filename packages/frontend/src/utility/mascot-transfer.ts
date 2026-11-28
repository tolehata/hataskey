/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const MAX_MASCOT_IMAGE_BYTES = 500 * 1024;
export const MAX_HMTK_FILE_BYTES = 24 * 1024 * 1024;
export const MAX_MASCOT_ASSET_BYTES = 16 * 1024 * 1024;
const MAX_IMAGES = 64;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
type ImageType = typeof IMAGE_TYPES[number];

export type MascotTransferImage = { url?: string | null; driveFileId?: string | null; label?: string };
// 旗鯖fork(マスコットのパワーアップ): 表情の瞳(eye)と投稿フォーム用の装飾(postFormDeco)も画像の置き場所。
//   画像(url か driveFileId)が無いものは置き場所にしない。.hmtk は v2 のまま(古い版は使われない画像を無視する)。
export type MascotTransferCharacter = {
	// 旗鯖fork(マスコットの瞳を増やす): 瞳ごとの画像(eye.pupils[])も置き場所
	expressions?: (MascotTransferImage & { eye?: (MascotTransferImage & { pupils?: (MascotTransferImage | null)[] }) | null })[];
	notifyExpression?: MascotTransferImage | null;
	notifyExpression2?: MascotTransferImage | null;
	birthdayExpression?: MascotTransferImage | null;
	charBirthdayExpression?: MascotTransferImage | null;
	postFormDeco?: MascotTransferImage | null;
};
export type MascotTransferAsset = {
	mimeType: ImageType;
	base64: string;
	references: { url: string; driveFileId: string | null }[];
};
export type MascotTransferFile = { id: string; url: string; type: string; size: number; userId?: string | null };
export type MascotTransferDeps = {
	origin: string;
	currentUserId: string;
	showFile: (query: { fileId: string } | { url: string }, signal: AbortSignal) => Promise<MascotTransferFile>;
	fetchImage: (url: string, signal: AbortSignal) => Promise<Blob>;
	uploadImage: (blob: Blob, name: string, signal: AbortSignal) => Promise<MascotTransferFile>;
	timeoutMs?: number;
	signal?: AbortSignal;
};
export type MascotTransferErrorCode = 'INVALID_ASSETS' | 'INVALID_IMAGE_URL' | 'IMAGE_MISSING' | 'IMAGE_TYPE' | 'IMAGE_TOO_LARGE' | 'TOTAL_TOO_LARGE' | 'IMAGE_FETCH_FAILED' | 'IMAGE_UPLOAD_FAILED' | 'IMAGE_LOOKUP_FAILED' | 'IMAGE_TIMEOUT' | 'ABORTED';
export class MascotTransferError extends Error {
	constructor(public readonly code: MascotTransferErrorCode, public readonly slot = '', public readonly label = '') {
		super(code);
		this.name = 'MascotTransferError';
	}
}
type ImageSlot = { image: MascotTransferImage; slot: string; label: string };

function fail(code: MascotTransferErrorCode, slot?: ImageSlot): never {
	throw new MascotTransferError(code, slot?.slot, slot?.label);
}

/** Persisted display URLs remain HTTP(S) or root-relative; embedded data URLs are not accepted. */
export function resolveMascotImageUrl(value: unknown, origin: string): string {
	if (typeof value !== 'string') throw new MascotTransferError('INVALID_IMAGE_URL');
	const source = value.trim();
	if (!source || source.length > 2048 || /[\u0000-\u0020\u007f\\]/u.test(source) || source.startsWith('//')) throw new MascotTransferError('INVALID_IMAGE_URL'); // eslint-disable-line no-control-regex
	let parsed: URL;
	try {
		parsed = source.startsWith('/') ? new URL(source, origin) : new URL(source);
	} catch {
		throw new MascotTransferError('INVALID_IMAGE_URL');
	}
	if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new MascotTransferError('INVALID_IMAGE_URL');
	return parsed.href;
}

function reference(image: MascotTransferImage): { url: string; driveFileId: string | null } {
	if (image.url != null && typeof image.url !== 'string') throw new MascotTransferError('INVALID_ASSETS');
	if (image.driveFileId != null && typeof image.driveFileId !== 'string') throw new MascotTransferError('INVALID_ASSETS');
	const url = image.url?.trim() ?? '';
	const driveFileId = image.driveFileId?.trim() || null;
	if (url.length > 2048 || (driveFileId?.length ?? 0) > 256) throw new MascotTransferError('INVALID_ASSETS');
	return { url, driveFileId };
}

const referenceKey = (image: MascotTransferImage): string => JSON.stringify(reference(image));

function slots<T extends MascotTransferCharacter>(character: T): { character: T; slots: ImageSlot[] } {
	if (!character || typeof character !== 'object' || Array.isArray(character)) fail('INVALID_ASSETS');
	const clone = JSON.parse(JSON.stringify(character)) as T;
	if (clone.expressions != null && !Array.isArray(clone.expressions)) fail('INVALID_ASSETS');
	const images: ImageSlot[] = [];

	function add(image: MascotTransferImage, slot: string) {
		if (!image || typeof image !== 'object' || Array.isArray(image)) fail('INVALID_ASSETS');
		images.push({ image, slot, label: typeof image.label === 'string' ? image.label.slice(0, 100) : '' });
	}

	// 画像の参照を持つものだけ(瞳・装飾は「画像なし＝使わない」があり得る)
	const hasImage = (image: MascotTransferImage | null | undefined): image is MascotTransferImage =>
		!!image && typeof image === 'object' && !Array.isArray(image) && (!!image.url || !!image.driveFileId);

	for (const [index, image] of (clone.expressions ?? []).entries()) add(image, `expressions[${index}]`);
	for (const name of ['notifyExpression', 'notifyExpression2', 'birthdayExpression', 'charBirthdayExpression'] as const) {
		if (clone[name] != null) add(clone[name], name);
	}
	for (const [index, image] of (clone.expressions ?? []).entries()) {
		if (image && typeof image === 'object' && hasImage(image.eye)) add(image.eye, `expressions[${index}].eye`);
		const pupils = image && typeof image === 'object' && image.eye && typeof image.eye === 'object' ? image.eye.pupils : null;
		if (Array.isArray(pupils)) {
			for (const [pupilIndex, pupil] of pupils.entries()) {
				if (hasImage(pupil)) add(pupil, `expressions[${index}].eye.pupils[${pupilIndex}]`);
			}
		}
	}
	if (hasImage(clone.postFormDeco)) add(clone.postFormDeco, 'postFormDeco');
	if (images.length > MAX_IMAGES) fail('TOTAL_TOO_LARGE');
	return { character: clone, slots: images };
}

async function operation<T>(deps: MascotTransferDeps, slot: ImageSlot, code: MascotTransferErrorCode, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const controller = new AbortController();
	let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
	let onAbort: (() => void) | undefined;
	try {
		return await Promise.race([
			new Promise<T>((_resolve, reject) => {
				onAbort = () => { controller.abort(); reject(new MascotTransferError('ABORTED', slot.slot, slot.label)); };
				if (deps.signal?.aborted) { onAbort(); return; }
				deps.signal?.addEventListener('abort', onAbort, { once: true });
				timer = globalThis.setTimeout(() => { controller.abort(); reject(new MascotTransferError('IMAGE_TIMEOUT', slot.slot, slot.label)); }, deps.timeoutMs ?? 30_000);
			}),
			Promise.resolve().then(() => {
				if (controller.signal.aborted) fail('ABORTED', slot);
				return run(controller.signal);
			}),
		]);
	} catch (error) {
		if (error instanceof MascotTransferError) throw new MascotTransferError(error.code, slot.slot, slot.label);
		throw new MascotTransferError(code, slot.slot, slot.label);
	} finally {
		globalThis.clearTimeout(timer);
		if (onAbort) deps.signal?.removeEventListener('abort', onAbort);
	}
}

function validateFile(file: MascotTransferFile, deps: MascotTransferDeps, slot: ImageSlot) {
	if (!file || !file.id || file.id.length > 256 || file.userId !== deps.currentUserId) fail('IMAGE_UPLOAD_FAILED', slot);
	if (!IMAGE_TYPES.includes(file.type as ImageType)) fail('IMAGE_TYPE', slot);
	if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_MASCOT_IMAGE_BYTES) fail('IMAGE_TOO_LARGE', slot);
	return { url: resolveMascotImageUrl(file.url, deps.origin), driveFileId: file.id };
}

async function ownFile(image: MascotTransferImage, deps: MascotTransferDeps, slot: ImageSlot): Promise<MascotTransferFile | null> {
	const ref = reference(image);
	if (!ref.driveFileId && !ref.url) return null;
	const query = ref.driveFileId ? { fileId: ref.driveFileId } : { url: resolveMascotImageUrl(ref.url, deps.origin) };
	return operation(deps, slot, 'IMAGE_LOOKUP_FAILED', async signal => {
		try {
			const file = await deps.showFile(query, signal);
			if (file.userId !== deps.currentUserId) return null;
			validateFile(file, deps, slot);
			return file;
		} catch (error) {
			const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
			if (code === 'NO_SUCH_FILE' || code === 'ACCESS_DENIED') return null;
			throw error;
		}
	});
}

function bytesType(bytes: Uint8Array): ImageType | null {
	if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return 'image/png';
	if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
	const prefix = String.fromCharCode(...bytes.subarray(0, 12));
	if (prefix.startsWith('GIF87a') || prefix.startsWith('GIF89a')) return 'image/gif';
	if (prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP') return 'image/webp';
	return null;
}

function encode(bytes: Uint8Array): string {
	let text = '';
	for (let offset = 0; offset < bytes.length; offset += 0x8000) text += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
	return btoa(text);
}

async function imageBytes(blob: Blob, slot: ImageSlot): Promise<{ mimeType: ImageType; base64: string; blob: Blob }> {
	if (!(blob instanceof Blob) || blob.size <= 0 || blob.size > MAX_MASCOT_IMAGE_BYTES) fail('IMAGE_TOO_LARGE', slot);
	const bytes = new Uint8Array(await blob.arrayBuffer());
	const mimeType = bytesType(bytes);
	const declaredType = blob.type.split(';')[0].toLowerCase();
	if (!mimeType || (declaredType && declaredType !== 'application/octet-stream' && declaredType !== mimeType)) fail('IMAGE_TYPE', slot);
	return { mimeType, base64: encode(bytes), blob: new Blob([bytes], { type: mimeType }) };
}

function parseAssets(raw: unknown, origin: string): Map<string, { blob: Blob; key: string }> {
	const result = new Map<string, { blob: Blob; key: string }>();
	if (raw === undefined) return result;
	if (!Array.isArray(raw) || raw.length > MAX_IMAGES) fail('INVALID_ASSETS');
	let total = 0;
	let references = 0;
	for (const asset of raw) {
		if (!asset || typeof asset !== 'object' || !IMAGE_TYPES.includes(asset.mimeType) || typeof asset.base64 !== 'string' || !Array.isArray(asset.references) || !asset.references.length) fail('INVALID_ASSETS');
		const encoded: string = asset.base64;
		if (encoded.length > Math.ceil(MAX_MASCOT_IMAGE_BYTES / 3) * 4) fail('IMAGE_TOO_LARGE');
		if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded)) fail('INVALID_ASSETS');
		let decoded: string;
		try { decoded = atob(encoded); } catch { fail('INVALID_ASSETS'); }
		if (btoa(decoded) !== encoded) fail('INVALID_ASSETS');
		const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
		if (bytes.length > MAX_MASCOT_IMAGE_BYTES) fail('IMAGE_TOO_LARGE');
		if (bytesType(bytes) !== asset.mimeType) fail('IMAGE_TYPE');
		total += bytes.length;
		if (total > MAX_MASCOT_ASSET_BYTES) fail('TOTAL_TOO_LARGE');
		const value = { blob: new Blob([bytes], { type: asset.mimeType }), key: `${asset.mimeType}:${encoded}` };
		for (const ref of asset.references) {
			if (++references > MAX_IMAGES || !ref || typeof ref !== 'object') fail('INVALID_ASSETS');
			const clean = reference(ref);
			if (clean.url) resolveMascotImageUrl(clean.url, origin);
			if (!clean.url && !clean.driveFileId) fail('INVALID_ASSETS');
			const key = referenceKey(clean);
			if (result.has(key)) fail('INVALID_ASSETS');
			result.set(key, value);
		}
	}
	return result;
}

/** Validate the archive before exposing embedded images to the import selection dialog. */
export function resolveMascotPreviewImages(images: readonly MascotTransferImage[], assets: unknown, origin: string): (Blob | null)[] {
	if (images.length > MAX_IMAGES) fail('TOTAL_TOO_LARGE');
	const available = parseAssets(assets, origin);
	return images.map(image => available.get(referenceKey(image))?.blob ?? null);
}

async function fetchBytes(image: MascotTransferImage, deps: MascotTransferDeps, slot: ImageSlot) {
	if (!image.url) fail('IMAGE_MISSING', slot);
	return operation(deps, slot, 'IMAGE_FETCH_FAILED', async signal => imageBytes(await deps.fetchImage(resolveMascotImageUrl(image.url, deps.origin), signal), slot));
}

/** v2: freeze one character and include deduplicated image bytes in a separate assets field. */
export async function exportMascotImages<T extends MascotTransferCharacter>(character: T, deps: MascotTransferDeps): Promise<{ character: T; assets: MascotTransferAsset[] }> {
	const working = slots(character);
	const assets: MascotTransferAsset[] = [];
	const byBytes = new Map<string, MascotTransferAsset>();
	const resolved = new Map<string, { url: string; driveFileId: string | null }>();
	let total = 0;
	for (const slot of working.slots) {
		if (slot.image.url) {
			try { resolveMascotImageUrl(slot.image.url, deps.origin); } catch { fail('INVALID_IMAGE_URL', slot); }
		}
		const key = referenceKey(slot.image);
		const previous = resolved.get(key);
		if (previous) { Object.assign(slot.image, previous); continue; }
		const file = await ownFile(slot.image, deps, slot);
		if (file) Object.assign(slot.image, validateFile(file, deps, slot));
		const image = await fetchBytes(slot.image, deps, slot);
		const bytesKey = `${image.mimeType}:${image.base64}`;
		let asset = byBytes.get(bytesKey);
		if (!asset) {
			total += image.blob.size;
			if (total > MAX_MASCOT_ASSET_BYTES) fail('TOTAL_TOO_LARGE', slot);
			asset = { mimeType: image.mimeType, base64: image.base64, references: [] };
			assets.push(asset);
			byBytes.set(bytesKey, asset);
		}
		const ref = reference(slot.image);
		if (!asset.references.some(item => referenceKey(item) === referenceKey(ref))) asset.references.push(ref);
		resolved.set(key, ref);
	}
	return { character: working.character, assets };
}

/** Restore selected, normalized slots on a clone; callers publish the character only after this resolves. */
export async function importMascotImages<T extends MascotTransferCharacter>(character: T, assets: unknown, deps: MascotTransferDeps): Promise<T> {
	const available = parseAssets(assets, deps.origin);
	const working = slots(character);
	const resolved = new Map<string, { url: string; driveFileId: string | null }>();
	const prepared: Array<{ slot: ImageSlot; key: string; ref?: { url: string; driveFileId: string | null }; blob?: Blob }> = [];
	const checked = new Map<string, typeof prepared[number]>();
	const counted = new Set<string>();
	let total = 0;
	// Validate and obtain every selected image before the first upload. A later broken
	// source must not leave earlier images in Drive merely because it came second.
	for (const slot of working.slots) {
		const sourceKey = referenceKey(slot.image);
		const asset = available.get(sourceKey);
		const previous = checked.get(sourceKey);
		if (previous) { prepared.push({ ...previous, slot }); continue; }
		if (slot.image.url) {
			try { resolveMascotImageUrl(slot.image.url, deps.origin); } catch { fail('INVALID_IMAGE_URL', slot); }
		}
		let file: MascotTransferFile | null = null;
		try { file = await ownFile(slot.image, deps, slot); } catch (error) {
			// A v2 archive is self-contained, including when its source server is gone.
			if (!asset || !(error instanceof MascotTransferError) || error.code === 'ABORTED') throw error;
		}
		let ref: { url: string; driveFileId: string | null } | undefined;
		let bytes: Awaited<ReturnType<typeof imageBytes>> | undefined;
		if (file) {
			const own = validateFile(file, deps, slot);
			if (asset) {
				try {
					bytes = await fetchBytes(own, deps, slot);
					if (`${bytes.mimeType}:${bytes.base64}` === asset.key) ref = own;
				} catch (error) {
					if (error instanceof MascotTransferError && error.code === 'ABORTED') throw error;
				}
			} else if (slot.image.url && resolveMascotImageUrl(slot.image.url, deps.origin) === own.url) {
				// A foreign archive can have a colliding Drive ID. v1 has no bytes with
				// which to verify identity, so require the source URL to agree as well.
				ref = own;
			}
		}
		const blob = ref ? undefined : asset?.blob ?? (await fetchBytes(slot.image, deps, slot)).blob;
		if (blob && !asset) bytes = await imageBytes(blob, slot);
		const key = asset?.key ?? (bytes ? `${bytes.mimeType}:${bytes.base64}` : sourceKey);
		if (blob && !counted.has(key)) {
			total += blob.size;
			if (total > MAX_MASCOT_ASSET_BYTES) fail('TOTAL_TOO_LARGE', slot);
			counted.add(key);
		}
		const entry = { slot, key, ref, blob };
		prepared.push(entry);
		checked.set(sourceKey, entry);
		if (ref) resolved.set(key, ref);
	}
	for (const { slot, key, blob } of prepared) {
		let ref = resolved.get(key);
		if (!ref) {
			if (!blob) fail('IMAGE_MISSING', slot);
			const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.slice(6);
			ref = await operation(deps, slot, 'IMAGE_UPLOAD_FAILED', async signal => {
				let uploaded = await deps.uploadImage(blob, `mascot-${resolved.size + 1}.${extension}`, signal);
				// The create endpoint omits userId; show returns the actual owner, including for moderators.
				if (uploaded.userId == null && uploaded.id) uploaded = await deps.showFile({ fileId: uploaded.id }, signal);
				return validateFile(uploaded, deps, slot);
			});
		}
		Object.assign(slot.image, ref);
		resolved.set(key, ref);
	}
	return working.character;
}
