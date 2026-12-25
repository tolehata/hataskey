/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { HatadyLogsRepository, HatadyMediaSessionsRepository, HatadyMediaWorksRepository } from '@/models/_.js';
import type { MiHatadyLog } from '@/models/HatadyLog.js';
import type { MiHatadyMediaSession } from '@/models/HatadyMediaSession.js';
import type { MiHatadyMediaWork } from '@/models/HatadyMediaWork.js';
import type { HatadyActivityCandidate, HatadyActivityKind } from '@/core/HatadyActivityService.js';
import { HATADY_ACTIVITY_KINDS, HatadyActivityService } from '@/core/HatadyActivityService.js';
import { HatadyService } from '@/core/HatadyService.js';
import { HatadyMediaService } from '@/core/HatadyMediaService.js';
import type { GlobalEvents, HatadyTimelineSource } from '@/core/GlobalEventService.js';
import { bindThis } from '@/decorators.js';
import type { JsonObject, JsonValue } from '@/misc/json-value.js';
import Channel, { type MiChannelService } from '../channel.js';

type Scope = 'mine' | 'recent' | 'following';
type Key = `${HatadyTimelineSource}:${string}`;
const MAX_WATCHED = 500;
const COALESCE_MS = 100;
// sync の照合をまとめて読む件数。大きくすると、読んでから送るまでの間が延びる。
const SYNC_BATCH_SIZE = 50;
const validKey = (value: unknown): value is Key => typeof value === 'string' && /^(log|session):[a-zA-Z0-9]{1,80}$/.test(value);

/** 可否の判定を呼ぶ。key は判定の結果を決める物（持ち主と公開範囲）で、束の中で同じ判定を繰り返さないために使う。 */
type Judge = (key: string, run: () => Promise<boolean>) => Promise<boolean>;
const judgeEach: Judge = (_key, run) => run();

export class HatadyTimelineChannel extends Channel {
	public readonly chName = 'hatadyTimeline';
	public static shouldShare = false;
	public static requireCredential = true as const;
	public static kind = 'read:account';
	private scope: Scope = 'recent';
	private kind: HatadyActivityKind | null = null;
	private watched = new Set<Key>();
	private pending = new Map<Key, number>();
	private dirty = new Set<Key>();
	private processing = new Set<Key>();
	private generations = new Map<Key, number>();
	private inflight = new Map<Key, number>();
	private generationCounter = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private running = false;
	private disposed = false;
	private needsResync = false;
	private seq = 0;
	private lastRequestId = -1;
	private queuedSync: { ids: Set<Key>; requestId: number } | null = null;
	private syncWorker: Promise<void> | null = null;

	constructor(
		private activityService: HatadyActivityService,
		private hatadyService: HatadyService,
		private mediaService: HatadyMediaService,
		private logsRepository: HatadyLogsRepository,
		private sessionsRepository: HatadyMediaSessionsRepository,
		private worksRepository: HatadyMediaWorksRepository,
		id: string,
		connection: Channel['connection'],
	) { super(id, connection); }

	@bindThis
	public init(params: JsonObject): boolean {
		if (params.scope !== 'mine' && params.scope !== 'recent' && params.scope !== 'following') return false;
		if (params.kind !== undefined && (typeof params.kind !== 'string' || !HATADY_ACTIVITY_KINDS.includes(params.kind as HatadyActivityKind))) return false;
		this.scope = params.scope;
		this.kind = params.kind as HatadyActivityKind | undefined ?? null;
		this.subscriber.on('hatadyTimelineStream', this.onEvent);
		return true;
	}

	@bindThis
	private onEvent(event: GlobalEvents['hatadyTimeline']['payload']): void {
		if (this.disposed) return;
		if (event.type === 'refresh') {
			if (event.body.viewerId === this.user?.id) this.requireResync();
			return;
		}
		const key: Key = `${event.body.source}:${event.body.id}`;
		if (!validKey(key)) return;
		this.markDirty(key);
	}

	private requireResync(requestId?: number): void {
		if (this.disposed || this.needsResync) return;
		this.needsResync = true;
		if (this.timer !== null) clearTimeout(this.timer);
		this.timer = null;
		this.dirty.clear();
		for (const key of this.generations.keys()) this.cleanupGeneration(key);
		this.send('resyncRequired', { seq: ++this.seq, ...(requestId === undefined ? {} : { requestId }) });
	}

	private markDirty(key: Key): void {
		if (this.disposed || this.needsResync) return;
		const known = new Set([...this.watched, ...this.pending.keys(), ...this.dirty, ...this.processing, ...this.inflight.keys()]);
		if (!known.has(key) && known.size >= MAX_WATCHED) {
			this.requireResync();
			return;
		}
		this.generations.set(key, ++this.generationCounter);
		this.dirty.add(key);
		if (this.timer === null && !this.running) this.timer = setTimeout(this.flush, COALESCE_MS);
	}

