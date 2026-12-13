/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
// composer.ts は runtime.js 経由で画面の部品まで読むので、純粋な関数だけ試すために切り離す。
vi.mock('./runtime.js', () => ({ concrntState: { settings: {}, revision: 0 }, loadConcrntListSelection: vi.fn(), runConcrntAction: vi.fn(), saveConcrntListSelection: vi.fn() }));

import { concrntVisiblePins } from './composer.js';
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
