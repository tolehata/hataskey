/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Plugin } from './plugin.js';

type WindowEvents = { done: (result: { name: string; permissions: string[] }) => void; closed: () => void };

const mocks = vi.hoisted(() => ({
	windows: [] as { name: string; events: any; dispose: any }[],
	api: vi.fn(),
	executed: [] as string[],
	tokens: [] as unknown[],
	plugins: [] as any[],
	pluginTokens: {} as Record<string, string>,
}));
vi.mock('@@/js/config.js', () => ({ isSafeMode: false }));
vi.mock('misskey-js', () => ({}));
vi.mock('@/components/MkTokenGenerateWindow.vue', () => ({ default: {} }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({
	popupAsyncWithDialog: async (_component: unknown, props: { initialName: string }, events: WindowEvents) => {
		const dispose = vi.fn();
		mocks.windows.push({ name: props.initialName, events, dispose });
		return { dispose };
	},
}));
vi.mock('@/store.js', () => ({ store: {
	s: { get pluginTokens() { return mocks.pluginTokens; } },
	set: (_key: string, value: Record<string, string>) => { mocks.pluginTokens = value; },
} }));
vi.mock('@/preferences.js', () => ({ prefer: {
	s: { get plugins() { return mocks.plugins; } },
	commit: (_key: string, value: unknown[]) => { mocks.plugins = value; },
} }));
vi.mock('@/aiscript/api.js', () => ({
	aiScriptReadline: vi.fn(),
	createAiScriptEnv: (opts: { token: unknown }) => { mocks.tokens.push(opts.token); return {}; },
}));
vi.mock('@syuilo/aiscript', () => ({
	Parser: class { parse(src: string) { return src; } },
	Interpreter: class { async exec(src: string) { mocks.executed.push(src); } abort() {} },
	utils: {},
	values: { FN_NATIVE: vi.fn(), OBJ: vi.fn(), STR: vi.fn() },
}));

import { installPlugin, launchPlugins, launchUnauthorizedPlugins, pluginLogs } from './plugin.js';

const plugin = (id: string, permissions: string[] = []): Plugin => ({ installId: id, name: id, active: true, configData: {}, src: id, version: '1', permissions });

/** 待ち続けていないかを見る */
async function settled(promise: Promise<unknown>) {
	const pending = Symbol();
	return await Promise.race([promise.then(() => 'ok', () => 'rejected'), new Promise(resolve => window.setTimeout(() => resolve(pending), 300))]) !== pending;
}

beforeEach(() => {
	mocks.windows.length = 0;
	mocks.executed.length = 0;
	mocks.tokens.length = 0;
	mocks.plugins = [];
	mocks.pluginTokens = {};
	mocks.api.mockReset().mockResolvedValue({ token: 'issued' });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'info').mockImplementation(() => {});
});

test('許可を待つプラグインがあっても起動は終わり、ほかのプラグインは今までどおり動く', async () => {
	mocks.plugins = [plugin('waiting', ['read:account']), plugin('plain'), plugin('granted', ['read:account'])];
	mocks.pluginTokens = { granted: 'saved' };
	expect(await settled(launchPlugins())).toBe(true);
	expect(mocks.executed).toEqual(['plain', 'granted']);
	expect(mocks.windows).toEqual([]);
});

test('画面が出たあとに 1 つずつ許可を尋ね、許可されたものだけを、そのトークンで動かす', async () => {
	mocks.plugins = [plugin('first', ['read:account']), plugin('second', ['read:account']), plugin('plain')];
	const launching = launchUnauthorizedPlugins();
	await vi.waitFor(() => expect(mocks.windows.map(x => x.name)).toEqual(['first']));
	expect(mocks.executed).toEqual([]);

	mocks.windows[0].events.closed();
	await vi.waitFor(() => expect(mocks.windows.map(x => x.name)).toEqual(['first', 'second']));
	expect(mocks.windows[0].dispose).toHaveBeenCalled();
	expect(mocks.api).not.toHaveBeenCalled();
	expect(mocks.pluginTokens).toEqual({});
	expect(pluginLogs.value.get('first')?.at(-1)?.isError).toBe(true);

	// 本物の窓と同じく、許可のすぐあとに閉じる
	mocks.windows[1].events.done({ name: 'second', permissions: ['read:account'] });
	mocks.windows[1].events.closed();
	expect(await settled(launching)).toBe(true);
	await vi.waitFor(() => expect(mocks.executed).toEqual(['second']));
	expect(mocks.pluginTokens).toEqual({ second: 'issued' });
	expect(mocks.tokens).toEqual(['issued']);
});

test('インストールの途中で許可の窓を閉じると、待ち続けずに終わり、プラグインを残さない', async () => {
	const installing = installPlugin('code', { name: 'new', version: '1', author: 'a', permissions: ['read:account'] });
	const result = expect(installing).rejects.toThrow('not granted');
	await vi.waitFor(() => expect(mocks.windows).toHaveLength(1));
	mocks.windows[0].events.closed();
	await result;
	expect(mocks.plugins).toEqual([]);
	expect(mocks.pluginTokens).toEqual({});
	expect(mocks.executed).toEqual([]);
});

test('トークンを作れなかったときも、待ち続けずに終わる', async () => {
	mocks.api.mockRejectedValue({ code: 'ERROR' });
	const installing = installPlugin('code', { name: 'new', version: '1', author: 'a', permissions: ['read:account'] });
	const result = expect(installing).rejects.toThrow('Failed to create a token');
	await vi.waitFor(() => expect(mocks.windows).toHaveLength(1));
	mocks.windows[0].events.done({ name: 'new', permissions: ['read:account'] });
	mocks.windows[0].events.closed();
	await result;
	expect(mocks.plugins).toEqual([]);
	expect(mocks.executed).toEqual([]);
});

test('許可を尋ねるのは、画面を出したあと', () => {
	const boot = readFileSync(`${process.cwd()}/src/boot/common.ts`, 'utf8');
	expect(boot.indexOf('await launchPlugins();')).toBeLessThan(boot.indexOf('app.mount(rootEl);'));
	expect(boot.indexOf('void launchUnauthorizedPlugins();')).toBeGreaterThan(boot.indexOf('app.mount(rootEl);'));
});
