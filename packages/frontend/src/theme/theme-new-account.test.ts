/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
	me: { id: 'u1', createdAt: '2027-01-10T00:00:00.000Z' } as { id: string; createdAt: string } | null,
	prefs: { lightTheme: null as unknown, darkTheme: null as unknown },
	moved: { value: false },
	publishedAt: '2027-01-01T00:00:00.000Z' as string | null,
	write: vi.fn(async () => {}),
}));
vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: state.prefs } }));
vi.mock('./theme-moved.js', () => ({ themeMoved: state.moved, writeThemeMoved: state.write }));
vi.mock('./theme-move-version.js', () => ({ get HATASKEY_THEME_PUBLISHED_AT() { return state.publishedAt; } }));

import { markNewAccountMoved, startsOnHataskeyTheme } from './theme-new-account.js';

const AT = '2027-01-01T00:00:00.000Z';
const none = { lightTheme: null, darkTheme: null };

describe('公開日より後に作ったアカウントは、Hataskey のテーマから始める', () => {
	test('公開日が決まっていなければ偽', () => {
		expect(startsOnHataskeyTheme('2027-02-01T00:00:00.000Z', none, false, null)).toBe(false);
	});

	test('公開日より前に作ったアカウントは偽。公開日ちょうどからは真', () => {
		expect(startsOnHataskeyTheme('2026-12-31T23:59:59.000Z', none, false, AT)).toBe(false);
		expect(startsOnHataskeyTheme(AT, none, false, AT)).toBe(true);
		expect(startsOnHataskeyTheme('2027-02-01T00:00:00.000Z', none, false, AT)).toBe(true);
	});

	test('テーマを選んである・印がある・日時が読めないときは偽', () => {
		const later = '2027-02-01T00:00:00.000Z';
		expect(startsOnHataskeyTheme(later, { lightTheme: { id: 'x' }, darkTheme: null }, false, AT)).toBe(false);
		expect(startsOnHataskeyTheme(later, { lightTheme: null, darkTheme: { id: 'x' } }, false, AT)).toBe(false);
		expect(startsOnHataskeyTheme(later, none, true, AT)).toBe(false);
		expect(startsOnHataskeyTheme('nope', none, false, AT)).toBe(false);
	});
});

describe('起動のときに印を書く', () => {
	beforeEach(() => {
		state.me = { id: 'u1', createdAt: '2027-01-10T00:00:00.000Z' };
		state.prefs.lightTheme = null;
		state.prefs.darkTheme = null;
		state.moved.value = false;
		state.publishedAt = AT;
		state.write.mockReset();
		state.write.mockResolvedValue(undefined);
	});

	test('当てはまれば、引き継いだ印だけを書く', async () => {
		await expect(markNewAccountMoved(new Date('2027-01-10T01:00:00.000Z'))).resolves.toBe(true);
		expect(state.write).toHaveBeenCalledWith({ version: 1, at: '2027-01-10T01:00:00.000Z' });
	});

	test('当てはまらなければ書かない', async () => {
		state.publishedAt = null;
		await expect(markNewAccountMoved()).resolves.toBe(false);
		state.publishedAt = AT;
		state.me = null;
		await expect(markNewAccountMoved()).resolves.toBe(false);
		expect(state.write).not.toHaveBeenCalled();
	});

	test('書けなければ、何も変えずに次の起動でやり直す', async () => {
		state.write.mockRejectedValueOnce(new Error('offline'));
		await expect(markNewAccountMoved()).resolves.toBe(false);
		await expect(markNewAccountMoved()).resolves.toBe(true);
		expect(state.write).toHaveBeenCalledTimes(2);
	});
});

test('起動では、registry の印を読んでから書く', () => {
	const boot = readFileSync(resolve(process.cwd(), 'src/boot/common.ts'), 'utf8');
	expect(boot).toContain('void refreshThemeMoved().then(() => markNewAccountMoved());');
	expect(boot).toContain('void runStartupThemeFlow({ fetchInstanceMetaPromise, applyThemeNow, isSafeMode });');
});