	@bindThis
	private async flush(): Promise<void> {
		this.timer = null;
		if (this.disposed || this.running) return;
		this.running = true;
		try {
			while (this.dirty.size && !this.disposed) {
				const keys = [...this.dirty];
				for (const key of keys) this.processing.add(key);
				this.dirty.clear();
				for (const key of keys) {
					try { await this.reconcile(key); } catch { this.requireResync(); }
					this.processing.delete(key);
					this.cleanupGeneration(key);
				}
			}
		} finally {
			this.running = false;
			if (this.dirty.size && !this.disposed && this.timer === null) this.timer = setTimeout(this.flush, COALESCE_MS);
		}
	}

	private sendRemoved(key: Key): void {
		if (!this.watched.delete(key)) return;
		this.pending.delete(key);
		this.send('removed', { seq: ++this.seq, key, id: key.slice(key.indexOf(':') + 1) });
	}

	private sendActivity(key: Key, activity: Record<string, unknown>, syncRequestId?: number): void {
		if (!this.watched.has(key) && this.watched.size >= MAX_WATCHED) {
			this.requireResync(syncRequestId);
			return;
		}
		this.watched.add(key);
		const seq = ++this.seq;
		this.pending.set(key, seq);
		this.send('activity', { seq, key, activity: activity as unknown as JsonValue });
	}

	private cleanupGeneration(key: Key): void {
		if (!this.watched.has(key) && !this.dirty.has(key) && !this.processing.has(key) && !this.pending.has(key) && !this.inflight.has(key)) this.generations.delete(key);
	}

	private async reconcile(key: Key, syncRequestId?: number): Promise<void> {
		if (this.disposed || this.needsResync || (syncRequestId !== undefined && syncRequestId !== this.lastRequestId)) return;
		const generation = this.generations.get(key) ?? 0;
		const wasWatched = this.watched.has(key);
		this.inflight.set(key, (this.inflight.get(key) ?? 0) + 1);
		try {
			const candidate = await this.loadCandidate(key);
			if (this.disposed || this.needsResync || generation !== (this.generations.get(key) ?? 0) || (syncRequestId !== undefined && syncRequestId !== this.lastRequestId)) return;
			if (candidate === null) {
				if (wasWatched) this.sendRemoved(key);
				return;
			}
			const [activity] = await this.activityService.packActivities([candidate], this.user!);
			if (this.disposed || this.needsResync || generation !== (this.generations.get(key) ?? 0) || (syncRequestId !== undefined && syncRequestId !== this.lastRequestId)) return;
			if (activity == null) {
				if (wasWatched) this.sendRemoved(key);
				return;
			}
			this.sendActivity(key, activity, syncRequestId);
		} finally {
			const remaining = (this.inflight.get(key) ?? 1) - 1;
			if (remaining === 0) this.inflight.delete(key);
			else this.inflight.set(key, remaining);
			this.cleanupGeneration(key);
		}
	}

	private async loadCandidate(key: Key): Promise<HatadyActivityCandidate | null> {
		const [source, id] = key.split(':') as [HatadyTimelineSource, string];
		if (source === 'log') {
			const log = await this.logsRepository.findOneBy({ id });
			return log === null ? null : this.logCandidate(log, judgeEach);
		}
		const session = await this.sessionsRepository.findOneBy({ id });
		return session === null ? null : this.sessionCandidate(session, judgeEach, workId => this.worksRepository.findOneBy({ id: workId }));
	}

	/** loadCandidate を束でまとめて行う。見えない物・無い物は結果に入らない。判定の使い回しは、この 1 回の読みの中だけ。 */
	private async loadCandidates(keys: Key[]): Promise<Map<Key, HatadyActivityCandidate>> {
		const idsOf = (source: HatadyTimelineSource) => keys.filter(key => key.startsWith(`${source}:`)).map(key => key.slice(source.length + 1));
		const logIds = idsOf('log');
		const sessionIds = idsOf('session');
		const logs = logIds.length > 0 ? await this.logsRepository.findBy({ id: In(logIds) }) : [];
		const sessions = sessionIds.length > 0 ? await this.sessionsRepository.findBy({ id: In(sessionIds) }) : [];
		const workIds = [...new Set(sessions.flatMap(session => session.workId && this.allowsOwner(session.userId) && this.allowsSession(session) ? [session.workId] : []))];
		const works = new Map((workIds.length > 0 ? await this.worksRepository.findBy({ id: In(workIds) }) : []).map(work => [work.id, work]));

		const judged = new Map<string, boolean>();
		const judge: Judge = async (key, run) => {
			const known = judged.get(key);
			if (known !== undefined) return known;
			const result = await run();
			judged.set(key, result);
			return result;
		};
		const candidates = new Map<Key, HatadyActivityCandidate>();
		// 並べて走らせず順に判定する（ミュート・ブロックのキャッシュが空のとき、同じ読みが重ならないように）。
		for (const log of logs) {
			const candidate = await this.logCandidate(log, judge);
			if (candidate !== null) candidates.set(`log:${log.id}`, candidate);
		}
		for (const session of sessions) {
			const candidate = await this.sessionCandidate(session, judge, async workId => works.get(workId) ?? null);
			if (candidate !== null) candidates.set(`session:${session.id}`, candidate);
		}
		return candidates;
	}

