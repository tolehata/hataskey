/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-26 キャンバス HataskExportReminderPC / Mobile・版 191): しばらく書き出していない人への「データを書き出しませんか？」。
// 出す相手：最後の書き出しから30日以上たった人（まだ一度も書き出していない人は、使いはじめて30日たってから）。
// 出すとき：Hatask のホームを開いたとき、1日に1回まで。「あとで」は7日後、書き出すと30日後、「定期的なお知らせをやめる」で出さない。
// 記録はアカウントごと（registry の Hatask の場所）。ほかの端末で書き出しても、こちらでは出ない。

import { hataNoticeDayKey } from '@/utility/hata-notice.js';
import { i18n } from '@/i18n.js';
const exportItemsCopy = i18n.ts._hata._hatask._exportItems;

/** misskeyApi をそのまま渡せる形（読む・書くの2つだけ）。犬の隠しゲーム（hatask-dog-game.ts）の自己ベストでも使う */
export type RegistryApi = {
	(endpoint: 'i/registry/get', params: { scope: string[]; key: string }): Promise<unknown>;
	(endpoint: 'i/registry/set', params: { scope: string[]; key: string; value: unknown }): Promise<unknown>;
};

export const HATASK_EXPORT_REMINDER_SCOPE = ['client', 'hatask'];
export const HATASK_EXPORT_REMINDER_KEY = 'exportReminder';
export const HATASK_EXPORT_INTERVAL_DAYS = 30;
export const HATASK_EXPORT_LATER_DAYS = 7;
/** Hatask の設定の書き出しに入っているもの（予定と ToDo の書き出し・記録の書き出し） */
export const HATASK_EXPORT_ITEMS = ['ToDo', exportItemsCopy.events, exportItemsCopy.templates, exportItemsCopy.mood, exportItemsCopy.meals, exportItemsCopy.flowers] as const;

export type HataskExportChoice = 'export' | 'later' | 'off';
export type HataskExportReminderState = {
	/** はじめてお知らせの判定をした時（＝「使いはじめ」の目安） */
	firstSeenAt: string;
	lastExportAt: string | null;
	snoozeUntil: string | null;
	off: boolean;
	/** 最後にお知らせを出した日（端末の日付）。1日に1回まで */
	lastShownOn: string | null;
};

const DAY_MS = 86_400_000;
const instant = (value: unknown): string | null => typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

export function freshHataskExportReminder(now: Date): HataskExportReminderState {
	return { firstSeenAt: now.toISOString(), lastExportAt: null, snoozeUntil: null, off: false, lastShownOn: null };
}

export function normalizeHataskExportReminder(value: unknown): HataskExportReminderState | null {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) return null;
	const raw = value as Record<string, unknown>;
	const firstSeenAt = instant(raw.firstSeenAt);
	if (firstSeenAt == null) return null;
	return {
		firstSeenAt,
		lastExportAt: instant(raw.lastExportAt),
		snoozeUntil: instant(raw.snoozeUntil),
		off: raw.off === true,
		lastShownOn: typeof raw.lastShownOn === 'string' ? raw.lastShownOn : null,
	};
}

export function hataskExportReminderDue(state: HataskExportReminderState, now: Date): boolean {
	if (state.off) return false;
	if (state.lastShownOn === hataNoticeDayKey(now)) return false;
	if (state.snoozeUntil != null && now.getTime() < Date.parse(state.snoozeUntil)) return false;
	return now.getTime() - Date.parse(state.lastExportAt ?? state.firstSeenAt) >= HATASK_EXPORT_INTERVAL_DAYS * DAY_MS;
}

export function hataskExportDaysSince(at: string, now: Date): number {
	return Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / DAY_MS));
}

/**
 * 選んだボタンのあと。「書き出す」は設定の書き出しを開くだけなので、書き出さずに閉じたときのために7日後にもう一度。
 * 実際に書き出すと markHataskExported が30日の数え直しにする。
 */
export function hataskExportAfterChoice(state: HataskExportReminderState, choice: HataskExportChoice, now: Date): HataskExportReminderState {
	if (choice === 'off') return { ...state, off: true };
	return { ...state, snoozeUntil: new Date(now.getTime() + HATASK_EXPORT_LATER_DAYS * DAY_MS).toISOString() };
}

/** 読めた値・まだ無い（null）。⚠️通信の失敗はそのまま投げる（既定値で上書きしない）。 */
async function readHataskExportReminder(api: RegistryApi): Promise<HataskExportReminderState | null> {
	try {
		return normalizeHataskExportReminder(await api('i/registry/get', { scope: HATASK_EXPORT_REMINDER_SCOPE, key: HATASK_EXPORT_REMINDER_KEY }));
	} catch (error) {
		if ((error as { code?: string } | null)?.code === 'NO_SUCH_KEY') return null;
		throw error;
	}
}

export async function saveHataskExportReminder(api: RegistryApi, state: HataskExportReminderState): Promise<void> {
	await api('i/registry/set', { scope: HATASK_EXPORT_REMINDER_SCOPE, key: HATASK_EXPORT_REMINDER_KEY, value: state });
}

/** ホームでの判定用。まだ無ければ「使いはじめ」を今として作る。 */
export async function loadHataskExportReminder(api: RegistryApi, now: Date): Promise<HataskExportReminderState> {
	const state = await readHataskExportReminder(api);
	if (state != null) return state;
	const fresh = freshHataskExportReminder(now);
	await saveHataskExportReminder(api, fresh);
	return fresh;
}

/** 書き出しが済んだ印（Hatask の設定の書き出しから）。次は30日後。 */
export async function markHataskExported(api: RegistryApi, now: Date = new Date()): Promise<void> {
	const state = await readHataskExportReminder(api) ?? freshHataskExportReminder(now);
	await saveHataskExportReminder(api, { ...state, lastExportAt: now.toISOString(), snoozeUntil: null });
}

export async function readHataskExportReminderOff(api: RegistryApi): Promise<boolean> {
	return (await readHataskExportReminder(api))?.off === true;
}

/** Hatask の設定の「書き出しの定期的なお知らせ」 */
export async function setHataskExportReminderOff(api: RegistryApi, off: boolean, now: Date = new Date()): Promise<void> {
	const state = await readHataskExportReminder(api) ?? freshHataskExportReminder(now);
	await saveHataskExportReminder(api, { ...state, off });
}
