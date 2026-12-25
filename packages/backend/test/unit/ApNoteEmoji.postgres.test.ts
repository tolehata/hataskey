/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { loadConfig } from '@/config.js';
import { createPostgresDataSource } from '@/postgres.js';
import { ApNoteService } from '@/core/activitypub/models/ApNoteService.js';
import { parseApEmoji, type IObject } from '@/core/activitypub/type.js';
import { UtilityService } from '@/core/UtilityService.js';
import { MiEmoji, miRepository } from '@/models/_.js';

vi.mock('@/core/NoteCreateService.js', () => ({ NoteCreateService: class {} }));
vi.mock('@/core/NoteUpdateService.js', () => ({ NoteUpdateService: class {} }));
vi.mock('@/core/PollService.js', () => ({ PollService: class {} }));
vi.mock('@/core/activitypub/models/ApPersonService.js', () => ({ ApPersonService: class {} }));

const host = 'remote.test';
const url = 'https://remote.test/cat.png';
const uri = 'https://remote.test/emojis/cat';
const received = new Date('2026-12-01T00:00:00.000Z');
const newer = '2026-12-02T00:00:00.000Z';
const older = '2026-11-01T00:00:00.000Z';
const cached = 'https://remote.test/cached-cat.png';

let db: DataSource;
beforeAll(async () => {
	db = await createPostgresDataSource(loadConfig()).initialize();
}, 60000);
afterAll(async () => {
	await db?.destroy();
});
beforeEach(async () => {
	await db.getRepository(MiEmoji).delete({ host });
});

const tag = (patch: Record<string, unknown> = {}) => ({
	type: 'Emoji', name: ':cat:', id: uri, updated: newer, icon: { url }, _misskey_license: { freeText: 'CC0' }, ...patch,
}) as unknown as IObject;
const store = (patch: Partial<MiEmoji> = {}) => db.getRepository(MiEmoji).insert({
	id: 'cat', name: 'cat', host, aliases: [], originalUrl: url, publicUrl: cached, uri, license: 'CC0', updatedAt: received, type: 'image/png', ...patch,
});
const stored = () => db.getRepository(MiEmoji).findOneByOrFail({ host, name: 'cat' });

function setup() {
	const repository = db.getRepository(MiEmoji).extend(miRepository as never);
	const update = vi.spyOn(repository, 'update');
	const reread = vi.spyOn(repository, 'findOneByOrFail');
	const notifyRemoteEmojiUpdated = vi.fn();
	const ap: ApNoteService = Object.assign(Object.create(ApNoteService.prototype), {
		utilityService: new UtilityService({} as never, {} as never), idService: { gen: () => 'new' },
		emojisRepository: repository, customEmojiService: { notifyRemoteEmojiUpdated },
	});
	return { ap, repository, counts: () => [update, notifyRemoteEmojiUpdated, reread].map(fn => fn.mock.calls.length) };
}

/** 中身が同じかを見る前の extractEmojis の、登録済みの絵文字 1 つぶんの写し */
async function legacyExtract({ repository, ap }: ReturnType<typeof setup>, raw: IObject): Promise<MiEmoji[]> {
	const parsed = parseApEmoji(raw)!;
	const emoji = await stored();
	if (emoji.updatedAt != null && !(parsed.uri != null && emoji.uri == null) &&
		!(parsed.updated > emoji.updatedAt.getTime()) && emoji.originalUrl === parsed.url) return [emoji];
	const updated = await repository.update({ id: emoji.id, host, name: parsed.name, originalUrl: emoji.originalUrl }, {
		uri: parsed.uri, license: parsed.license, updatedAt: new Date(),
		...(emoji.originalUrl === parsed.url ? {} : { originalUrl: parsed.url, publicUrl: parsed.url }),
	});
	if (updated.affected) (ap as unknown as { customEmojiService: { notifyRemoteEmojiUpdated: (name: string, host: string) => void } }).customEmojiService.notifyRemoteEmojiUpdated(parsed.name, host);
	return [await repository.findOneByOrFail({ host, name: parsed.name })];
}

