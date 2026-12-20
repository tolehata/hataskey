/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { loadBootPrefs, preloadBootFloor } from './boot-floor.js';
import { vStorage } from './prefs.js';

const loaded = vi.hoisted(() => vi.fn());
vi.mock('../scene/study.js', () => {
	loaded(2);
	return {};
});
vi.mock('../scene/hataria/index.js', () => {
	loaded(3);
	return {};
});

const key = 'campfire-mock:prefs';
afterEach(() => {
	vStorage.removeItem(key);
	loaded.mockClear();
});

test('1F、保存値の破損、入室できない 2F のときは別の階のコードを取得しない', async () => {
	for (const raw of ['{}', '{', '{"floor":1}', '{"floor":2}']) {
		vStorage.setItem(key, raw);
		await preloadBootFloor(false);
		expect(loadBootPrefs(false).floor).toBe(1);
	}
	expect(loaded).not.toHaveBeenCalled();
});

test('初回と旧版の庭園は 3F だけを先読みし、保存値を上書きしない', async () => {
	expect(loadBootPrefs(false).floor).toBe(3);
	await preloadBootFloor(false);
	expect(loaded.mock.calls).toEqual([[3]]);
	expect(vStorage.getItem(key)).toBeNull();
	const raw = JSON.stringify({ floor: 1, loungeTheme: 'hataria' });
	vStorage.setItem(key, raw);
	await preloadBootFloor(false);
	expect(loaded.mock.calls).toEqual([[3]]);
	expect(vStorage.getItem(key)).toBe(raw);
	expect(loadBootPrefs(false).floor).toBe(3);
});

test('2F の先読み後も、起動時点の権限と保存値から階を決め直す', async () => {
	vStorage.setItem(key, '{"floor":2}');
	await preloadBootFloor(true);
	expect(loaded.mock.calls).toEqual([[2]]);
	expect(loadBootPrefs(false).floor).toBe(1);
	vStorage.setItem(key, '{"floor":3}');
	expect(loadBootPrefs(false).floor).toBe(3);
});
