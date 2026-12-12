/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap（1 年のふり返り）の数字を集める。SQL は生の行を返すだけにし、
 * まとめは misc/hatask-recap.ts・misc/hatask-recap-title.ts の関数に任せる。
 * 時刻はすべて HATASK_RECAP_TIME_ZONE で切る。全体の数字はローカルの人の合計だけを持ち、だれの数字かは持たない。
 * 気分・食事の中身・ノートの本文は読まない。廃止した機能の表は読まない。
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import {
	HATASK_RECAP_TIME_ZONE,
	HATASK_RECAP_VERSION,
	buildHataskRecapFeatures,
	foldHataskRecapNotes,
	hataskRecapCustomEmojiName,
	hataskRecapDateKey,
	hataskRecapLoginStats,
	hataskRecapRegistryStats,
	hataskRecapTopReactions,
	hataskRecapZonedMidnight,
} from '@/misc/hatask-recap.js';
import type { HataskRecapFeatureKey, HataskRecapGlobal, HataskRecapNoteBucket, HataskRecapPersonal, HataskRecapRange, HataskRecapReactionCount } from '@/misc/hatask-recap.js';
import { selectHataskRecapTitle } from '@/misc/hatask-recap-title.js';
import { HATASK_FLOWER_CATALOG } from '@/misc/hatask-flower-catalog.js';
import type { DataSource } from 'typeorm';

const TZ = HATASK_RECAP_TIME_ZONE;
const REGISTRY_SCOPE = ['client', 'hatask'];
const REGISTRY_KEYS = ['todos', 'events', 'moods', 'meals'];
// 上位を選ぶ前に読むリアクションの種類の数（リモートのカスタム絵文字は SQL で先に外す）
const REACTION_CANDIDATES = 100;
const CATALOG_IDS = new Set(HATASK_FLOWER_CATALOG.map(f => f.id));
// リモートの `:name@host:` を外す（Unicode と `:name:`・`:name@.:` だけを残す）。column はコードで決めた列の名前
const reactionFilter = (column: string) => `(${column} NOT LIKE ':%' OR ${column} ~ '^:[^:@[:space:]]+(@\\.)?:$')`;

// 使った日の出どころ（本人の行だけ）。名前はコードで決めた固定の文字だけで、外からの値は入れない。
const FEATURE_DAY_SOURCES: { key: HataskRecapFeatureKey; table: string; at: string; user: string; where?: string }[] = [
	{ key: 'cal', table: 'hatask_rsvp', at: 'respondedAt', user: 'userId' },
	{ key: 'hatady', table: 'hatady_log', at: 'studiedAt', user: 'userId', where: `"kind" <> 'cooking'` },
	{ key: 'hatady', table: 'hatady_book', at: 'finishedAt', user: 'userId' },
	{ key: 'garden', table: 'hatask_flower', at: 'harvestedAt', user: 'userId' },
	{ key: 'garden', table: 'hatask_flower_request', at: 'createdAt', user: 'userId' },
	{ key: 'recipe', table: 'hatask_recipe', at: 'createdAt', user: 'userId' },
	{ key: 'recipe', table: 'hatask_cooking_record', at: 'cookedAt', user: 'userId' },
	{ key: 'hatafeed', table: 'feedback_issue', at: 'createdAt', user: 'createdById' },
	{ key: 'hatafeed', table: 'feedback_comment', at: 'createdAt', user: 'userId' },
	{ key: 'hatafeed', table: 'feedback_agree', at: 'createdAt', user: 'userId' },
	{ key: 'hatafeed', table: 'feedback_emoji_request', at: 'createdAt', user: 'requestedById' },
];
// hatask_drop_ledger の day（各自の時間帯の YYYY-MM-DD）から数える機能
const LEDGER_FEATURES: Partial<Record<string, HataskRecapFeatureKey>> = { todo: 'todo', hatady: 'hatady' };

const n = (value: unknown): number => {
	const v = Number(value);
	return Number.isFinite(v) ? v : 0;
};

type Row = Record<string, unknown>;