const cases: { name: string; row?: Partial<MiEmoji>; tag?: Record<string, unknown>; before: 0 | 1; after: 0 | 1 }[] = [
	{ name: '中身が同じで updated だけ新しい', before: 1, after: 0 },
	{ name: 'どちらもライセンスが無く、updated だけ新しい', row: { license: null }, tag: { _misskey_license: undefined }, before: 1, after: 0 },
	{ name: '中身が同じで updated も古い', tag: { updated: older }, before: 0, after: 0 },
	{ name: 'updated が無い', tag: { updated: undefined }, before: 0, after: 0 },
	{ name: '画像の URL が変わった', tag: { icon: { url: 'https://remote.test/new-cat.png' } }, before: 1, after: 1 },
	{ name: 'updated は古いが、画像の URL が変わった', tag: { updated: older, icon: { url: 'https://remote.test/new-cat.png' } }, before: 1, after: 1 },
	{ name: 'ライセンスが変わった', tag: { _misskey_license: { freeText: 'CC BY' } }, before: 1, after: 1 },
	{ name: 'ライセンスが無くなった', tag: { _misskey_license: undefined }, before: 1, after: 1 },
	{ name: 'ライセンスが空の文字列になった', row: { license: null }, tag: { _misskey_license: { freeText: '' } }, before: 1, after: 1 },
	{ name: 'uri が変わった', tag: { id: 'https://remote.test/emojis/other' }, before: 1, after: 1 },
	{ name: '手元の uri が空で、相手にはある', row: { uri: null }, tag: { updated: older }, before: 1, after: 1 },
	{ name: '手元の uri も相手の uri も無い', row: { uri: null }, tag: { id: undefined }, before: 1, after: 1 },
	{ name: '相手の uri だけが無い', tag: { id: undefined }, before: 1, after: 1 },
	{ name: '手元の updatedAt が空', row: { updatedAt: null }, before: 1, after: 1 },
];

describe('中身が同じリモートの絵文字を知らせ直さない処理の前と後（FI-11）', () => {
	test.each(cases)('$name：絵文字の行と返る値が前と同じ', async ({ row, tag: patch, before, after }) => {
		const raw = tag(patch);
		const run = async (legacy: boolean) => {
			await db.getRepository(MiEmoji).delete({ host });
			await store(row);
			const f = setup();
			const returned = await (legacy ? legacyExtract(f, raw) : f.ap.extractEmojis(raw, host));
			const saved = await stored();
			expect(returned).toEqual([saved]);
			const { updatedAt, ...content } = saved;
			return { counts: f.counts(), content, updatedAt };
		};
		const old = await run(true);
		const now = await run(false);
		expect(now.content).toEqual(old.content);
		expect(old.counts).toEqual([before, before, before]);
		// after は通知と読み直しの数。書き込みの数は前と同じ
		expect(now.counts).toEqual([before, after, after]);
		// updatedAt（受け取った時刻）が進む場合も前と同じ
		expect(now.updatedAt?.getTime()).toSatisfy((time: number) => before ? time > received.getTime() : time === received.getTime());
	});

	test('遅れて届いた古いタグは、中身が同じものを受け取ったあとでも取り込まない', async () => {
		await store();
		const f = setup();
		await f.ap.extractEmojis(tag({ updated: '2026-12-03T00:00:00.000Z' }), host);
		await f.ap.extractEmojis(tag({ updated: newer, _misskey_license: { freeText: 'old' } }), host);
		expect((await stored()).license).toBe('CC0');
	});

	test('updatedAt が空の絵文字は 1 回だけ通知し、次に届いたときは時刻だけを進める', async () => {
		await store({ updatedAt: null });
		const f = setup();
		// updatedAt を持たない絵文字を送るサーバーは、届けるたびに今の時刻を付ける
		const send = () => f.ap.extractEmojis(tag({ updated: new Date(Date.now() + 60000).toISOString() }), host);
		await send();
		expect(f.counts()).toEqual([1, 1, 1]);
		await send();
		await send();
		expect(f.counts()).toEqual([3, 1, 1]);
	});

	test('同じものと変わったものが混ざっていても、順番と名前は変わらず、変わったものだけを知らせる', async () => {
		await db.getRepository(MiEmoji).insert(['a', 'b', 'c'].map(name => ({
			id: name, name, host, aliases: [], originalUrl: url, publicUrl: cached, uri, license: 'CC0', updatedAt: received,
		})));
		const f = setup();
		const tags = ['c', 'new', 'b', 'a'].map(name => tag({ name: `:${name}:`, ...(name === 'b' ? { _misskey_license: { freeText: 'changed' } } : {}) }));
		const result = await f.ap.extractEmojis(tags, host);
		expect(result.map(emoji => emoji.name)).toEqual(['c', 'new', 'b', 'a']);
		expect(result.map(emoji => emoji.license)).toEqual(['CC0', 'CC0', 'changed', 'CC0']);
		// 通知は、新しい登録 1 つと書き直し 1 つ
		expect(f.counts()).toEqual([3, 2, 1]);
	});
});
