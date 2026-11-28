/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import sharp from 'sharp';
import { ZipArchive } from '@/misc/zip.js';
import { EmojiZipError, HataEmojiPortalService, parseEmojiZipMeta, type EmojiPortalItem } from '@/core/HataEmojiPortalService.js';
import type { MiUser } from '@/models/_.js';

const me = { id: 'me' } as MiUser;
const other = { id: 'other' } as MiUser;
let work = '';

async function png(color: string): Promise<Buffer> {
	return await sharp({ create: { width: 128, height: 100, channels: 4, background: color } }).png().toBuffer();
}

async function zipOf(files: Record<string, Buffer | string>): Promise<string> {
	const path = `${work}/${Math.random().toString(36).slice(2)}.zip`;
	const archive = await ZipArchive.create(path);
	for (const [name, body] of Object.entries(files)) {
		const file = `${work}/${Math.random().toString(36).slice(2)}`;
		await fsp.writeFile(file, body);
		await archive.addFile(name, file);
	}
	await archive.close();
	return path;
}

function setup() {
	const redis = new Map<string, string>();
	const local = new Map<string, { id: string; name: string }>();
	const remote = new Map<string, { id: string; name: string; host: string | null; originalUrl: string }>([
		['r1', { id: 'r1', name: 'kumo', host: 'kumo.example', originalUrl: 'https://kumo.example/kumo.png' }],
		['l1', { id: 'l1', name: 'mine', host: null, originalUrl: 'https://here.example/mine.png' }],
	]);
	const drive = new Map<string, { id: string; userId: string; url: string; webpublicUrl: null; webpublicType: null; type: string }>([
		['f1', { id: 'f1', userId: 'me', url: 'https://here.example/files/f1', webpublicUrl: null, webpublicType: null, type: 'image/png' }],
		['f2', { id: 'f2', userId: 'other', url: 'https://here.example/files/f2', webpublicUrl: null, webpublicType: null, type: 'image/png' }],
		['f3', { id: 'f3', userId: 'me', url: 'https://here.example/files/f3', webpublicUrl: null, webpublicType: null, type: 'text/plain' }],
	]);
	let no = 0;
	const raw = vi.fn(async () => [{ host: 'a.example', count: '12' }, { host: 'b.example', count: '3' }]);
	const builder: Record<string, unknown> = { getRawMany: raw };
	for (const key of ['select', 'addSelect', 'where', 'andWhere', 'groupBy', 'orderBy', 'addOrderBy', 'limit']) builder[key] = vi.fn(() => builder);
	const custom = {
		getEmojiByName: vi.fn(async (name: string) => local.get(name) ?? null),
		add: vi.fn(async (data: { name: string }) => ({ id: `add-${data.name}` })),
		addDirect: vi.fn(async (data: { name: string }) => ({ id: `direct-${data.name}` })),
		update: vi.fn(async () => null as string | null),
	};
	const driveService = {
		addFile: vi.fn(async ({ name }: { name: string }) => ({ id: `d${++no}`, url: `https://here.example/files/d${no}`, webpublicUrl: null, webpublicType: null, type: name.endsWith('.txt') ? 'text/plain' : 'image/png' })),
		uploadFromUrl: vi.fn(async () => ({ id: `u${++no}`, url: `https://here.example/files/u${no}`, webpublicUrl: null, webpublicType: null, type: 'image/png' })),
		deleteFile: vi.fn(async () => {}),
	};
	const fileInfo = {
		detectType: vi.fn(async (path: string) => {
			const head = await fsp.readFile(path);
			return head.subarray(1, 4).toString() === 'PNG' ? { mime: 'image/png', ext: 'png' } : { mime: 'text/plain', ext: 'txt' };
		}),
	};
	const service = new HataEmojiPortalService(
		{ get: async (key: string) => redis.get(key) ?? null, set: async (key: string, value: string) => { redis.set(key, value); }, del: async (key: string) => { redis.delete(key); } } as never,
		{ findOneBy: async ({ id }: { id: string }) => remote.get(id) ?? null, createQueryBuilder: () => builder } as never,
		{ findOneBy: async ({ id, userId }: { id: string; userId: string }) => { const file = drive.get(id); return file?.userId === userId ? file : null; } } as never,
		custom as never, driveService as never, fileInfo as never,
		{ getLogger: () => ({ warn: vi.fn(), error: vi.fn() }) } as never,
	);
	return { service, redis, local, custom, driveService, builder, raw };
}