@Injectable()
export class HataskRecapStatsService {
	constructor(
		@Inject(DI.db) private db: DataSource,
		private idService: IdService,
	) {}

	private async query(sql: string, params: unknown[]): Promise<Row[]> {
		return await this.db.query(sql, params) as Row[];
	}

	/** charts の date（UTC の 1 時間の頭、秒）の範囲。作った時刻の時間の行は入れる。 */
	private chartRange(range: HataskRecapRange): [number, number] {
		return [Math.ceil(range.start.getTime() / 1000), Math.ceil(range.end.getTime() / 1000)];
	}

	private idRange(range: HataskRecapRange): [string, string] {
		return [this.idService.gen(range.start.getTime()), this.idService.gen(range.end.getTime())];
	}

	/**
	 * ノート・リノート・返信を 1 時間ごとに読む。charts の diffs は「増えた数」ではなく、消すと減る増減の差なので、
	 * 前の年のノートを消しただけの時間が負にならないよう、1 時間ごとに 0 で下から抑える（同じ時間のうちに取り消したリノートは見分けられない）。
	 * 引用（renoteId のあるノート）は charts の決まりどおりリノートに入る。
	 */
	private async noteBuckets(range: HataskRecapRange, userId: string | null): Promise<HataskRecapNoteBucket[]> {
		const [from, to] = this.chartRange(range);
		const [table, inc, renote, reply, where, params] = userId === null
			? ['__chart__notes', '___local_inc', '___local_diffs_renote', '___local_diffs_reply', '', [from, to, TZ]]
			: ['__chart__per_user_notes', '___inc', '___diffs_renote', '___diffs_reply', ' AND "group" = $4', [from, to, TZ, userId]];
		const rows = await this.query(`
			SELECT EXTRACT(MONTH FROM to_timestamp(date) AT TIME ZONE $3)::int AS month,
				EXTRACT(HOUR FROM to_timestamp(date) AT TIME ZONE $3)::int AS hour,
				EXTRACT(ISODOW FROM to_timestamp(date) AT TIME ZONE $3)::int AS "isoDow",
				SUM(GREATEST("${inc}"::int - GREATEST("${renote}"::int, 0), 0))::bigint AS notes,
				SUM(GREATEST("${renote}"::int, 0))::bigint AS renotes,
				SUM(GREATEST("${reply}"::int, 0))::bigint AS replies
			FROM "${table}"
			WHERE date >= $1 AND date < $2${where}
			GROUP BY 1, 2, 3`, params);
		return rows.map(r => ({ month: n(r.month), hour: n(r.hour), isoDow: n(r.isoDow), notes: n(r.notes), renotes: n(r.renotes), replies: n(r.replies) }));
	}

	private async localEmojiNames(rows: readonly HataskRecapReactionCount[]): Promise<Set<string>> {
		const names = [...new Set(rows.map(r => hataskRecapCustomEmojiName(r.reaction)).filter((v): v is string => v !== null))];
		if (names.length === 0) return new Set();
		const found = await this.query('SELECT name FROM emoji WHERE host IS NULL AND name = ANY($1::varchar[])', [names]);
		return new Set(found.map(r => String(r.name)));
	}

	private async activePeak(range: HataskRecapRange): Promise<HataskRecapGlobal['activePeak']> {
		const [from, to] = this.chartRange(range);
		const empty = { count: 0, at: null, hours: Array(24).fill(0) };
		const [peak] = await this.query(`SELECT date, "___read" AS count FROM "__chart__active_users" WHERE date >= $1 AND date < $2 AND "___read" > 0 ORDER BY "___read" DESC, date ASC LIMIT 1`, [from, to]);
		if (!peak) return empty;
		const at = new Date(n(peak.date) * 1000);
		const dayStart = hataskRecapZonedMidnight(hataskRecapDateKey(at, TZ), TZ);
		const nextDay = hataskRecapZonedMidnight(hataskRecapDateKey(new Date(dayStart.getTime() + 36 * 60 * 60 * 1000), TZ), TZ);
		const rows = await this.query(`
			SELECT EXTRACT(HOUR FROM to_timestamp(date) AT TIME ZONE $3)::int AS hour, "___read" AS count
			FROM "__chart__active_users" WHERE date >= $1 AND date < $2`, [Math.ceil(dayStart.getTime() / 1000), Math.min(to, Math.ceil(nextDay.getTime() / 1000)), TZ]);
		const hours = Array(24).fill(0);
		for (const r of rows) {
			const h = n(r.hour);
			if (h >= 0 && h < 24) hours[h] = Math.max(hours[h], n(r.count));
		}
		return { count: n(peak.count), at: at.toISOString(), hours };
	}

