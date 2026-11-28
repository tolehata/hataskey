/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import * as fsp from 'node:fs/promises';
import { posix } from 'node:path';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import sharp from 'sharp';
import type { DriveFilesRepository, EmojisRepository, MiDriveFile, MiUser } from '@/models/_.js';
import type { MiEmoji } from '@/models/Emoji.js';
import type { MiRole } from '@/models/Role.js';
import type Logger from '@/logger.js';
import { FILE_TYPE_IMAGE } from '@/const.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { CustomEmojiService } from '@/core/CustomEmojiService.js';
import { DriveService } from '@/core/DriveService.js';
import { FileInfoService } from '@/core/FileInfoService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { createTempDir } from '@/misc/create-temp.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';
import { ZipFile } from '@/misc/zip.js';
import type * as Redis from 'ioredis';

// 旗鯖fork(2026-11-25): カスタム絵文字ポータルの、ZIP の一括インポートとまとめて追加。
// ZIP はいったんサーバーに預かり、中身を返してから、選ばれたものだけを取り込む（取り込むまで何も変えない）。
// 権限（canManageCustomEmojis）は API の側で確かめる。

/** 1つの ZIP で扱う絵文字の数 */
const MAX_ENTRIES = 500;
/** 1枚の大きさ（今までの ZIP の取り込みと同じ） */
const MAX_EMOJI_FILE_SIZE = 32 * 1024 * 1024;
const MAX_META_JSON_SIZE = 16 * 1024 * 1024;
/** 展開した合計 */
const MAX_TOTAL_SIZE = 1024 * 1024 * 1024;
/** 見本の絵を作る大きさの上限。これより大きい画像は見本なし（取り込みはできる） */
const MAX_PREVIEW_SIZE = 8 * 1024 * 1024;
const PREVIEW_SIZE = 96;
/** 預かる時間 */
const TTL_SECONDS = 60 * 60;

const NAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export type EmojiZipErrorCode = 'INVALID_ZIP' | 'TOO_MANY_ENTRIES' | 'TOO_LARGE' | 'NO_IMAGE' | 'ZIP_EXPIRED';

export class EmojiZipError extends Error {
	constructor(public readonly code: EmojiZipErrorCode, message: string = code) {
		super(message);
		this.name = 'EmojiZipError';
	}
}

export type EmojiZipEntry = {
	path: string;
	fileName: string;
	/** ZIP の中のフォルダの名前（いちばん内側）。無ければ null */
	folder: string | null;
	image: boolean;
	tooLarge: boolean;
	type: string | null;
	size: number;
	width: number | null;
	height: number | null;
	animated: boolean;
	/** 見本（data URL） */
	preview: string | null;
	/** meta.json に書かれていたか */
	hasMeta: boolean;
	name: string;
	category: string | null;
	aliases: string[];
	license: string | null;
	isSensitive: boolean;
	localOnly: boolean;
};

export type EmojiZipPreview = { token: string; hasMeta: boolean; entries: EmojiZipEntry[] };

export type EmojiPortalItem = {
	key: string;
	zipPath?: string | null;
	remoteEmojiId?: MiEmoji['id'] | null;
	fileId?: MiDriveFile['id'] | null;
	name: string;
	category: string | null;
	aliases: string[];
	license: string | null;
	isSensitive: boolean;
	localOnly: boolean;
	roleIdsThatCanBeUsedThisEmojiAsReaction: MiRole['id'][];
	overwrite: boolean;
};

export type EmojiPortalItemError = 'DUPLICATE_NAME' | 'UNSUPPORTED_FILE_TYPE' | 'TOO_LARGE' | 'NOT_FOUND' | 'DOWNLOAD_FAILED' | 'FAILED';
export type EmojiPortalItemResult = { key: string; ok: boolean; emojiId: string | null; error: EmojiPortalItemError | null };

type MetaEmoji = { name: string | null; category: string | null; aliases: string[]; license: string | null; isSensitive: boolean; localOnly: boolean };

class ItemError extends Error {
	constructor(public readonly code: EmojiPortalItemError) {
		super(code);
	}
}

