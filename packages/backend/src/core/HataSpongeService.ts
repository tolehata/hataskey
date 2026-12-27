/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import type { MiLocalUser } from '@/models/User.js';
import type { MiHataSpongeEvent, MiHataSpongeWork } from '@/models/HataSponge.js';
import { RoleService } from './RoleService.js';
import { IdService } from './IdService.js';
import { bakeSponge } from './hata-sponge-frame.js';
import { SPONGE_ACCESS, SPONGE_ACTIONS, spongeErrors } from './hata-sponge.js';
import type { SpongeAccess, SpongeAction, SpongeEvent, SpongeMold, SpongeStatus } from './hata-sponge.js';
import type { DataSource, EntityManager } from 'typeorm';

/** 1 人が公開できる数。1 件が数 MB になりうるので、公開中・非表示の合計と、24 時間以内の数（取り下げた物も含む）で限る。 */
export const SPONGE_WORK_MAX = 300;
export const SPONGE_DAILY_PUBLISH_MAX = 50;
const day = 24 * 60 * 60 * 1000;
export const spongeTooManyWorks = { id: 'b1f0c7de-0a53-4c39-9d3f-5e8f6a4c2d17', code: 'SPONGE_TOO_MANY_WORKS', message: 'Too many published works.' } as const;
// 待てばまた公開できるので、回数の制限と同じ code にして、画面の「しばらく待って」の案内をそのまま使う。
const tooManyToday = { id: '7c2e9a46-61bd-4f0e-8a75-d3b9e1f4a820', code: 'RATE_LIMIT_EXCEEDED', message: 'Too many works published in 24 hours.', httpStatusCode: 429 } as const;

type Page = { limit?: number; untilId?: string };
type Target = { id: string };
type Publish = SpongeMold & { title: string; access?: SpongeAccess; isSensitive?: boolean };
type Decision = Target & { expectedRevision: number; action: SpongeAction; reason: string };
type Person = { id: string; username: string; name: string | null };
type Work = Pick<MiHataSpongeWork, 'id' | 'title' | 'access' | 'createdAt' | 'authorId' | 'isSensitive'> & Omit<Person, 'id'>;
type Review = Work & Pick<MiHataSpongeWork, 'revision' | 'status' | 'pendingReports'>;
type Event = Pick<MiHataSpongeEvent, 'revision' | 'actorId' | 'action' | 'createdAt' | 'reason'> & Omit<Person, 'id'>;

const fields = 'w.id, w.title, w.access, w."isSensitive", w."createdAt", w."authorId", u.username, u.name';
const reviewFields = fields + ', w.status, w.revision, w."pendingReports"';
const works = 'FROM hata_sponge_work w JOIN "user" u ON u.id = w."authorId"';
const active = (alias: 'u' | 'v') => `${alias}.host IS NULL AND NOT ${alias}."isSuspended" AND NOT ${alias}."isDeleted"`;
// 閲覧者は $1。未ログインなら NULL なので、関係が一致する行はない。運営者も通常の閲覧では特別扱いしない。
const visible = `w.status = 'public' AND ${active('u')}
	AND NOT EXISTS (SELECT 1 FROM blocking b WHERE
		(b."blockerId" = $1 AND b."blockeeId" = u.id) OR (b."blockeeId" = $1 AND b."blockerId" = u.id))
	AND NOT EXISTS (SELECT 1 FROM muting m WHERE m."muterId" = $1 AND m."muteeId" = u.id
		AND (m."expiresAt" IS NULL OR m."expiresAt" > CURRENT_TIMESTAMP))
	AND ($1 IS NULL OR EXISTS (SELECT 1 FROM "user" v WHERE v.id = $1 AND ${active('v')}))`;

function validateId(id: string) {
	if (typeof id !== 'string' || !/^[a-zA-Z0-9]{1,32}$/.test(id)) throw new ApiError(spongeErrors.invalid);
	return id;
}

function page({ limit = 12, untilId }: Page) {
	if (!Number.isInteger(limit) || limit < 1 || limit > 30) throw new ApiError(spongeErrors.invalid);
	return [untilId == null ? null : validateId(untilId), limit];
}

function text(value: string, max: number) {
	if (typeof value !== 'string' || !value.trim() || value.includes('\0') || Array.from(value).length > max) throw new ApiError(spongeErrors.invalid);
	return value.trim();
}

function summary(w: Work) {
	return {
		id: w.id, title: w.title, access: w.access, isSensitive: w.isSensitive, createdAt: new Date(w.createdAt).toISOString(),
		author: { id: w.authorId, username: w.username, name: w.name },
	};
}

function reviewItem(w: Review) {
	return { ...summary(w), status: w.status, revision: w.revision, pendingReports: w.pendingReports };
}

function newStatus(w: Review, action: SpongeAction): SpongeStatus {
	if (w.status === 'public' || w.status === 'hidden') {
		if (action === 'delete') return 'deleted';
		if (action === 'hide' && w.status === 'public') return 'hidden';
		if (action === 'restore' && w.status === 'hidden') return 'public';
		if (action === 'dismiss' && w.pendingReports > 0) return w.status;
	}
	throw new ApiError(spongeErrors.state);
}