	public async collectGlobal(year: number, range: HataskRecapRange, now: Date): Promise<HataskRecapGlobal> {
		const [idFrom, idTo] = this.idRange(range);
		const t = [range.start, range.end];
		const [buckets, activePeak, reactionRows, [utage], [harvested], [drops], [bloomed], [newcomers]] = await Promise.all([
			this.noteBuckets(range, null),
			this.activePeak(range),
			this.query(`
				SELECT r.reaction, COUNT(*)::bigint AS count
				FROM note_reaction r JOIN "user" u ON u.id = r."userId" AND u.host IS NULL
				WHERE r.id >= $1 AND r.id < $2 AND ${reactionFilter('r.reaction')}
				GROUP BY r.reaction ORDER BY COUNT(*) DESC, r.reaction ASC LIMIT ${REACTION_CANDIDATES}`, [idFrom, idTo]),
			this.query(`SELECT COUNT(*) FILTER (WHERE status = 'succeeded')::int AS succeeded, COUNT(*) FILTER (WHERE status = 'failed')::int AS failed FROM utage_session WHERE "resolvedAt" >= $1 AND "resolvedAt" < $2`, t),
			this.query('SELECT COUNT(*)::int AS n FROM hatask_flower WHERE "harvestedAt" >= $1 AND "harvestedAt" < $2', t),
			this.query('SELECT COUNT(*)::int AS n FROM hatask_flower_request WHERE "createdAt" >= $1 AND "createdAt" < $2', t),
			this.query('SELECT COUNT(*)::int AS n FROM hatask_flower_festival WHERE "bloomedAt" >= $1 AND "bloomedAt" < $2', t),
			this.query(`
				SELECT COUNT(*)::int AS n FROM "user" u
				WHERE u.host IS NULL AND u."isDeleted" = false AND u."isBot" = false AND u.id >= $1 AND u.id < $2
					AND NOT EXISTS (SELECT 1 FROM system_account s WHERE s."userId" = u.id)`, [idFrom, idTo]),
		]);
		const reactions = reactionRows.map(r => ({ reaction: String(r.reaction), count: n(r.count) }));
		const notes = foldHataskRecapNotes(buckets);
		return {
			version: HATASK_RECAP_VERSION,
			year,
			computedAt: now.toISOString(),
			until: range.end.toISOString(),
			notes: { total: notes.total, months: notes.months, hours: notes.hours },
			activePeak,
			reactions: hataskRecapTopReactions(reactions, await this.localEmojiNames(reactions), 3),
			utage: { succeeded: n(utage?.succeeded), failed: n(utage?.failed) },
			flowers: { harvested: n(harvested?.n), drops: n(drops?.n), festivalsBloomed: n(bloomed?.n) },
			newcomers: n(newcomers?.n),
		};
	}

	private async featureDays(userId: string, range: HataskRecapRange): Promise<Map<HataskRecapFeatureKey, string[]>> {
		const parts = FEATURE_DAY_SOURCES.map(s => `
			SELECT '${s.key}' AS key, to_char("${s.at}" AT TIME ZONE $4, 'YYYY-MM-DD') AS day FROM "${s.table}"
			WHERE "${s.user}" = $1 AND "${s.at}" >= $2 AND "${s.at}" < $3${s.where ? ` AND ${s.where}` : ''}`);
		const rows = await this.query(`SELECT DISTINCT key, day FROM (${parts.join(' UNION ALL ')}) t`, [userId, range.start, range.end, TZ]);
		const days = new Map<HataskRecapFeatureKey, string[]>();
		for (const r of rows) {
			const key = r.key as HataskRecapFeatureKey;
			days.set(key, [...(days.get(key) ?? []), String(r.day)]);
		}
		return days;
	}