function text(value: unknown, max: number): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim().slice(0, max);
	return trimmed === '' ? null : trimmed;
}

/** OS が勝手に入れるファイル */
function isJunk(path: string): boolean {
	return path.split('/').some(part => part === '__MACOSX' || part.startsWith('.') || part === 'Thumbs.db' || part === 'desktop.ini');
}

/** meta.json の中身を読む。形が違うものは捨てる（ExportCustomEmojisProcessorService が書く形） */
export function parseEmojiZipMeta(raw: string): Map<string, MetaEmoji[]> {
	const result = new Map<string, MetaEmoji[]>();
	const meta = JSON.parse(raw) as { emojis?: unknown } | null;
	if (meta == null || !Array.isArray(meta.emojis)) return result;
	for (const record of meta.emojis as { fileName?: unknown; downloaded?: unknown; emoji?: Record<string, unknown> | null }[]) {
		if (record == null || typeof record !== 'object' || typeof record.fileName !== 'string' || record.downloaded === false) continue;
		const emoji = record.emoji;
		if (emoji == null || typeof emoji !== 'object') continue;
		const aliases = Array.isArray(emoji.aliases) ? emoji.aliases.map(item => text(item, 128)).filter(item => item != null) : [];
		const value: MetaEmoji = {
			name: text(emoji.name, 128),
			category: text(emoji.category, 128),
			aliases: [...new Set(aliases)].slice(0, 100),
			license: text(emoji.license, 1024),
			isSensitive: emoji.isSensitive === true,
			localOnly: emoji.localOnly === true,
		};
		const list = result.get(record.fileName);
		if (list == null) result.set(record.fileName, [value]);
		else list.push(value);
	}
	return result;
}

@Injectable()
export class HataEmojiPortalService implements OnApplicationShutdown {
	private readonly logger: Logger;
	private readonly kept = new Map<string, { dir: string; timer: NodeJS.Timeout }>();

