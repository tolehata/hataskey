/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import {
	HATASK_EXPORT_REMINDER_KEY,
	freshHataskExportReminder,
	hataskExportAfterChoice,
	hataskExportDaysSince,
	hataskExportReminderDue,
	loadHataskExportReminder,
	markHataskExported,
	normalizeHataskExportReminder,
	readHataskExportReminderOff,
	setHataskExportReminderOff,
} from '@/utility/hatask-export-reminder.js';

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.UTC(2026, 9, 1, 3) + days * DAY);

function registry(initial?: unknown, readError?: unknown) {
	let value = initial;
	const writes: unknown[] = [];
	const api = vi.fn(async (endpoint: string, params: Record<string, unknown>) => {
		if (endpoint === 'i/registry/get') {
			if (readError) throw readError;
			if (value === undefined) throw Object.assign(new Error('missing'), { code: 'NO_SUCH_KEY' });
			return value;
		}
		writes.push(params.value);
		value = params.value;
		return undefined;
	});
	return { api, writes, get value() { return value; } };
}

// 旗鯖fork(2026-11-26 キャンバス HataskExportReminder*): しばらく書き出していない人へのお知らせ
describe('Hatask の書き出しのお知らせの判定', () => {
	test('最後の書き出しから30日で出す。まだ一度も書き出していない人は使いはじめから30日', () => {
		const exported = { ...freshHataskExportReminder(at(0)), lastExportAt: at(10).toISOString() };
		expect(hataskExportReminderDue(exported, at(39))).toBe(false);
		expect(hataskExportReminderDue(exported, at(40))).toBe(true);
		const never = freshHataskExportReminder(at(0));
		expect(hataskExportReminderDue(never, new Date(at(30).getTime() - 1))).toBe(false);
		expect(hataskExportReminderDue(never, at(30))).toBe(true);
	});

	test('1日に1回まで・「あとで」の間・「やめる」のあとは出さない', () => {
		const due = freshHataskExportReminder(at(0));
		const now = at(45);
		const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
		expect(hataskExportReminderDue({ ...due, lastShownOn: day }, now)).toBe(false);
		const later = hataskExportAfterChoice(due, 'later', now);
		expect(later.snoozeUntil).toBe(new Date(now.getTime() + 7 * DAY).toISOString());
		expect(hataskExportReminderDue(later, at(51))).toBe(false);
		expect(hataskExportReminderDue(later, at(52))).toBe(true);
		expect(hataskExportReminderDue(hataskExportAfterChoice(due, 'off', now), at(400))).toBe(false);
		// 「書き出す」で設定を開いて書き出さなかったときも7日後にもう一度
		expect(hataskExportAfterChoice(due, 'export', now).snoozeUntil).toBe(later.snoozeUntil);
	});

	test('日数と、壊れた値の扱い', () => {
		expect(hataskExportDaysSince(at(0).toISOString(), at(45))).toBe(45);
		expect(normalizeHataskExportReminder({ moodRemind: true })).toBeNull();
		expect(normalizeHataskExportReminder({ firstSeenAt: 'x' })).toBeNull();
		expect(normalizeHataskExportReminder({ firstSeenAt: at(0).toISOString(), lastExportAt: 'bad', off: 'yes' })).toEqual({ firstSeenAt: at(0).toISOString(), lastExportAt: null, snoozeUntil: null, off: false, lastShownOn: null });
	});
});

describe('Hatask の書き出しのお知らせの記録（registry）', () => {
	test('まだ無ければ「使いはじめ」を今として作る。通信の失敗では作らない', async () => {
		const empty = registry();
		const state = await loadHataskExportReminder(empty.api, at(3));
		expect(state.firstSeenAt).toBe(at(3).toISOString());
		expect(empty.writes).toHaveLength(1);
		expect(empty.api).toHaveBeenCalledWith('i/registry/get', { scope: ['client', 'hatask'], key: HATASK_EXPORT_REMINDER_KEY });

		const offline = registry(undefined, new Error('offline'));
		await expect(loadHataskExportReminder(offline.api, at(3))).rejects.toThrow('offline');
		expect(offline.writes).toHaveLength(0);
	});

	test('書き出したら最後の書き出しを今にして「あとで」を消す。やめる設定は残す', async () => {
		const store = registry({ ...freshHataskExportReminder(at(0)), off: true, snoozeUntil: at(50).toISOString() });
		await markHataskExported(store.api, at(45));
		expect(store.value).toEqual(expect.objectContaining({ lastExportAt: at(45).toISOString(), snoozeUntil: null, off: true, firstSeenAt: at(0).toISOString() }));
	});

	test('設定のスイッチ：読む・戻す', async () => {
		const store = registry({ ...freshHataskExportReminder(at(0)), off: true });
		expect(await readHataskExportReminderOff(store.api)).toBe(true);
		await setHataskExportReminderOff(store.api, false, at(2));
		expect(await readHataskExportReminderOff(store.api)).toBe(false);
		expect(await readHataskExportReminderOff(registry().api)).toBe(false);
	});
});
