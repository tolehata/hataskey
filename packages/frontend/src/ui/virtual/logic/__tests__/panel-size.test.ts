/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 写しのページの板の大きさと倍率（モックの snap-layout.js の返す値と同じ）を、枝ごとに確かめる。
import { describe, expect, test } from 'vitest';
import { panelSize } from '../panel-size.js';

describe('panelSize', () => {
	test('ホームの横長は PC の箱を 1 倍で出す', () => {
		expect(panelSize({ page: 'home', portrait: false })).toEqual({ variant: 'pc', box: [1000, 820], scale: 1 });
	});
	test('ホームの縦長はスマホの箱を 2 倍で出す', () => {
		expect(panelSize({ page: 'home', portrait: true })).toEqual({ variant: 'sp', box: [760, 1380], scale: 2 });
	});
	test('タイムラインの横長は 0.8 倍', () => {
		expect(panelSize({ page: 'timeline', portrait: false })).toEqual({ variant: 'pc', box: [1000, 820], scale: 0.8 });
	});
	test('タイムラインの縦長は 1.6 倍', () => {
		expect(panelSize({ page: 'timeline', portrait: true })).toEqual({ variant: 'sp', box: [760, 1380], scale: 1.6 });
	});
	test('お気に入りの横長は縦に細い箱を 1.1 倍で出す', () => {
		expect(panelSize({ page: 'favorites', portrait: false })).toEqual({ variant: 'sp', box: [440, 900], scale: 1.1 });
	});
	test('お気に入りの縦長はほかのページと同じ', () => {
		expect(panelSize({ page: 'favorites', portrait: true })).toEqual({ variant: 'sp', box: [760, 1380], scale: 2 });
	});
});