	constructor(
		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.emojisRepository)
		private emojisRepository: EmojisRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private customEmojiService: CustomEmojiService,
		private driveService: DriveService,
		private fileInfoService: FileInfoService,
		loggerService: LoggerService,
	) {
		this.logger = loggerService.getLogger('hata-emoji-portal');
	}

	// ---- ZIP を預かる

	/** ZIP を預かって中身を返す。前に預かった ZIP は捨てる */
	@bindThis
	public async openZip(userId: MiUser['id'], source: string): Promise<EmojiZipPreview> {
		const [dir] = await createTempDir();
		try {
			const path = `${dir}/source.zip`;
			await fsp.copyFile(source, path);
			const preview = await this.readZip(path, dir);
			const previous = await this.redisClient.get(`hataEmojiZip:user:${userId}`);
			if (previous != null) await this.discard(previous);
			const token = randomUUID();
			await this.redisClient.set(`hataEmojiZip:${token}`, JSON.stringify({ userId, dir }), 'EX', TTL_SECONDS);
			await this.redisClient.set(`hataEmojiZip:user:${userId}`, token, 'EX', TTL_SECONDS);
			const timer = setTimeout(() => void this.discard(token), TTL_SECONDS * 1000);
			timer.unref();
			this.kept.set(token, { dir, timer });
			return { token, ...preview };
		} catch (error) {
			await fsp.rm(dir, { recursive: true, force: true });
			throw error;
		}
	}

	@bindThis
	private async discard(token: string): Promise<void> {
		const stored = await this.redisClient.get(`hataEmojiZip:${token}`);
		await this.redisClient.del(`hataEmojiZip:${token}`);
		const mine = this.kept.get(token);
		if (mine != null) clearTimeout(mine.timer);
		this.kept.delete(token);
		const dir = mine?.dir ?? (stored == null ? null : (JSON.parse(stored) as { dir: string }).dir);
		if (dir != null) await fsp.rm(dir, { recursive: true, force: true });
	}

	/** 預かっている ZIP の置き場所。本人のものでなければ無いものとして扱う */
	private async keptDir(userId: MiUser['id'], token: string): Promise<string> {
		const stored = await this.redisClient.get(`hataEmojiZip:${token}`);
		if (stored == null) throw new EmojiZipError('ZIP_EXPIRED');
		const value = JSON.parse(stored) as { userId: string; dir: string };
		if (value.userId !== userId) throw new EmojiZipError('ZIP_EXPIRED');
		const exists = await fsp.access(`${value.dir}/source.zip`).then(() => true, () => false);
		if (!exists) throw new EmojiZipError('ZIP_EXPIRED');
		return value.dir;
	}

	private async open(path: string): Promise<ZipFile> {
		try {
			return await ZipFile.open(path);
		} catch (error) {
			throw new EmojiZipError('INVALID_ZIP', String(error));
		}
	}

	private async readZip(path: string, dir: string): Promise<{ hasMeta: boolean; entries: EmojiZipEntry[] }> {
		const zip = await this.open(path);
		const files: Omit<EmojiZipEntry, 'hasMeta' | 'name' | 'category' | 'aliases' | 'license' | 'isSensitive' | 'localOnly'>[] = [];
		let meta: Map<string, MetaEmoji[]> | null = null;
		let metaDir = '';
		let total = 0;
		try {
			for await (const entry of zip.entries()) {
				const name = entry.filename;
				if (isJunk(name)) continue;
				const base = posix.basename(name);
				if (base === 'meta.json' && meta == null) {
					const target = `${dir}/meta.json`;
					await zip.extractToFile(entry, target, { maxBytes: MAX_META_JSON_SIZE });
					try {
						meta = parseEmojiZipMeta(await fsp.readFile(target, 'utf-8'));
						metaDir = posix.dirname(name) === '.' ? '' : `${posix.dirname(name)}/`;
					} catch {
						// 読めない meta.json は無いものとして、ファイルの名前から作る
						this.logger.warn('meta.json could not be read');
					} finally {
						await fsp.rm(target, { force: true });
					}
					continue;
				}
				if (files.length >= MAX_ENTRIES) throw new EmojiZipError('TOO_MANY_ENTRIES');
				total += entry.uncompressedSize;
				if (total > MAX_TOTAL_SIZE) throw new EmojiZipError('TOO_LARGE');
				const folder = posix.basename(posix.dirname(name));
				const file = { path: name, fileName: base, folder: folder === '.' || folder === '' ? null : folder, image: false, tooLarge: entry.uncompressedSize > MAX_EMOJI_FILE_SIZE, type: null, size: entry.uncompressedSize, width: null, height: null, animated: false, preview: null };
				files.push(file.tooLarge ? file : { ...file, ...await this.inspect(zip, entry, `${dir}/entry`) });
			}
		} catch (error) {
			if (error instanceof EmojiZipError) throw error;
			throw new EmojiZipError('INVALID_ZIP', String(error));
		} finally {
			await zip.close();
		}
		if (!files.some(file => file.image)) throw new EmojiZipError('NO_IMAGE');
		const entries = files.flatMap(file => {
			const base = { name: file.fileName.replace(/\.[^.]+$/u, ''), category: null, aliases: [], license: null, isSensitive: false, localOnly: false };
			const records = meta != null && file.path.startsWith(metaDir) ? meta.get(file.path.slice(metaDir.length)) : undefined;
			if (records == null) return [{ ...file, ...base, hasMeta: false }];
			return records.map(record => ({ ...file, ...base, ...record, name: record.name ?? base.name, hasMeta: true }));
		});
		return { hasMeta: meta != null, entries };
	}

	/** 1つ取り出して、画像かどうか・大きさ・見本を調べる */
	private async inspect(zip: ZipFile, entry: Parameters<ZipFile['extractToFile']>[0], target: string): Promise<Pick<EmojiZipEntry, 'image' | 'type' | 'width' | 'height' | 'animated' | 'preview'>> {
		await zip.extractToFile(entry, target, { maxBytes: MAX_EMOJI_FILE_SIZE });
		try {
			const { mime } = await this.fileInfoService.detectType(target);
			if (!FILE_TYPE_IMAGE.includes(mime)) return { image: false, type: mime, width: null, height: null, animated: false, preview: null };
			const plain = { image: true, type: mime, width: null, height: null, animated: false, preview: null };
			if (entry.uncompressedSize > MAX_PREVIEW_SIZE) return plain;
			try {
				const info = await sharp(target, { animated: true }).metadata();
				const buffer = await sharp(target).resize(PREVIEW_SIZE, PREVIEW_SIZE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
				return { ...plain, width: info.width, height: info.pageHeight ?? info.height, animated: (info.pages ?? 1) > 1, preview: `data:image/webp;base64,${buffer.toString('base64')}` };
			} catch {
				// 見本を作れない形式（アイコンなど）でも、取り込みはできる
				return plain;
			}
		} finally {
			await fsp.rm(target, { force: true });
		}
	}

	// ---- 取り込む

	/** 選ばれたものを1つずつ取り込む。1つの失敗は、ほかに影響しない */
	@bindThis
	public async importItems(me: MiUser, token: string | null, items: EmojiPortalItem[]): Promise<EmojiPortalItemResult[]> {
		const results = new Map<string, EmojiPortalItemResult>();
		const run = async (item: EmojiPortalItem, upload: () => Promise<{ file: MiDriveFile; own: boolean }>): Promise<void> => {
			try {
				results.set(item.key, { key: item.key, ok: true, emojiId: await this.importOne(me, item, upload), error: null });
			} catch (error) {
				if (!(error instanceof ItemError)) this.logger.error(`could not import :${item.name}:`, { error });
				results.set(item.key, { key: item.key, ok: false, emojiId: null, error: error instanceof ItemError ? error.code : 'FAILED' });
			}
		};

		const zipItems = items.filter(item => item.zipPath != null);
		if (zipItems.length > 0) await this.importFromZip(me, token, zipItems, run);
		for (const item of items) {
			if (item.zipPath != null) continue;
			if (item.remoteEmojiId != null) await run(item, () => this.uploadRemote(item.remoteEmojiId!));
			else if (item.fileId != null) await run(item, () => this.ownFile(me, item.fileId!));
			else await run(item, () => Promise.reject(new ItemError('NOT_FOUND')));
		}
		return items.map(item => results.get(item.key) ?? { key: item.key, ok: false, emojiId: null, error: 'FAILED' });
	}

	private async importFromZip(me: MiUser, token: string | null, items: EmojiPortalItem[], run: (item: EmojiPortalItem, upload: () => Promise<{ file: MiDriveFile; own: boolean }>) => Promise<void>): Promise<void> {
		if (token == null) throw new EmojiZipError('ZIP_EXPIRED');
		const dir = await this.keptDir(me.id, token);
		const wanted = new Map<string, EmojiPortalItem[]>();
		for (const item of items) wanted.set(item.zipPath!, [...wanted.get(item.zipPath!) ?? [], item]);
		const zip = await this.open(`${dir}/source.zip`);
		const target = `${dir}/import-${randomUUID()}`;
		try {
			for await (const entry of zip.entries()) {
				const group = wanted.get(entry.filename);
				if (group == null) continue;
				wanted.delete(entry.filename);
				let extracted = false;
				try {
					if (entry.uncompressedSize <= MAX_EMOJI_FILE_SIZE) {
						await zip.extractToFile(entry, target, { maxBytes: MAX_EMOJI_FILE_SIZE });
						extracted = true;
					}
					for (const item of group) {
						await run(item, async () => {
							if (!extracted) throw new ItemError('TOO_LARGE');
							const { mime } = await this.fileInfoService.detectType(target);
							if (!FILE_TYPE_IMAGE.includes(mime)) throw new ItemError('UNSUPPORTED_FILE_TYPE');
							return { file: await this.driveService.addFile({ user: null, path: target, name: posix.basename(entry.filename), force: true }), own: true };
						});
					}
				} finally {
					await fsp.rm(target, { force: true });
				}
				if (wanted.size === 0) break;
			}
		} catch (error) {
			if (error instanceof EmojiZipError) throw error;
			throw new EmojiZipError('INVALID_ZIP', String(error));
		} finally {
			await zip.close();
		}
		for (const group of wanted.values()) for (const item of group) await run(item, () => Promise.reject(new ItemError('NOT_FOUND')));
	}

	private async uploadRemote(id: MiEmoji['id']): Promise<{ file: MiDriveFile; own: boolean }> {
		const emoji = await this.emojisRepository.findOneBy({ id });
		if (emoji?.host == null) throw new ItemError('NOT_FOUND');
		try {
			return { file: await this.driveService.uploadFromUrl({ url: emoji.originalUrl, user: null, force: true }), own: true };
		} catch {
			throw new ItemError('DOWNLOAD_FAILED');
		}
	}

	private async ownFile(me: MiUser, id: MiDriveFile['id']): Promise<{ file: MiDriveFile; own: boolean }> {
		const file = await this.driveFilesRepository.findOneBy({ id, userId: me.id });
		if (file == null) throw new ItemError('NOT_FOUND');
		return { file, own: false };
	}

	private async importOne(me: MiUser, item: EmojiPortalItem, upload: () => Promise<{ file: MiDriveFile; own: boolean }>): Promise<string> {
		if (!NAME_PATTERN.test(item.name)) throw new ItemError('FAILED');
		// 名前は、画像を取り込む前に確かめる
		const existing = await this.customEmojiService.getEmojiByName(item.name);
		if (existing != null && !item.overwrite) throw new ItemError('DUPLICATE_NAME');
		const { file, own } = await upload();
		let used = false;
		try {
			if (!FILE_TYPE_IMAGE.includes(file.type)) throw new ItemError('UNSUPPORTED_FILE_TYPE');
			const values = {
				originalUrl: file.url,
				publicUrl: file.webpublicUrl ?? file.url,
				fileType: file.webpublicType ?? file.type,
				category: item.category,
				aliases: item.aliases,
				license: item.license,
				isSensitive: item.isSensitive,
				localOnly: item.localOnly,
				roleIdsThatCanBeUsedThisEmojiAsReaction: item.roleIdsThatCanBeUsedThisEmojiAsReaction,
			};
			if (existing != null) {
				const error = await this.customEmojiService.update({ id: existing.id, ...values }, me);
				if (error != null) throw new ItemError(error === 'SAME_NAME_EMOJI_EXISTS' ? 'DUPLICATE_NAME' : 'NOT_FOUND');
				used = true;
				return existing.id;
			}
			// 自分のドライブの画像は、add がサーバーの持ち物に写す。ほかは、もうサーバーの持ち物
			const add = own ? this.customEmojiService.addDirect : this.customEmojiService.add;
			const emoji = await add.call(this.customEmojiService, { ...values, name: item.name, host: null }, me);
			used = true;
			return emoji.id;
		} finally {
			if (own && !used) await this.driveService.deleteFile(file).catch((error: unknown) => this.logger.warn(`could not delete an unused file ${file.id}: ${error}`));
		}
	}

	// ---- リモートのサーバーの一覧

	/** 絵文字の多い順のサーバー */
	@bindThis
	public async remoteHosts(query: string | null, limit: number): Promise<{ host: string; count: number }[]> {
		const key = `hataEmojiPortal:hosts:${limit}`;
		const word = query?.trim().toLowerCase() ?? '';
		if (word === '') {
			const cached = await this.redisClient.get(key);
			if (cached != null) return JSON.parse(cached) as { host: string; count: number }[];
		}
		const builder = this.emojisRepository.createQueryBuilder('emoji').select('emoji.host', 'host').addSelect('COUNT(*)', 'count').where('emoji.host IS NOT NULL');
		if (word !== '') builder.andWhere('emoji.host LIKE :host', { host: `%${sqlLikeEscape(word)}%` });
		const rows = await builder.groupBy('emoji.host').orderBy('count', 'DESC').addOrderBy('emoji.host', 'ASC').limit(limit).getRawMany<{ host: string; count: string }>();
		const result = rows.map(row => ({ host: row.host, count: Number(row.count) }));
		if (word === '') await this.redisClient.set(key, JSON.stringify(result), 'EX', 10 * 60);
		return result;
	}

	@bindThis
	public async onApplicationShutdown(): Promise<void> {
		await Promise.all([...this.kept.keys()].map(token => this.discard(token).catch(() => {})));
	}
}