const item = (values: Partial<EmojiPortalItem>): EmojiPortalItem => ({ key: 'k', name: 'momiji', category: null, aliases: [], license: null, isSensitive: false, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [], overwrite: false, ...values });

beforeEach(async () => { work = await fsp.mkdtemp(`${os.tmpdir()}/hata-portal-`); });
afterEach(async () => { await fsp.rm(work, { recursive: true, force: true }); });

describe('HataEmojiPortalService: ZIP を預かる', () => {
	test('meta.json つき：名前・カテゴリ・タグ・出典・センシティブ・連合を読み、見本を付ける。画像でないものも返す', async () => {
		const { service } = setup();
		const path = await zipOf({
			'meta.json': JSON.stringify({ metaVersion: 2, emojis: [
				{ fileName: 'momiji.png', downloaded: true, emoji: { name: 'momiji', category: 'あき', aliases: ['もみじ', ' 紅葉 ', 'もみじ', 3], license: 'ゆずき 作', isSensitive: false, localOnly: true } },
				{ fileName: 'ok.png', downloaded: true, emoji: { name: 'ok', category: null, aliases: [], license: null, isSensitive: true, localOnly: false } },
			] }),
			'momiji.png': await png('#e0714f'), 'ok.png': await png('#333333'), 'extra.png': await png('#ffffff'), 'readme.txt': 'こんにちは', '__MACOSX/._momiji.png': 'x', '.DS_Store': 'x',
		});
		const { hasMeta, entries, token } = await service.openZip(me.id, path);
		expect(token).toMatch(/^[0-9a-f-]{36}$/u);
		expect(hasMeta).toBe(true);
		expect(entries.map(entry => entry.path)).toEqual(['momiji.png', 'ok.png', 'extra.png', 'readme.txt']);
		expect(entries[0]).toMatchObject({ image: true, name: 'momiji', category: 'あき', aliases: ['もみじ', '紅葉'], license: 'ゆずき 作', localOnly: true, isSensitive: false, hasMeta: true, width: 128, height: 100, animated: false, type: 'image/png' });
		expect(entries[0].preview).toMatch(/^data:image\/webp;base64,/u);
		expect(entries[1]).toMatchObject({ isSensitive: true, localOnly: false, license: null });
		expect(entries[2]).toMatchObject({ name: 'extra', hasMeta: false, category: null, aliases: [] });
		expect(entries[3]).toMatchObject({ image: false, preview: null, type: 'text/plain' });
		await service.onApplicationShutdown();
	});

	test('画像だけ：ファイルの名前が絵文字の名前に、いちばん内側のフォルダを返す', async () => {
		const { service } = setup();
		const { hasMeta, entries } = await service.openZip(me.id, await zipOf({ 'pack/あき/kuri.png': await png('#a9714b'), 'neko 2.png': await png('#c9a7d8') }));
		expect(hasMeta).toBe(false);
		expect(entries.map(entry => [entry.name, entry.folder])).toEqual([['kuri', 'あき'], ['neko 2', null]]);
		await service.onApplicationShutdown();
	});

	test('読めない ZIP・画像の無い ZIP は断り、置き場所も残さない', async () => {
		const { service, redis } = setup();
		const broken = `${work}/broken.zip`;
		await fsp.writeFile(broken, 'not a zip');
		const textOnly = await zipOf({ 'readme.txt': 'x' });
		const keep = await zipOf({ 'a.png': await png('#111111') });
		const temp = `${work}/temp`;
		await fsp.mkdir(temp);
		vi.stubEnv('TMPDIR', temp);
		await expect(service.openZip(me.id, broken)).rejects.toMatchObject({ code: 'INVALID_ZIP' });
		await expect(service.openZip(me.id, textOnly)).rejects.toMatchObject({ code: 'NO_IMAGE' });
		expect(redis.size).toBe(0);
		expect(await fsp.readdir(temp)).toEqual([]);
		// 陽性対照：読めた ZIP は、置き場所がここにできる
		await service.openZip(me.id, keep);
		expect((await fsp.readdir(temp)).length).toBe(1);
		await service.onApplicationShutdown();
		vi.unstubAllEnvs();
	});

	test('次の ZIP を預けると、前の ZIP は使えなくなる。終了のときは置き場所を消す', async () => {
		const { service, redis } = setup();
		const path = await zipOf({ 'a.png': await png('#111111') });
		const first = await service.openZip(me.id, path);
		const second = await service.openZip(me.id, path);
		await expect(service.importItems(me, first.token, [item({ zipPath: 'a.png' })])).rejects.toMatchObject({ code: 'ZIP_EXPIRED' });
		const { dir } = JSON.parse(redis.get(`hataEmojiZip:${second.token}`)!) as { dir: string };
		await expect(fsp.access(`${dir}/source.zip`)).resolves.toBeUndefined();
		await service.onApplicationShutdown();
		await expect(fsp.access(dir)).rejects.toThrow();
	});

	test('meta.json の形が違っても落ちない', () => {
		expect(parseEmojiZipMeta('{}').size).toBe(0);
		expect(parseEmojiZipMeta('null').size).toBe(0);
		expect(parseEmojiZipMeta(JSON.stringify({ emojis: [null, { fileName: 1 }, { fileName: 'a.png' }, { fileName: 'b.png', downloaded: false, emoji: { name: 'b' } }] })).size).toBe(0);
		expect(parseEmojiZipMeta(JSON.stringify({ emojis: [{ fileName: 'a.png', emoji: { name: 'x', aliases: 'no', license: '  ' } }] })).get('a.png')).toEqual([{ name: 'x', category: null, aliases: [], license: null, isSensitive: false, localOnly: false }]);
	});
});

