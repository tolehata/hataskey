/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { getValidator } from '../prelude/get-api-validator.js';
import { meta as attachedChatMessagesMeta } from '@/server/api/endpoints/drive/files/attached-chat-messages.js';
import { paramDef as antennaCreateParam } from '@/server/api/endpoints/antennas/create.js';
import { paramDef as antennaUpdateParam } from '@/server/api/endpoints/antennas/update.js';
import { paramDef as channelCreateParam } from '@/server/api/endpoints/channels/create.js';
import { paramDef as channelUpdateParam } from '@/server/api/endpoints/channels/update.js';
import DraftCreateEndpoint from '@/server/api/endpoints/notes/drafts/create.js';
import DraftUpdateEndpoint from '@/server/api/endpoints/notes/drafts/update.js';
import { ImportAntennasProcessorService } from '@/queue/processors/ImportAntennasProcessorService.js';

describe('アプリの権限', () => {
	test('ファイルを付けたチャットを読むには read:chat が要る', () => {
		expect(attachedChatMessagesMeta.kind).toBe('read:chat');
	});

	const drafts = (saved: { isActuallyScheduled: boolean }) => {
		const service = {
			get: vi.fn(async () => ({ id: 'draft', ...saved })),
			create: vi.fn(async () => ({ id: 'draft' })),
			update: vi.fn(async () => ({ id: 'draft' })),
		};
		const entity = { pack: vi.fn(async () => ({ id: 'draft' })) };
		return { service, create: new DraftCreateEndpoint(service as never, entity as never), update: new DraftUpdateEndpoint(service as never, entity as never) };
	};
	const me = { id: 'me' } as never;
	const weak = { permission: ['write:account'] } as never;
	const strong = { permission: ['write:account', 'write:notes'] } as never;
	const weakFlash = { permissions: ['write:account'] } as never;
	const denied = { code: 'PERMISSION_DENIED', kind: 'permission' };
	const scheduled = { text: 'a', scheduledAt: Date.now() + 100000, isActuallyScheduled: true };

	test('予約は、投稿の権限が無いアプリには断る', async () => {
		const f = drafts({ isActuallyScheduled: false });
		await expect(f.create.exec({ ...scheduled }, me, weak, null)).rejects.toMatchObject(denied);
		await expect(f.create.exec({ ...scheduled }, me, null, weakFlash)).rejects.toMatchObject(denied);
		await expect(f.update.exec({ ...scheduled, draftId: 'draft' }, me, weak, null)).rejects.toMatchObject(denied);
		await expect(f.update.exec({ ...scheduled, draftId: 'draft' }, me, null, weakFlash)).rejects.toMatchObject(denied);
		expect(f.service.create).not.toHaveBeenCalled();
		expect(f.service.update).not.toHaveBeenCalled();
	});

	test('予約済みの下書きは、予約の指定を省いても書き換えられない。予約を外すことはできる', async () => {
		const f = drafts({ isActuallyScheduled: true });
		await expect(f.update.exec({ draftId: 'draft', text: 'b', scheduledAt: scheduled.scheduledAt }, me, weak, null)).rejects.toMatchObject(denied);
		expect(f.service.update).not.toHaveBeenCalled();
		await f.update.exec({ draftId: 'draft', isActuallyScheduled: false }, me, weak, null);
		expect(f.service.update).toHaveBeenCalledOnce();
	});

	test('予約しない下書きと、本人のログイン・投稿の権限があるアプリの予約は今までどおり', async () => {
		const f = drafts({ isActuallyScheduled: false });
		await f.create.exec({ text: 'a', scheduledAt: scheduled.scheduledAt }, me, weak, null);
		await f.update.exec({ draftId: 'draft', text: 'b' }, me, weak, null);
		for (const token of [null, strong]) {
			await f.create.exec({ ...scheduled }, me, token, null);
			await f.update.exec({ ...scheduled, draftId: 'draft' }, me, token, null);
		}
		expect(f.service.create).toHaveBeenCalledTimes(3);
		expect(f.service.update).toHaveBeenCalledTimes(3);
	});
});