@Injectable()
export class HataSpongeService {
	constructor(
		@Inject(DI.db) private db: DataSource,
		private roles: RoleService,
		private ids: IdService,
	) {}

	private async authorize(me: MiLocalUser, token: unknown, flashToken: unknown, staff = false): Promise<Person> {
		if (token != null || flashToken != null || !me?.id || me.host !== null || me.isSuspended !== false || me.isDeleted !== false) {
			throw new ApiError(spongeErrors.forbidden);
		}
		// 認証キャッシュに退会・凍結前の本人が残ることがある。
		const [person]: Person[] = await this.db.query(`SELECT id, username, name FROM "user" u WHERE u.id = $1 AND ${active('u')}`, [me.id]);
		if (!person || (staff && !await this.roles.isModerator(person))) throw new ApiError(spongeErrors.forbidden);
		return person;
	}

	public async publish(me: MiLocalUser, input: Publish, token: unknown, flashToken: unknown) {
		const author = await this.authorize(me, token, flashToken);
		const { access = 'view', isSensitive = false, width, height, data } = input;
		const title = text(input.title, 60);
		if (!SPONGE_ACCESS.includes(access) || typeof isSensitive !== 'boolean') throw new ApiError(spongeErrors.invalid);
		const mold = { width, height, data };
		const { thumbnail, frame } = bakeSponge(mold, access);
		const id = this.ids.gen(), now = new Date(), createdAt = now.toISOString();
		const rows = await this.db.transaction(async manager => {
			// 同じ人の公開を順番に処理し、同時に送っても上限を超えないようにする。
			await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['hata-sponge:' + author.id]);
			const [count] = await manager.query(`SELECT COUNT(*) FILTER (WHERE status IN ('public', 'hidden')) AS works,
				COUNT(*) FILTER (WHERE "createdAt" > $2) AS recent,
				MIN("createdAt") FILTER (WHERE "createdAt" > $2) AS oldest FROM hata_sponge_work WHERE "authorId" = $1`,
			[author.id, new Date(now.getTime() - day)]);
			if (Number(count.works) >= SPONGE_WORK_MAX) throw new ApiError(spongeTooManyWorks);
			if (Number(count.recent) >= SPONGE_DAILY_PUBLISH_MAX) throw new ApiError(tooManyToday, { resetMs: new Date(count.oldest).getTime() + day });
			// 生成中の退会・凍結・引っ越しも公開直前に確認する。鑑賞用は型を永続化しない。
			return manager.query(`INSERT INTO hata_sponge_work
				(id, "authorId", "createdAt", title, access, "isSensitive", thumbnail, frame, mold)
				SELECT $1, u.id, $3, $4, $5, $6, $7, $8, $9 FROM "user" u WHERE u.id = $2 AND ${active('u')} AND u."movedToUri" IS NULL
				RETURNING id`, [id, author.id, createdAt, title, access, isSensitive, JSON.stringify(thumbnail), JSON.stringify(frame), access === 'play' ? JSON.stringify(mold) : null]);
		});
		if (!rows.length) throw new ApiError(spongeErrors.forbidden);
		return { id, title, access, isSensitive, createdAt, author, thumbnail };
	}

	public async list(viewer: MiLocalUser | null, input: Page) {
		const rows: (Work & Pick<MiHataSpongeWork, 'thumbnail'>)[] = await this.db.query(
			`SELECT ${fields}, w.thumbnail ${works} WHERE ${visible}
				AND (w.id < $2 OR $2 IS NULL) ORDER BY w.id DESC LIMIT $3`, [viewer?.id ?? null, ...page(input)]);
		return rows.map(w => ({ ...summary(w), thumbnail: w.thumbnail! }));
	}

	public async show(viewer: MiLocalUser | null, { id }: Target) {
		const [w]: (Work & Pick<MiHataSpongeWork, 'frame'>)[] = await this.db.query(
			`SELECT ${fields}, w.frame ${works} WHERE ${visible} AND w.id = $2`, [viewer?.id ?? null, validateId(id)]);
		if (w?.frame == null) throw new ApiError(spongeErrors.missing);
		return { ...summary(w), frame: w.frame };
	}

	public async play(viewer: MiLocalUser | null, { id }: Target) {
		const [w]: (Work & Pick<MiHataSpongeWork, 'mold'>)[] = await this.db.query(
			`SELECT ${fields}, CASE WHEN w.access = 'play' THEN w.mold END AS mold
			${works} WHERE ${visible} AND w.id = $2`, [viewer?.id ?? null, validateId(id)]);
		if (!w) throw new ApiError(spongeErrors.missing);
		if (w.access !== 'play' || !w.mold) throw new ApiError(spongeErrors.viewOnly);
		return { ...summary(w), mold: w.mold };
	}

	// 公開状態と閲覧権限を満たす行だけをロックする。非表示の作品が存在するかどうかも返さない。
	private async lockPublic(manager: EntityManager, viewer: Person, id: string) {
		const [work]: Review[] = await manager.query(
			`SELECT ${reviewFields} ${works} WHERE ${visible} AND w.id = $2 FOR UPDATE OF w`, [viewer.id, validateId(id)]);
		if (!work) throw new ApiError(spongeErrors.missing);
		return work;
	}

	// 対象行をロックした同じトランザクションで、作品と追記専用の履歴を同一の版に進める。
	private async record(manager: EntityManager, work: Review, actor: Person, action: SpongeEvent, status: SpongeStatus, reason: string | null) {
		const revision = work.revision + 1;
		const pending = action === 'report' ? work.pendingReports + 1 : 0;
		const erase = status === 'withdrawn' || status === 'deleted';
		await manager.query(`UPDATE hata_sponge_work SET revision = $2, status = $3, "pendingReports" = $4
			${erase ? ', thumbnail = NULL, frame = NULL, mold = NULL' : ''} WHERE id = $1`, [work.id, revision, status, pending]);
		await manager.query(`INSERT INTO hata_sponge_event ("workId", revision, "actorId", "createdAt", action, reason)
			VALUES ($1, $2, $3, $4, $5, $6)`, [work.id, revision, actor.id, new Date(), action, reason]);
	}

	public async report(me: MiLocalUser, input: Target & { reason: string }, token: unknown, flashToken: unknown) {
		const actor = await this.authorize(me, token, flashToken);
		const reason = text(input.reason, 400);
		await this.db.transaction(async manager => {
			const work = await this.lockPublic(manager, actor, input.id);
			if (work.authorId === actor.id) throw new ApiError(spongeErrors.forbidden);
			await this.record(manager, work, actor, 'report', work.status, reason);
		});
	}

	public async withdraw(me: MiLocalUser, { id }: Target, token: unknown, flashToken: unknown) {
		const actor = await this.authorize(me, token, flashToken);
		await this.db.transaction(async manager => {
			const work = await this.lockPublic(manager, actor, id);
			if (work.authorId !== actor.id) throw new ApiError(spongeErrors.forbidden);
			await this.record(manager, work, actor, 'withdraw', 'withdrawn', null);
		});
	}

	public async review(me: MiLocalUser, input: Page & { pendingOnly?: boolean }, token: unknown, flashToken: unknown) {
		await this.authorize(me, token, flashToken, true);
		const rows: Review[] = await this.db.query(`SELECT ${reviewFields} ${works}
			WHERE (w.id < $1 OR $1 IS NULL) ${input.pendingOnly ? 'AND w."pendingReports" > 0' : ''}
			ORDER BY w.id DESC LIMIT $2`, page(input));
		return rows.map(reviewItem);
	}

	public async inspect(me: MiLocalUser, { id, untilRevision }: Target & { untilRevision?: number }, token: unknown, flashToken: unknown) {
		await this.authorize(me, token, flashToken, true);
		if (untilRevision != null && (!Number.isInteger(untilRevision) || untilRevision < 1 || untilRevision > 2147483647)) throw new ApiError(spongeErrors.invalid);
		return this.db.transaction(async manager => {
			const [w]: (Review & Pick<MiHataSpongeWork, 'frame'>)[] = await manager.query(
				`SELECT ${reviewFields}, w.frame ${works} WHERE w.id = $1 FOR SHARE OF w`, [validateId(id)]);
			if (!w) throw new ApiError(spongeErrors.missing);
			const rows: Event[] = await manager.query(`SELECT e.revision, e."actorId", e.action, e.reason, e."createdAt", u.username, u.name
				FROM hata_sponge_event e LEFT JOIN "user" u ON u.id = e."actorId"
				WHERE e."workId" = $1 AND (e.revision < $2 OR $2 IS NULL) ORDER BY e.revision DESC LIMIT 51`, [id, untilRevision ?? null]);
			const events = rows.slice(0, 50).map(row => ({
				revision: row.revision, createdAt: new Date(row.createdAt).toISOString(), action: row.action, reason: row.reason,
				actor: row.actorId == null ? null : { id: row.actorId, username: row.username, name: row.name },
				// 一度の操作でその版までの通報をすべて閉じるため、末尾に連続する通報だけが未処理。
				pending: row.action === 'report' && row.revision > w.revision - w.pendingReports,
			}));
			return { ...reviewItem(w), frame: w.frame, events, nextUntilRevision: rows.length > 50 ? events[49].revision : null };
		});
	}

	public async moderate(me: MiLocalUser, input: Decision, token: unknown, flashToken: unknown) {
		const actor = await this.authorize(me, token, flashToken, true);
		const { action, expectedRevision } = input;
		const reason = text(input.reason, 400);
		if (!SPONGE_ACTIONS.includes(action) || !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= 2147483647) {
			throw new ApiError(spongeErrors.invalid);
		}
		await this.db.transaction(async manager => {
			const [work]: Review[] = await manager.query(`SELECT ${reviewFields} ${works} WHERE w.id = $1 FOR UPDATE OF w`, [validateId(input.id)]);
			if (!work) throw new ApiError(spongeErrors.missing);
			if (work.revision !== expectedRevision) throw new ApiError(spongeErrors.conflict);
			await this.record(manager, work, actor, action, newStatus(work, action), reason);
		});
	}
}
