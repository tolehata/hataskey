/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask の通知を次に調べる時刻の更新。予定・ToDo・設定の保存と同じトランザクションで呼ぶ。
 */

import type { EntityManager } from 'typeorm';
import {
	getHataskReminderTimeZone,
	getNextHataskEventReminderAt,
	getNextHataskTodoReminderAt,
	isHataskRsvpReminderEnabled,
	isHataskTodoReminderEnabled,
	type HataskRsvpEvent,
} from '@/misc/hatask-reminder.js';
import { findPlannerRows, latestPlannerRow, mergePlannerRows } from '@/server/api/endpoints/hatask/planner/_shared.js';

/** registry に原本がある種類 */
const PLANNER_KINDS = ['event', 'todo'] as const;
export type HataskPlannerReminderKind = typeof PLANNER_KINDS[number];
/** rsvp は、参加と答えた共有予定（原本は hatask_event・hatask_rsvp） */
export type HataskReminderKind = HataskPlannerReminderKind | 'rsvp';

const collections = { event: 'events', todo: 'todos' } as const;

export function getHataskReminderKind(collection: string): HataskPlannerReminderKind | null {
	return PLANNER_KINDS.find(kind => collections[kind] === collection) ?? null;
}

/** 次の通知の時刻。設定がオフなら null */
export function getNextHataskReminderAt(kind: HataskPlannerReminderKind, value: unknown, settings: unknown, after: number): number | null {
	const timeZone = getHataskReminderTimeZone(settings);
	if (kind === 'event') return getNextHataskEventReminderAt(value, timeZone, after);
	return isHataskTodoReminderEnabled(settings) ? getNextHataskTodoReminderAt(value, timeZone, after) : null;
}

/** ロックせずに読む。保存側の planner のロックとは互いに待ち合わない */
export async function readHataskReminderCollection(manager: EntityManager, userId: string, kind: HataskPlannerReminderKind): Promise<unknown> {
	const rows = await findPlannerRows(manager, userId, [collections[kind]]);
	if (rows.length <= 1) return rows[0]?.value;
	try {
		return mergePlannerRows(rows);
	} catch {
		// 形の壊れた項目があると合成できない。読めるものだけでも通知するため、最新の行を使う
		return latestPlannerRow(rows)?.value;
	}
}

export async function readHataskReminderSettings(manager: EntityManager, userId: string): Promise<unknown> {
	const rows: { value: unknown }[] = await manager.query(
		`SELECT value FROM registry_item WHERE "userId" = $1 AND domain IS NULL AND scope = ARRAY['client', 'hatask']::varchar[] AND key = 'settings'
		ORDER BY "updatedAt" DESC, id DESC LIMIT 1`,
		[userId],
	);
	return rows[0]?.value;
}

/**
 * 次に調べる時刻を計算し直す。
 * 届けていない通知（時刻が来たもの・失敗して待っているもの）があれば、処理済みの印を進めずに残す。
 * なければ今までを処理済みとし、過ぎた時刻の通知を後から設定しても届かないようにする。
 */
export async function refreshHataskReminderCursor(
	manager: EntityManager,
	userId: string,
	kind: HataskPlannerReminderKind,
	value: unknown,
	settings: unknown,
): Promise<void> {
	const now = Date.now();
	const next = getNextHataskReminderAt(kind, value, settings, now);
	await manager.query(
		`INSERT INTO hatask_reminder_cursor AS cur ("userId", kind, "nextFireAt", "processedUntil", "failureCount") VALUES ($1, $2, $3, $4, 0)
		ON CONFLICT ("userId", kind) DO UPDATE SET
			"nextFireAt" = CASE WHEN cur."nextFireAt" <= EXCLUDED."processedUntil" OR cur."failureCount" > 0
				THEN LEAST(cur."nextFireAt", EXCLUDED."nextFireAt") ELSE EXCLUDED."nextFireAt" END,
			"processedUntil" = CASE WHEN cur."nextFireAt" <= EXCLUDED."processedUntil" OR cur."failureCount" > 0
				THEN cur."processedUntil" ELSE GREATEST(cur."processedUntil", EXCLUDED."processedUntil") END`,
		[userId, kind, next == null ? null : new Date(next), new Date(now)],
	);
}

/** 予定・ToDo を保存した直後に呼ぶ。ほかの種類の保存では何もしない */
export async function refreshHataskReminderForCollection(manager: EntityManager, userId: string, collection: string, value: unknown): Promise<void> {
	const kind = getHataskReminderKind(collection);
	if (kind == null) return;
	await refreshHataskReminderCursor(manager, userId, kind, value, await readHataskReminderSettings(manager, userId));
}

/** 通知に関わる設定が変わったか */
export function isHataskReminderSettingsChanged(before: unknown, after: unknown): boolean {
	return getHataskReminderTimeZone(before) !== getHataskReminderTimeZone(after) ||
		isHataskTodoReminderEnabled(before) !== isHataskTodoReminderEnabled(after);
}

/** 設定を保存した直後に呼ぶ。予定・ToDo の保存と同時に走らないよう、先に lockHataskReminderCollections を呼ぶこと */
export async function refreshHataskReminderForSettings(manager: EntityManager, userId: string, settings: unknown): Promise<void> {
	for (const kind of PLANNER_KINDS) {
		await refreshHataskReminderCursor(manager, userId, kind, await readHataskReminderCollection(manager, userId, kind), settings);
	}
}