	public async collectPersonal(userId: string, year: number, range: HataskRecapRange): Promise<HataskRecapPersonal> {
		const [idFrom, idTo] = this.idRange(range);
		const [from, to] = this.chartRange(range);
		const t = [userId, range.start, range.end];
		const firstDay = hataskRecapDateKey(range.start, TZ);
		const lastDay = hataskRecapDateKey(new Date(Math.max(range.start.getTime(), range.end.getTime() - 1)), TZ);
		const [buckets, reactionRows, [received], [utage], registryRows, ledgerRows, featureDays, [flowers], harvestRows, [drops], [profile], [hatady], [books], [issues], [emoji]] = await Promise.all([
			this.noteBuckets(range, userId),
			this.query(`SELECT reaction, COUNT(*)::bigint AS count FROM note_reaction WHERE "userId" = $1 AND id >= $2 AND id < $3 GROUP BY reaction`, [userId, idFrom, idTo]),
			this.query(`SELECT COALESCE(SUM("___local_count"::int + "___remote_count"::int), 0)::bigint AS n FROM "__chart__per_user_reaction" WHERE "group" = $1 AND date >= $2 AND date < $3`, [userId, from, to]),
			this.query(`
				SELECT COUNT(*) FILTER (WHERE "userId" = $1 AND status = 'succeeded')::int AS succeeded,
					COUNT(*) FILTER (WHERE "userId" = $1 AND status = 'failed')::int AS failed,
					COUNT(*) FILTER (WHERE "interruptedByUserId" = $1 AND status = 'failed')::int AS blocked
				FROM utage_session WHERE ("userId" = $1 OR "interruptedByUserId" = $1) AND "resolvedAt" >= $2 AND "resolvedAt" < $3`, t),
			this.query(`SELECT key, value FROM registry_item WHERE "userId" = $1 AND domain IS NULL AND scope = $2::varchar[] AND key = ANY($3::varchar[]) ORDER BY "updatedAt" ASC, id ASC`, [userId, REGISTRY_SCOPE, REGISTRY_KEYS]),
			this.query(`SELECT DISTINCT source, day FROM hatask_drop_ledger WHERE "userId" = $1 AND source = ANY($2::varchar[]) AND day >= $3 AND day <= $4`, [userId, Object.keys(LEDGER_FEATURES), firstDay, lastDay]),
			this.featureDays(userId, range),
			this.query('SELECT COUNT(*)::int AS n FROM hatask_flower WHERE "userId" = $1 AND "harvestedAt" >= $2 AND "harvestedAt" < $3', t),
			this.query(`SELECT "speciesId", entry->>'harvestedAt' AS "harvestedAt" FROM hatask_flower_harvest WHERE "userId" = $1`, [userId]),
			this.query(`SELECT COUNT(*)::int AS drops, COUNT(*) FILTER (WHERE target = 'festival')::int AS festival FROM hatask_flower_request WHERE "userId" = $1 AND "createdAt" >= $2 AND "createdAt" < $3`, t),
			this.query('SELECT "loggedInDates" FROM user_profile WHERE "userId" = $1', [userId]),
			this.query(`SELECT COALESCE(SUM("durationMinutes"), 0)::bigint AS minutes FROM hatady_log WHERE "userId" = $1 AND "kind" <> 'cooking' AND "studiedAt" >= $2 AND "studiedAt" < $3`, t),
			this.query('SELECT COUNT(*)::int AS n FROM hatady_book WHERE "userId" = $1 AND "finishedAt" >= $2 AND "finishedAt" < $3', t),
			this.query(`SELECT COUNT(*)::int AS issues, COUNT(*) FILTER (WHERE status = 'resolved' OR closed = true)::int AS solved FROM feedback_issue WHERE "createdById" = $1 AND "createdAt" >= $2 AND "createdAt" < $3`, t),
			// 申請は、出し直しの流れごとに最後の 1 件だけを数える（保留から出し直すと元の申請は取り消しになるため、元の側では数えない）。
			// 承認された申請は出し直せないので、いつも流れの最後になり、仲間入りの数は申請の数を越えない
			this.query(`
				SELECT COUNT(*) FILTER (WHERE r.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM feedback_emoji_request c WHERE c."resubmitOfId" = r.id))::int AS requests,
					COUNT(*) FILTER (WHERE r.status = 'approved')::int AS approved
				FROM feedback_emoji_request r WHERE r."requestedById" = $1 AND r."createdAt" >= $2 AND r."createdAt" < $3`, t),
		]);

		const notes = foldHataskRecapNotes(buckets);
		const reactions = reactionRows.map(r => ({ reaction: String(r.reaction), count: n(r.count) }));
		const top = hataskRecapTopReactions(reactions, await this.localEmojiNames(reactions), 1)[0] ?? null;
		const registry = hataskRecapRegistryStats(registryRows.map(r => ({ key: String(r.key), value: r.value })), range, TZ);

		const days: Partial<Record<HataskRecapFeatureKey, string[]>> = { ...registry.days };
		for (const [key, list] of featureDays) days[key] = [...(days[key] ?? []), ...list];
		for (const r of ledgerRows) {
			const key = LEDGER_FEATURES[String(r.source)];
			if (key) days[key] = [...(days[key] ?? []), String(r.day)];
		}
		const features = buildHataskRecapFeatures(days);

		const species = new Set<string>();
		for (const r of harvestRows) {
			const id = String(r.speciesId);
			const time = typeof r.harvestedAt === 'string' ? Date.parse(r.harvestedAt) : NaN;
			if (id !== 'legacy' && CATALOG_IDS.has(id) && time >= range.start.getTime() && time < range.end.getTime()) species.add(id);
		}

		const registeredAt = this.idService.parse(userId).date;
		const registeredThisYear = registeredAt.getTime() >= range.start.getTime() && registeredAt.getTime() < range.end.getTime();
		const loggedInDates = Array.isArray(profile?.loggedInDates) ? profile.loggedInDates.map(String) : [];
		const login = hataskRecapLoginStats(loggedInDates, range, registeredAt, TZ);
		const personal: Omit<HataskRecapPersonal, 'title'> = {
			version: HATASK_RECAP_VERSION,
			year,
			until: range.end.toISOString(),
			registeredAt: registeredAt.toISOString(),
			registeredThisYear,
			notes,
			reactions: { given: reactions.reduce((sum, r) => sum + r.count, 0), top, received: n(received?.n) },
			utage: { succeeded: n(utage?.succeeded), failed: n(utage?.failed), blocked: n(utage?.blocked) },
			features,
			todosDone: registry.todosDone,
			flowers: { harvested: n(flowers?.n), species: species.size, drops: n(drops?.drops), dropsFestival: n(drops?.festival) },
			login,
			hatady: { minutes: n(hatady?.minutes), booksFinished: n(books?.n) },
			together: { issues: n(issues?.issues), issuesSolved: n(issues?.solved), emojiRequests: n(emoji?.requests), emojiApproved: n(emoji?.approved) },
		};
		const title = selectHataskRecapTitle({
			utageSucceeded: personal.utage.succeeded,
			flowersHarvested: personal.flowers.harvested,
			booksFinished: personal.hatady.booksFinished,
			hatadyMinutes: personal.hatady.minutes,
			todosDone: personal.todosDone,
			emojiApproved: personal.together.emojiApproved,
			issuesSent: personal.together.issues,
			featuresUsed: features.length,
			loginDays: login.days,
			countedDays: login.countedDays,
			reactionsGiven: personal.reactions.given,
			reactionsReceived: personal.reactions.received,
			notes,
			registeredThisYear,
		});
		return { ...personal, title };
	}
}