const antenna = (patch: Record<string, unknown> = {}) => ({
	antennaId: 'a', name: 'a', src: 'all', keywords: [['hello']], excludeKeywords: [], users: [], caseSensitive: false, withReplies: false, withFile: false, ...patch,
});
const groups = (n: number, words = 1, length = 1) => Array.from({ length: n }, () => Array(words).fill('あ'.repeat(length)));
const accepted = [{ keywords: groups(100, 16, 128) }, { excludeKeywords: groups(100, 16, 128) }, { users: Array(1000).fill('@alice@remote.example') }, { users: [''], excludeKeywords: [['']] }];
const rejected = [
	{ keywords: groups(101) }, { keywords: groups(1, 17) }, { keywords: groups(1, 1, 129) },
	{ excludeKeywords: groups(101) }, { excludeKeywords: groups(1, 17) }, { excludeKeywords: groups(1, 1, 129) },
	{ users: Array(1001).fill('@a') }, { users: ['a'.repeat(513)] },
];

describe('アンテナの件数と長さ', () => {
	test.each([['create', antennaCreateParam], ['update', antennaUpdateParam]] as const)('%s', (_, paramDef) => {
		const validate = getValidator(paramDef);
		for (const patch of accepted) expect(validate(antenna(patch))).toBe(true);
		for (const patch of rejected) expect(validate(antenna(patch))).toBe(false);
	});

	test('取り込みも同じ上限で、超えた物だけを飛ばす', async () => {
		const insertOne = vi.fn(async (x: { id: string }) => x);
		const logger = { warn: vi.fn(), succ: vi.fn(), error: vi.fn() };
		const service = new ImportAntennasProcessorService({ insertOne } as never, { logger: { createSubLogger: () => logger } } as never,
			{ gen: () => 'id' } as never, { publishInternalEvent: vi.fn() } as never);
		const over = [...rejected, { src: 'list', userListAccts: Array(1001).fill('@a') }];
		await service.process({ data: { user: { id: 'me' }, antenna: [...over, ...accepted, { src: 'list', userListAccts: null }].map(antenna) } } as never);
		expect(logger.warn).toHaveBeenCalledTimes(over.length);
		expect(insertOne).toHaveBeenCalledTimes(accepted.length + 1);
	});
});

describe('チャンネルの色', () => {
	const colors = ['#000', '#86b300', '#ABCDEF', '#0008', '#86b30080', 'red', 'DarkOliveGreen'];
	const others = ['', '#12', '#12345', '#1234567', '#ggg', 'url(//a.b/x)', 'var(--x)', 'red;', 'red blue', '#000\n', '#0123456789abcdef0'];

	test.each([['create', channelCreateParam], ['update', channelUpdateParam]] as const)('%s は CSS の色だけを通す', (_, paramDef) => {
		const validate = getValidator(paramDef);
		const base = { name: 'a', channelId: 'a' };
		expect(validate(base)).toBe(true);
		for (const color of colors) expect(validate({ ...base, color }), color).toBe(true);
		for (const color of others) expect(validate({ ...base, color }), color).toBe(false);
	});

	test('マイグレーションは、保存できない値だけを既定の色にする', async () => {
		const { NormalizeChannelColor1798300200000: Migration } = await import('../../migration/1798300200000-normalize-channel-color.js');
		const query = vi.fn(async (_sql: string) => {});
		await new Migration().up({ query });
		const pattern = new RegExp(/!~ '([^']+)'/.exec(query.mock.calls[0][0])![1]);
		for (const color of colors) expect(pattern.test(color), color).toBe(true);
		for (const color of others.filter(c => c.length <= 16)) expect(pattern.test(color), color).toBe(false);
	});
});