	private async logCandidate(log: MiHatadyLog, judge: Judge): Promise<HatadyActivityCandidate | null> {
		if (!this.allowsOwner(log.userId) || !this.allowsLog(log)) return null;
		if (!(await this.allowsRelation(log.userId, judge))) return null;
		if (!(await judge(`log:${log.userId}:${log.visibility}`, () => this.hatadyService.canViewLog(log, this.user!.id)))) return null;
		return { source: 1, id: log.id, occurredAt: log.studiedAt, score: log.reactionsCount, log };
	}

	private async sessionCandidate(session: MiHatadyMediaSession, judge: Judge, loadWork: (workId: string) => Promise<MiHatadyMediaWork | null>): Promise<HatadyActivityCandidate | null> {
		if (!this.allowsOwner(session.userId) || !this.allowsSession(session)) return null;
		if (!(await this.allowsRelation(session.userId, judge))) return null;
		const work = session.workId ? await loadWork(session.workId) : null;
		if (!(await judge(`session:${session.userId}:${session.visibility}`, () => this.mediaService.canViewSession(session, work, this.user!.id)))) return null;
		return { source: 0, id: session.id, occurredAt: session.occurredAt, score: 0, session, work };
	}

	private async allowsRelation(ownerId: string, judge: Judge): Promise<boolean> {
		if (this.scope === 'following' && !(await judge(`following:${ownerId}`, () => this.hatadyService.isFollowing(this.user!.id, ownerId)))) return false;
		return judge(`appear:${ownerId}`, () => this.hatadyService.canAppearInTimeline(ownerId, this.user!.id));
	}

	private allowsOwner(ownerId: string): boolean {
		if (this.scope === 'mine') return ownerId === this.user!.id;
		return true;
	}

	private allowsLog(log: MiHatadyLog): boolean {
		if (this.kind !== null && log.kind !== this.kind) return false;
		if (this.scope === 'recent') return log.visibility === 'public' && log.isPublic;
		if (this.scope === 'following') return log.visibility === 'public' || log.visibility === 'followers';
		return true;
	}

	private allowsSession(session: MiHatadyMediaSession): boolean {
		const kind = session.kind === 'movie_viewing' ? 'movie' : 'game';
		if (this.kind !== null && this.kind !== kind) return false;
		if (this.scope === 'recent') return session.visibility === 'public';
		if (this.scope === 'following') return session.visibility === 'public' || session.visibility === 'followers';
		return true;
	}

	@bindThis
	public onMessage(type: string, body: JsonValue): Promise<void> | void {
		if (type !== 'sync' || this.disposed || body === null || typeof body !== 'object' || Array.isArray(body)) return;
		const input = body as JsonObject;
		if (!Array.isArray(input.ids) || input.ids.length > MAX_WATCHED || !input.ids.every(validKey)) return;
		if (!Number.isSafeInteger(input.requestId) || (input.requestId as number) <= this.lastRequestId) return;
		if (!Number.isSafeInteger(input.seenThrough) || (input.seenThrough as number) < 0 || (input.seenThrough as number) > this.seq) return;
		const ids = new Set(input.ids as Key[]);
		const requestId = input.requestId as number;
		const seenThrough = input.seenThrough as number;
		const pending = [...this.pending].filter(([, emittedSeq]) => emittedSeq > seenThrough).map(([key]) => key);
		const nextKnown = new Set([...ids, ...pending, ...this.dirty, ...this.processing, ...this.inflight.keys()]);
		if (nextKnown.size > MAX_WATCHED) { this.requireResync(requestId); return; }
		this.lastRequestId = requestId;
		for (const [key, emittedSeq] of this.pending) if (emittedSeq <= seenThrough) this.pending.delete(key);
		for (const key of this.pending.keys()) ids.add(key);
		this.needsResync = false;
		this.watched = ids;
		for (const key of this.generations.keys()) {
			if (!ids.has(key)) {
				this.generations.set(key, ++this.generationCounter);
				// A REST snapshot can predate a real change already being reconciled.
				// Retry that change after invalidating the in-flight read; dropping it
				// would leave the client unaware of the activity until its next edit.
				if (this.processing.has(key)) this.dirty.add(key);
			}
			this.cleanupGeneration(key);
		}
		for (const key of ids) {
			this.generations.set(key, ++this.generationCounter);
			this.dirty.delete(key);
		}
		this.queuedSync = { ids, requestId };
		this.syncWorker ??= Promise.resolve().then(() => this.drainSyncs());
		return this.syncWorker;
	}

