/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap（1 年のふり返り）の期間・作れる回数・保存をまとめる。
 * 年は管理画面の設定だけで決まり、行も回数も全体の数字も年ごとに分ける。新しい年の期間になれば回数は 0 から数え直し、前の年の Recap は見せない。
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import type { MiMeta } from '@/models/Meta.js';
import { IdService } from '@/core/IdService.js';
import { MetaService } from '@/core/MetaService.js';
import { RoleService } from '@/core/RoleService.js';
import { HataskRecapStatsService } from '@/core/HataskRecapStatsService.js';
import { HATASK_RECAP_VERSION, hataskRecapRange, isHataskRecapActive, normalizeHataskRecapSettings, validateHataskRecapSettings } from '@/misc/hatask-recap.js';
import type { HataskRecapGlobal, HataskRecapPersonal, HataskRecapSettings } from '@/misc/hatask-recap.js';
import type { DataSource } from 'typeorm';

export type HataskRecapStatus = { active: boolean; year: number | null; startsAt: string | null; endsAt: string | null; limit: number; used: number; remaining: number; createdAt: string | null };
export type HataskRecapResult = { year: number; createdAt: string; used: number; personal: HataskRecapPersonal; global: HataskRecapGlobal };

export class HataskRecapError extends Error {
	constructor(public reason: 'notActive' | 'limitReached' | 'notFound') {
		super(reason);
	}
}

// 全体の数字を Redis に置く長さ（3 時間ごとの作り直しが止まっても、期間のあいだは古い値で見せられる）
const GLOBAL_TTL_SECONDS = 7 * 24 * 60 * 60;

type RecapRow = { makeCount: number | string; createdAt: Date | string; data?: HataskRecapPersonal };

const iso = (value: Date | string) => new Date(value).toISOString();

@Injectable()
export class HataskRecapService {
	private pending = new Map<string, Promise<HataskRecapGlobal>>();

	constructor(
		@Inject(DI.meta) private meta: MiMeta,
		@Inject(DI.redis) private redisClient: Redis.Redis,
		@Inject(DI.db) private db: DataSource,
		private metaService: MetaService,
		private roleService: RoleService,
		private idService: IdService,
		private statsService: HataskRecapStatsService,
	) {}

	public getSettings(): HataskRecapSettings | null {
		return normalizeHataskRecapSettings(this.meta.hataskRecap);
	}

	/** 全部 null なら設定を消す。正しくなければ HataskRecapSettingsError を投げ、保存しない。 */
	public async updateSettings(input: { startsAt: string | null; endsAt: string | null; year: number | null }): Promise<HataskRecapSettings | null> {
		const settings = validateHataskRecapSettings(input);
		await this.metaService.update({ hataskRecap: settings });
		return settings;
	}

	private activeSettings(now: Date): HataskRecapSettings {
		const settings = this.getSettings();
		if (!settings || !isHataskRecapActive(settings, now)) throw new HataskRecapError('notActive');
		return settings;
	}

	private async limitOf(userId: string): Promise<number> {
		return (await this.roleService.getUserPolicies(userId)).hataRecapLimit;
	}

	private async findRow(userId: string, year: number, withData: boolean): Promise<RecapRow | null> {
		const rows: RecapRow[] = await this.db.query(`SELECT "makeCount", "createdAt"${withData ? ', data' : ''} FROM hatask_recap WHERE "userId" = $1 AND year = $2`, [userId, year]);
		return rows[0] ?? null;
	}

	public async getStatus(userId: string, now = new Date()): Promise<HataskRecapStatus> {
		const settings = this.getSettings();
		const limit = await this.limitOf(userId);
		if (!settings) return { active: false, year: null, startsAt: null, endsAt: null, limit, used: 0, remaining: 0, createdAt: null };
		const row = await this.findRow(userId, settings.year, false);
		const active = isHataskRecapActive(settings, now);
		const used = row ? Number(row.makeCount) : 0;
		return {
			active,
			year: settings.year,
			startsAt: settings.startsAt,
			endsAt: settings.endsAt,
			limit,
			used,
			remaining: active ? Math.max(0, limit - used) : 0,
			createdAt: row ? iso(row.createdAt) : null,
		};
	}

	public async create(userId: string, now = new Date()): Promise<HataskRecapResult> {
		const { year } = this.activeSettings(now);
		const limit = await this.limitOf(userId);
		const row = await this.findRow(userId, year, false);
		if (limit <= 0 || (row && Number(row.makeCount) >= limit)) throw new HataskRecapError('limitReached');
		const personal = await this.statsService.collectPersonal(userId, year, hataskRecapRange(year, now));
		const global = await this.getGlobal(year, now);
		// 同時に押されても上限を越えないよう、数え上げと上書きを 1 つの文で行う
		const [saved]: RecapRow[] = await this.db.query(`
			INSERT INTO hatask_recap (id, "userId", year, "createdAt", "makeCount", data) VALUES ($1, $2, $3, $4, 1, $5)
			ON CONFLICT ("userId", year) DO UPDATE SET "createdAt" = EXCLUDED."createdAt", data = EXCLUDED.data, "makeCount" = hatask_recap."makeCount" + 1
			WHERE hatask_recap."makeCount" < $6
			RETURNING "makeCount", "createdAt"`, [this.idService.gen(now.getTime()), userId, year, now, JSON.stringify(personal), limit]);
		if (!saved) throw new HataskRecapError('limitReached');
		return { year, createdAt: iso(saved.createdAt), used: Number(saved.makeCount), personal, global };
	}

	public async show(userId: string, now = new Date()): Promise<HataskRecapResult> {
		const { year } = this.activeSettings(now);
		const row = await this.findRow(userId, year, true);
		if (!row?.data) throw new HataskRecapError('notFound');
		return { year, createdAt: iso(row.createdAt), used: Number(row.makeCount), personal: row.data, global: await this.getGlobal(year, now) };
	}

	private globalKey(year: number): string {
		return `hatask:recap:global:v${HATASK_RECAP_VERSION}:${year}`;
	}

	private async buildGlobal(year: number, now: Date): Promise<HataskRecapGlobal> {
		const global = await this.statsService.collectGlobal(year, hataskRecapRange(year, now), now);
		await this.redisClient.set(this.globalKey(year), JSON.stringify(global), 'EX', GLOBAL_TTL_SECONDS);
		return global;
	}

	public async getGlobal(year: number, now = new Date()): Promise<HataskRecapGlobal> {
		const key = this.globalKey(year);
		const cached = parseGlobal(await this.redisClient.get(key), year);
		if (cached) return cached;
		const pending = this.pending.get(key);
		if (pending) return await pending;
		const load = this.buildGlobal(year, now);
		this.pending.set(key, load);
		try { return await load; } finally { this.pending.delete(key); }
	}

	/** 期間の中なら全体の数字を作り直して置き直す。期間の外では何もしない。 */
	public async refreshGlobal(now = new Date()): Promise<boolean> {
		const settings = this.getSettings();
		if (!settings || !isHataskRecapActive(settings, now)) return false;
		await this.buildGlobal(settings.year, now);
		return true;
	}
}

function parseGlobal(raw: string | null, year: number): HataskRecapGlobal | null {
	if (raw == null) return null;
	try {
		const value = JSON.parse(raw) as Partial<HataskRecapGlobal> | null;
		return value && value.version === HATASK_RECAP_VERSION && value.year === year ? value as HataskRecapGlobal : null;
	} catch {
		return null;
	}
}
