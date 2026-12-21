/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { NodeinfoServerService } from '@/server/NodeinfoServerService.js';

type Handler = (request: { headers: Record<string, string> }, reply: unknown) => Promise<{ software: Record<string, unknown> }>;

function serve() {
	const chart = { getChart: async () => ({ local: { total: [1] } }) };
	const service = new NodeinfoServerService(
		{ url: 'https://flag.test', version: '2026.12.0-hata.14.2-Bambu', basedMisskeyVersion: '2026.12.0' } as never,
		{ fetch: async () => ({ username: 'proxy' }) } as never,
		{ fetch: async () => ({ policies: {}, repositoryUrl: 'https://github.com/tolehata/hataskey', langs: [] }) } as never,
		chart as never,
		chart as never,
	);
	const handlers = new Map<string, Handler>();
	service.createServer({ get: (path: string, handler: Handler) => handlers.set(path, handler) } as never, {}, () => {});
	const reply = { type: () => reply, header: () => reply };
	return (path: string, userAgent: string) => handlers.get(path)!({ headers: { 'user-agent': userAgent } }, reply);
}

describe('nodeinfo', () => {
	test.each([
		['/nodeinfo/2.1', 'Misskey/2026.11.0'],
		['/nodeinfo/2.0', 'Mastodon/4.5.0'],
		['/nodeinfo/2.1', 'JoinMisskey/1.0'],
	])('%s names the software Hataskey for %s', async (path, userAgent) => {
		const body = await serve()(path, userAgent);
		expect(body.software).toMatchObject({ name: 'hataskey', version: '2026.12.0-hata.14.2-Bambu' });
	});
});
