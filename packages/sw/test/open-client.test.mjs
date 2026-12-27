/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

globalThis.origin = 'https://example.test';
const opened = [];
const posted = [];
let windows = [];
globalThis.clients = {
	matchAll: async () => windows,
	openWindow: async url => { opened.push(url); return null; },
};

const root = fileURLToPath(new URL('..', import.meta.url));
const bundled = await build({
	absWorkingDir: root, bundle: true, write: false, format: 'esm', platform: 'browser',
	entryPoints: [`${root}/src/scripts/operations.ts`], tsconfig: `${root}/tsconfig.json`,
});
const { openClient } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);

beforeEach(() => {
	opened.length = 0;
	posted.length = 0;
	windows = [];
});

const disguised = ['/\\evil.example/x', '/\t/evil.example/x', '//evil.example/x', '\\\\evil.example', 'https://evil.example/', 'javascript:alert(1)', 'http://['];

test('開いている窓が無いとき、外部サイトとして読まれる URL は通知の一覧に替える', async () => {
	for (const url of disguised) {
		await openClient('push', url, 'user1');
		assert.equal(opened.at(-1), 'https://example.test/my/notifications?loginId=user1', url);
		await openClient('push', url);
		assert.equal(opened.at(-1), '/my/notifications', url);
	}
});

test('開いている窓へも、外部サイトとして読まれる URL は渡さない', async () => {
	windows = [{ url: 'https://example.test/', postMessage: message => posted.push(message) }];
	for (const url of disguised) await openClient('push', url, 'user1');
	assert.deepEqual([...new Set(posted.map(message => message.url))], ['/my/notifications']);
	assert.equal(opened.length, 0);
});

test('自サーバーの道筋は今までどおり開く', async () => {
	await openClient('push', '/hatask?tab=zukan#a', 'user1');
	await openClient('push', '/notes/abc');
	assert.deepEqual(opened, ['https://example.test/hatask?tab=zukan&loginId=user1#a', '/notes/abc']);
});