describe('HataEmojiPortalService: 取り込む', () => {
	test('ZIP から：選んだものだけ、サーバーの持ち物として登録する', async () => {
		const { service, custom, driveService } = setup();
		const { token } = await service.openZip(me.id, await zipOf({ 'momiji.png': await png('#e0714f'), 'kuri.png': await png('#a9714b') }));
		const result = await service.importItems(me, token, [item({ key: 'a', zipPath: 'momiji.png', category: 'あき', aliases: ['もみじ'], license: 'ゆずき 作', localOnly: true })]);
		expect(result).toEqual([{ key: 'a', ok: true, emojiId: 'direct-momiji', error: null }]);
		expect(driveService.addFile).toHaveBeenCalledOnce();
		expect(driveService.addFile.mock.calls[0][0]).toMatchObject({ user: null, name: 'momiji.png', force: true });
		expect(custom.addDirect).toHaveBeenCalledWith(expect.objectContaining({ name: 'momiji', host: null, category: 'あき', aliases: ['もみじ'], license: 'ゆずき 作', localOnly: true, originalUrl: 'https://here.example/files/d1' }), me);
		expect(custom.add).not.toHaveBeenCalled();
		await service.onApplicationShutdown();
	});

	test('1件の失敗は、ほかに影響しない。使わなかった画像は消し、結果は渡した順に返す', async () => {
		const { service, custom, driveService } = setup();
		const { token } = await service.openZip(me.id, await zipOf({ 'a.png': await png('#111111'), 'b.png': await png('#222222'), 'readme.txt': 'x' }));
		custom.addDirect.mockImplementationOnce(async () => { throw new Error('db'); });
		const result = await service.importItems(me, token, [item({ key: 'gone', name: 'gone', zipPath: 'none.png' }), item({ key: 'a', name: 'a', zipPath: 'a.png' }), item({ key: 'b', name: 'b', zipPath: 'b.png' }), item({ key: 't', name: 't', zipPath: 'readme.txt' })]);
		expect(result.map(row => [row.key, row.ok, row.error])).toEqual([['gone', false, 'NOT_FOUND'], ['a', false, 'FAILED'], ['b', true, null], ['t', false, 'UNSUPPORTED_FILE_TYPE']]);
		expect(driveService.deleteFile).toHaveBeenCalledOnce();
		await service.onApplicationShutdown();
	});

	test('同じ名前：上書きを選んでいなければ、画像を取り込まずに断る。選んでいれば今の絵文字を更新する', async () => {
		const { service, custom, driveService, local } = setup();
		local.set('momiji', { id: 'e1', name: 'momiji' });
		const { token } = await service.openZip(me.id, await zipOf({ 'momiji.png': await png('#e0714f') }));
		expect(await service.importItems(me, token, [item({ zipPath: 'momiji.png' })])).toEqual([{ key: 'k', ok: false, emojiId: null, error: 'DUPLICATE_NAME' }]);
		expect(driveService.addFile).not.toHaveBeenCalled();
		expect(await service.importItems(me, token, [item({ zipPath: 'momiji.png', overwrite: true, category: 'あき' })])).toEqual([{ key: 'k', ok: true, emojiId: 'e1', error: null }]);
		expect(custom.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1', category: 'あき', originalUrl: 'https://here.example/files/d1' }), me);
		expect(custom.addDirect).not.toHaveBeenCalled();
		await service.onApplicationShutdown();
	});

	test('上書きを選んでいても、同じ名前が無ければ新しく登録する', async () => {
		const { service, custom } = setup();
		const { token } = await service.openZip(me.id, await zipOf({ 'momiji.png': await png('#e0714f') }));
		expect((await service.importItems(me, token, [item({ zipPath: 'momiji.png', overwrite: true })]))[0]).toMatchObject({ ok: true, emojiId: 'direct-momiji' });
		expect(custom.update).not.toHaveBeenCalled();
		await service.onApplicationShutdown();
	});

	test('ほかの人が預けた ZIP は使えない', async () => {
		const { service } = setup();
		const { token } = await service.openZip(me.id, await zipOf({ 'a.png': await png('#111111') }));
		await expect(service.importItems(other, token, [item({ zipPath: 'a.png' })])).rejects.toBeInstanceOf(EmojiZipError);
		await expect(service.importItems(me, null, [item({ zipPath: 'a.png' })])).rejects.toMatchObject({ code: 'ZIP_EXPIRED' });
		await service.onApplicationShutdown();
	});

	test('リモートから：名前を変えて登録できる。このサーバーの絵文字は対象にしない', async () => {
		const { service, custom, driveService } = setup();
		const result = await service.importItems(me, null, [item({ key: 'r', name: 'kumo_new', remoteEmojiId: 'r1' }), item({ key: 'l', name: 'x', remoteEmojiId: 'l1' })]);
		expect(result).toEqual([{ key: 'r', ok: true, emojiId: 'direct-kumo_new', error: null }, { key: 'l', ok: false, emojiId: null, error: 'NOT_FOUND' }]);
		expect(driveService.uploadFromUrl).toHaveBeenCalledOnce();
		expect(driveService.uploadFromUrl).toHaveBeenCalledWith({ url: 'https://kumo.example/kumo.png', user: null, force: true });
		expect(custom.addDirect).toHaveBeenCalledOnce();
		driveService.uploadFromUrl.mockRejectedValueOnce(new Error('timeout'));
		expect((await service.importItems(me, null, [item({ name: 'kumo2', remoteEmojiId: 'r1' })]))[0].error).toBe('DOWNLOAD_FAILED');
	});

	test('自分のドライブから：自分の画像だけ。登録は add（サーバーの持ち物に写す）で、元の画像は消さない', async () => {
		const { service, custom, driveService } = setup();
		const result = await service.importItems(me, null, [item({ key: '1', name: 'one', fileId: 'f1' }), item({ key: '2', name: 'two', fileId: 'f2' }), item({ key: '3', name: 'three', fileId: 'f3' })]);
		expect(result.map(row => row.error)).toEqual([null, 'NOT_FOUND', 'UNSUPPORTED_FILE_TYPE']);
		expect(custom.add).toHaveBeenCalledOnce();
		expect(driveService.deleteFile).not.toHaveBeenCalled();
	});

	test('使えない名前・元の無いものは登録しない', async () => {
		const { service, custom } = setup();
		const result = await service.importItems(me, null, [item({ key: '1', name: 'だめ', fileId: 'f1' }), item({ key: '2', name: 'none' })]);
		expect(result.map(row => row.ok)).toEqual([false, false]);
		expect(custom.add).not.toHaveBeenCalled();
	});
});

describe('HataEmojiPortalService: リモートのサーバー', () => {
	test('件数を数にして返し、言葉が無いときだけ覚えておく', async () => {
		const { service, builder, raw } = setup();
		expect(await service.remoteHosts(null, 30)).toEqual([{ host: 'a.example', count: 12 }, { host: 'b.example', count: 3 }]);
		await service.remoteHosts('', 30);
		expect(raw).toHaveBeenCalledOnce();
		raw.mockResolvedValueOnce([{ host: 'a_.example', count: '1' }]);
		expect(await service.remoteHosts(' A_ ', 30)).toEqual([{ host: 'a_.example', count: 1 }]);
		// 探した結果で、覚えている一覧を置き換えない
		expect(await service.remoteHosts(null, 30)).toEqual([{ host: 'a.example', count: 12 }, { host: 'b.example', count: 3 }]);
		expect(raw).toHaveBeenCalledTimes(2);
		expect(builder.andWhere).toHaveBeenCalledWith('emoji.host LIKE :host', { host: '%a\\_%' });
	});
});