/** planner の保存と同じロック。順番も commit-batch と同じ（events → todos） */
export async function lockHataskReminderCollections(manager: EntityManager, userId: string): Promise<void> {
	for (const kind of PLANNER_KINDS) {
		await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hatask-planner:${userId}:${collections[kind]}`]);
	}
}

// ---- 参加する共有予定 ----

/**
 * 参加と答えた、これからの共有予定。ロックせずに読む。
 * 主催者の削除・凍結、公開範囲、参加確認の終了、ブロック、ミュートは deliverable に入れる。
 */
export async function readHataskRsvpEvents(manager: EntityManager, userId: string, now: number): Promise<HataskRsvpEvent[]> {
	return await manager.query(
		`SELECT ev.id, ev."userId" AS "ownerId", ev.title, ev.emoji, ev.date, ev."timeStart", ev."timeEnd", ev."allDay",
			ev.rsvp AND NOT o."isDeleted" AND NOT o."isSuspended"
			AND (ev.visibility = 'public' OR (ev.visibility = 'specified' AND $1 = ANY(ev."visibleUserIds")))
			AND NOT EXISTS (SELECT 1 FROM blocking b WHERE (b."blockerId" = ev."userId" AND b."blockeeId" = $1) OR (b."blockerId" = $1 AND b."blockeeId" = ev."userId"))
			AND NOT EXISTS (SELECT 1 FROM muting m WHERE m."muterId" = $1 AND m."muteeId" = ev."userId" AND (m."expiresAt" IS NULL OR m."expiresAt" > $3))
			AS deliverable
		FROM hatask_rsvp r JOIN hatask_event ev ON ev.id = r."eventId" JOIN "user" o ON o.id = ev."userId"
		WHERE r."userId" = $1 AND r.status = 'going' AND ev."userId" <> $1 AND ev.date >= $2`,
		// 日付は主催者の地域のもの。どの地域でも取りこぼさないよう、2日前から読む
		[userId, new Date(now - 2 * 86_400_000).toISOString().slice(0, 10), new Date(now)],
	);
}

/** 主催者ごとのタイムゾーン */
export async function readHataskOwnerTimeZones(manager: EntityManager, ownerIds: readonly string[]): Promise<Map<string, string>> {
	if (ownerIds.length === 0) return new Map();
	const rows: { userId: string; value: unknown }[] = await manager.query(
		`SELECT DISTINCT ON ("userId") "userId", value FROM registry_item
		WHERE "userId" = ANY($1::varchar[]) AND domain IS NULL AND scope = ARRAY['client', 'hatask']::varchar[] AND key = 'settings'
		ORDER BY "userId", "updatedAt" DESC, id DESC`,
		[[...new Set(ownerIds)]],
	);
	return new Map(rows.map(row => [row.userId, getHataskReminderTimeZone(row.value)]));
}

/**
 * 次の時刻を worker に計算し直させる。届けていない通知がなければ今までを処理済みとし、
 * 日時の変更や設定の変更で、過ぎた時刻の通知がその場で届かないようにする。
 * 複数の行を、必ず利用者の順にロックする（同時に走る保存どうしのデッドロックを防ぐ）。
 */
export async function touchHataskRsvpCursors(manager: EntityManager, userIds: readonly string[]): Promise<void> {
	if (userIds.length === 0) return;
	await manager.query(
		`INSERT INTO hatask_reminder_cursor AS cur ("userId", kind, "nextFireAt", "processedUntil", "failureCount")
		SELECT id, 'rsvp', $2::timestamptz, $2::timestamptz, 0 FROM unnest($1::varchar[]) AS id ORDER BY id
		ON CONFLICT ("userId", kind) DO UPDATE SET
			"nextFireAt" = LEAST(cur."nextFireAt", EXCLUDED."nextFireAt"),
			"processedUntil" = CASE WHEN cur."nextFireAt" <= EXCLUDED."processedUntil" OR cur."failureCount" > 0
				THEN cur."processedUntil" ELSE GREATEST(cur."processedUntil", EXCLUDED."processedUntil") END`,
		[[...new Set(userIds)], new Date()],
	);
}

async function readParticipants(manager: EntityManager, condition: string, id: string): Promise<string[]> {
	const rows: { userId: string }[] = await manager.query(
		`SELECT DISTINCT r."userId" FROM hatask_rsvp r JOIN hatask_event ev ON ev.id = r."eventId" WHERE r.status = 'going' AND ${condition} = $1`,
		[id],
	);
	return rows.map(row => row.userId);
}

/** 共有予定の日時を変えた直後に呼ぶ */
export async function touchHataskEventParticipants(manager: EntityManager, eventId: string): Promise<void> {
	await touchHataskRsvpCursors(manager, await readParticipants(manager, 'ev.id', eventId));
}

/** 設定を保存した直後に呼ぶ。自分の通知の切り替えと、主催する予定の時刻の基準が対象 */
export async function touchHataskRsvpForSettings(manager: EntityManager, userId: string, before: unknown, after: unknown): Promise<void> {
	const userIds: string[] = [];
	if (isHataskRsvpReminderEnabled(before) !== isHataskRsvpReminderEnabled(after)) {
		const going: unknown[] = await manager.query('SELECT 1 FROM hatask_rsvp WHERE "userId" = $1 AND status = \'going\' LIMIT 1', [userId]);
		if (going.length > 0) userIds.push(userId);
	}
	if (getHataskReminderTimeZone(before) !== getHataskReminderTimeZone(after)) {
		userIds.push(...await readParticipants(manager, 'ev."userId"', userId));
	}
	await touchHataskRsvpCursors(manager, userIds);
}
