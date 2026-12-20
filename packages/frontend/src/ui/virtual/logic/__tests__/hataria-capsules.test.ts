/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { arrivalMode, createArrivalWaves, switchPhase } from '../hataria-capsules.js';

describe('HATARIA の投稿投影', () => {
	test('切り替えは600ms、4件以上の新着は控えめに', () => {
		expect([0, 100, 250, 400, 600].map(switchPhase)).toEqual(['fade', 'split', 'align', 'form', 'done']);
		expect([1, 2, 3, 4].map(arrivalMode)).toEqual(['single', 'stagger', 'stagger', 'quiet']);
	});

	test('先頭を待たせず、先頭の表示後も直近500msの件数で同じ波の強さを決める', () => {
		const waves = createArrivalWaves();
		waves.accept('a', 0);
		expect(waves.take('a')).toBe('single');
		waves.accept('b', 50);
		waves.accept('c', 100);
		waves.accept('d', 500);
		expect(waves.take('b')).toBe('quiet');
		expect(waves.take('c')).toBe('quiet');
		expect(waves.take('d')).toBe('quiet');
		waves.accept('e', 1001);
		expect(waves.take('e')).toBe('single');
	});

	test('重複では強めず、待ち列を消したら次の波へ引き継がない', () => {
		const waves = createArrivalWaves();
		waves.accept('a', 0);
		waves.accept('a', 20);
		waves.accept('b', 40);
		waves.accept('c', 60);
		expect(waves.take('c')).toBe('stagger');
		waves.clear();
		waves.accept('d', 70);
		expect(waves.take('d')).toBe('single');
	});

	test('待ち列からあふれた古い投稿の強さを持ち続けない', () => {
		const waves = createArrivalWaves();
		for (let i = 0; i < 1000; i++) waves.accept(String(i), i);
		expect(waves.take('0')).toBe('single');
		expect(waves.take('999')).toBe('quiet');
	});
});
