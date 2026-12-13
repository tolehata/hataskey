/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
const fixtures = vi.hoisted(() => ({ consent: true, run: vi.fn() }));
// composer.ts は runtime.js 経由で画面の部品まで読むので、純粋な関数だけ試すために切り離す。
vi.mock('./runtime.js', () => ({ concrntState: { settings: { profile: 'main' }, revision: 0 }, loadConcrntListSelection: vi.fn(), runConcrntAction: fixtures.run, saveConcrntListSelection: vi.fn() }));
vi.mock('./consent.js', () => ({ hasConcrntConsent: () => fixtures.consent }));

import { concrntListState, concrntPinState, concrntSelectedList, concrntVisiblePins, refreshConcrntPins, saveConcrntPins } from './composer.js';
import type { ConcrntList } from './types.js';

const pin = (uri: string) => ({ uri, defaultPostHome: false, defaultPostTimelines: [] as string[] });
const list = (uri: string) => ({ uri, name: uri, timelines: [], communities: [], pinned: true }) as unknown as ConcrntList;

describe('concrntVisiblePins', () => {
	test('リストが消えたピンは飛ばし、ピンの順を保つ', () => {
		const pins = [pin('c'), pin('gone'), pin('a')];
		expect(concrntVisiblePins(pins, [list('a'), list('b'), list('c')]).map(item => item.uri)).toEqual(['c', 'a']);
	});

	test('入力を書き換えない。ピンもリストも 0 件なら空', () => {
		const pins = [pin('a'), pin('x')];
		const lists = [list('a')];
		const snapshot = structuredClone({ pins, lists });
		concrntVisiblePins(pins, lists);
		expect({ pins, lists }).toEqual(snapshot);
		expect(concrntVisiblePins([], lists)).toEqual([]);
		expect(concrntVisiblePins(pins, [])).toEqual([]);
	});
});

describe('ピンの読み書きの入口', () => {
	test('同意が無い間は、ピンを読まず書かない（コンカレのサーバーに何も送らない）', async () => {
		fixtures.consent = false;
		fixtures.run.mockReset();
		await expect(refreshConcrntPins()).resolves.toBe(false);
		await expect(saveConcrntPins(current => [...current, { uri: 'x', defaultPostHome: true, defaultPostTimelines: [] }])).resolves.toBeNull();
		expect(fixtures.run).not.toHaveBeenCalled();
		expect(concrntPinState.items).toEqual([]);
	});

	test('同意があれば runConcrntAction を通して、いまのプロフィールのピンを読む', async () => {
		fixtures.consent = true;
		const pins = [{ uri: 'a', defaultPostHome: true, defaultPostTimelines: [] }];
		const client = { getPinnedLists: vi.fn(async () => pins) };
		fixtures.run.mockReset().mockImplementation(async (action: (c: typeof client) => Promise<unknown>) => action(client));
		await expect(refreshConcrntPins()).resolves.toBe(true);
		expect(client.getPinnedLists).toHaveBeenCalledWith('main');
		expect(concrntPinState.items).toEqual(pins);
		expect(concrntPinState.ready).toBe(true);
	});
});

describe('選んでいるリスト', () => {
	test('リストを選んでいない（ホーム）ときは、ピンがあってもどのリストも選ばない', () => {
		concrntListState.items = [list('a'), list('b')];
		concrntListState.uri = '';
		expect(concrntSelectedList.value).toBeUndefined();
		concrntListState.uri = 'b';
		expect(concrntSelectedList.value?.uri).toBe('b');
		concrntListState.uri = '';
		concrntListState.items = [];
	});
});