	private isSyncStale(requestId: number): boolean {
		return this.disposed || this.needsResync || requestId !== this.lastRequestId;
	}

	private async reconcileEach(keys: Key[], requestId: number): Promise<void> {
		for (const key of keys) {
			if (this.isSyncStale(requestId)) return;
			if (!this.watched.has(key)) continue;
			const generation = this.generations.get(key);
			await this.reconcile(key, requestId);
			if (generation === this.generations.get(key)) this.dirty.delete(key);
			this.cleanupGeneration(key);
		}
	}

	/**
	 * sync の束をまとめて読み、1 件ずつ確かめ直しながら keys の順に送る。keys はどれも watched に入っていること。
	 * まとめた読みに失敗したときは、何も送らずに false を返す（呼び出し側が 1 件ずつの経路でやり直す）。
	 */
	private async reconcileBatch(keys: Key[], requestId: number): Promise<boolean> {
		const generations = new Map(keys.map(key => [key, this.generations.get(key)]));
		const isCurrent = (key: Key) => this.watched.has(key) && generations.get(key) === this.generations.get(key);
		const activities = new Map<Key, Record<string, unknown>>();
		try {
			const candidates = await this.loadCandidates(keys);
			if (this.isSyncStale(requestId)) return true;
			const packable = keys.filter(key => candidates.has(key) && isCurrent(key));
			const packed = packable.length > 0 ? await this.activityService.packActivities(packable.map(key => candidates.get(key)!), this.user!) : [];
			for (const [i, key] of packable.entries()) if (packed[i] != null) activities.set(key, packed[i]);
		} catch {
			return false;
		}
		for (const key of keys) {
			if (this.isSyncStale(requestId)) return true;
			// 読んでいる間に変わった物は古い中身を送らない。dirty に残っているので、変更の知らせの経路が読み直して送る。
			if (isCurrent(key)) {
				const activity = activities.get(key);
				if (activity === undefined) this.sendRemoved(key);
				else this.sendActivity(key, activity, requestId);
				this.dirty.delete(key);
			}
			this.cleanupGeneration(key);
		}
		return true;
	}

	private async drainSyncs(): Promise<void> {
		try {
			while (this.queuedSync !== null && !this.disposed) {
				const { ids, requestId } = this.queuedSync;
				this.queuedSync = null;
				const keys = [...ids];
				try {
					for (let i = 0; i < keys.length && !this.isSyncStale(requestId); i += SYNC_BATCH_SIZE) {
						// 前の束の間に変更の知らせで removed を送った物は、もう見ていないので外す。
						const batch = keys.slice(i, i + SYNC_BATCH_SIZE).filter(key => this.watched.has(key));
						if (batch.length < 2 || !(await this.reconcileBatch(batch, requestId))) await this.reconcileEach(batch, requestId);
					}
				} catch {
					if (requestId === this.lastRequestId) this.requireResync(requestId);
				}
				if (!this.disposed && !this.needsResync && requestId === this.lastRequestId) this.send('synced', { seq: ++this.seq, requestId });
			}
		} finally {
			this.syncWorker = null;
		}
	}

	@bindThis
	public dispose(): void {
		this.disposed = true;
		this.queuedSync = null;
		if (this.timer !== null) clearTimeout(this.timer);
		this.timer = null;
		this.subscriber.off('hatadyTimelineStream', this.onEvent);
		this.watched.clear();
		this.pending.clear();
		this.dirty.clear();
		this.processing.clear();
		this.generations.clear();
		this.inflight.clear();
	}
}

@Injectable()
export class HatadyTimelineChannelService implements MiChannelService<true> {
	public readonly shouldShare = HatadyTimelineChannel.shouldShare;
	public readonly requireCredential = HatadyTimelineChannel.requireCredential;
	public readonly kind = HatadyTimelineChannel.kind;

	constructor(
		private activityService: HatadyActivityService,
		private hatadyService: HatadyService,
		private mediaService: HatadyMediaService,
		@Inject(DI.hatadyLogsRepository) private logsRepository: HatadyLogsRepository,
		@Inject(DI.hatadyMediaSessionsRepository) private sessionsRepository: HatadyMediaSessionsRepository,
		@Inject(DI.hatadyMediaWorksRepository) private worksRepository: HatadyMediaWorksRepository,
	) {}

	public create(id: string, connection: Channel['connection']): HatadyTimelineChannel {
		return new HatadyTimelineChannel(this.activityService, this.hatadyService, this.mediaService, this.logsRepository, this.sessionsRepository, this.worksRepository, id, connection);
	}
}
