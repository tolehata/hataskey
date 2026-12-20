/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { hataskSettingsRefresher } from './hatask-settings-refresh.js';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(r => { resolve = r; });
	return { promise, resolve };
}

describe('Hatask の設定を読み直す', () => {
	test('設定画面で変えた値を、戻ったときに取り込む', async () => {
		const apply = vi.fn();
		const r = hataskSettingsRefresher({ read: async () => ({ weekStart: 0 }), apply, canRefresh: () => true });
		await r.refresh();
		expect(apply).toHaveBeenCalledWith({ weekStart: 0 });
	});

	test('読んでいる間に Hatask が書いたら、古い値を当てない', async () => {
		const apply = vi.fn();
		const reading = deferred<unknown>();
		const r = hataskSettingsRefresher({ read: () => reading.promise, apply, canRefresh: () => true });
		const refreshing = r.refresh();
		await r.track(Promise.resolve());
		reading.resolve({ weekStart: 1 });
		await refreshing;
		expect(apply).not.toHaveBeenCalled();
	});

	test('書いている途中なら読み直さない', async () => {
		const read = vi.fn(async () => ({}));
		const writing = deferred<void>();
		const r = hataskSettingsRefresher({ read, apply: vi.fn(), canRefresh: () => true });
		const tracked = r.track(writing.promise);
		await r.refresh();
		expect(read).not.toHaveBeenCalled();
		writing.resolve();
		await tracked;
	});

	test('読めない・形の崩れた値・まだ読み込んでいない間は何もしない', async () => {
		const apply = vi.fn();
		await hataskSettingsRefresher({ read: async () => { throw new Error('offline'); }, apply, canRefresh: () => true }).refresh();
		await hataskSettingsRefresher({ read: async () => [1], apply, canRefresh: () => true }).refresh();
		await hataskSettingsRefresher({ read: async () => null, apply, canRefresh: () => true }).refresh();
		const read = vi.fn(async () => ({}));
		await hataskSettingsRefresher({ read, apply, canRefresh: () => false }).refresh();
		expect(apply).not.toHaveBeenCalled();
		expect(read).not.toHaveBeenCalled();
	});

	test('書くのに失敗しても、数え終える', async () => {
		const apply = vi.fn();
		const r = hataskSettingsRefresher({ read: async () => ({ a: 1 }), apply, canRefresh: () => true });
		await expect(r.track(Promise.reject(new Error('x')))).rejects.toThrow('x');
		await r.refresh();
		expect(apply).toHaveBeenCalledWith({ a: 1 });
	});

	test('Hatask のページは、戻ったときに読み直し、settings を書くときは数える', () => {
		const source = readFileSync(resolve('src/pages/hatask.vue'), 'utf8');
		const activated = source.slice(source.indexOf('onActivated(() => {'), source.indexOf('onActivated(() => {') + 200);
		expect(activated).toContain('settingsRefresher.refresh()');
		expect(source).toContain("key === 'settings' ? settingsRefresher.track(writing) : writing");
	});
});
