/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
	stored: undefined as unknown,
	writes: [] as unknown[],
	popupEvents: [] as Array<Record<string, (...args: unknown[]) => void>>,
	popupProps: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/os.js', async () => {
	const { ref: vueRef } = await import('vue');
	return {
		popups: vueRef([]),
		popup: vi.fn((_component: unknown, props: Record<string, unknown>, events: Record<string, (...args: unknown[]) => void>) => {
			fixture.popupProps.push(props);
			fixture.popupEvents.push(events);
			return { dispose: vi.fn() };
		}),
	};
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: vi.fn(async (endpoint: string, params: Record<string, unknown>) => {
		if (endpoint === 'i/registry/set') { fixture.writes.push(params.value); fixture.stored = params.value; return undefined; }
		if (params.key === 'look') return { theme: 'koke', chosenAt: '' };
		if (fixture.stored === undefined) throw Object.assign(new Error('missing'), { code: 'NO_SUCH_KEY' });
		return fixture.stored;
	}),
}));

const DAY = 86_400_000;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	vi.setSystemTime(new Date(2026, 10, 26, 12));
	fixture.stored = undefined;
	fixture.writes = [];
	fixture.popupEvents = [];
	fixture.popupProps = [];
	const { resetHataskExportReminderSession } = await import('@/utility/hatask-export-reminder-show.js');
	resetHataskExportReminderSession();
});
afterEach(() => { vi.useRealTimers(); });

async function run(stillHome: () => boolean = () => true) {
	const { maybeShowHataskExportReminder } = await import('@/utility/hatask-export-reminder-show.js');
	const openExport = vi.fn();
	const done = maybeShowHataskExportReminder({ stillHome, openExport });
	await vi.advanceTimersByTimeAsync(1300);
	await done;
	await vi.advanceTimersByTimeAsync(0);
	return { openExport };
}

// 旗鯖fork(2026-11-26 キャンバス HataskExportReminder*)
describe('Hatask のホームで書き出しのお知らせを出す', () => {
	test('はじめての人には出さず、「使いはじめ」だけ残す', async () => {
		await run();
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toEqual([expect.objectContaining({ firstSeenAt: new Date(2026, 10, 26, 12).toISOString(), lastExportAt: null })]);
	});

	test('30日たっていれば、その日の印を残してテーマの色で出す。「書き出す」は閉じてから設定の書き出しを開く', async () => {
		fixture.stored = { firstSeenAt: new Date(Date.now() - 31 * DAY).toISOString() };
		const { openExport } = await run();
		expect(fixture.popupEvents).toHaveLength(1);
		expect(fixture.popupProps[0]).toEqual(expect.objectContaining({ theme: 'koke', lastExportAt: null }));
		expect(fixture.writes[0]).toEqual(expect.objectContaining({ lastShownOn: '2026-11-26' }));
		fixture.popupEvents[0].choose('export');
		expect(openExport).not.toHaveBeenCalled();
		fixture.popupEvents[0].closed();
		expect(openExport).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(0);
		expect(fixture.stored).toEqual(expect.objectContaining({ snoozeUntil: new Date(Date.now() + 7 * DAY).toISOString() }));
	});

	test('同じ日に2回は判定しない。ホームを離れていたら出さず、もう一度ホームを開いたら判定し直す', async () => {
		fixture.stored = { firstSeenAt: new Date(Date.now() - 31 * DAY).toISOString() };
		await run(() => false);
		expect(fixture.popupEvents).toHaveLength(0);
		await run();
		expect(fixture.popupEvents).toHaveLength(1);
		await run();
		expect(fixture.popupEvents).toHaveLength(1);
	});
});
