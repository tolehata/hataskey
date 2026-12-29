/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { In } from 'typeorm';
import { FanoutTimelineService } from '@/core/FanoutTimelineService.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import * as Acct from '@/misc/acct.js';
import { ANTENNA_MATCH_MAX_KEYWORD_GROUPS, ANTENNA_MATCH_MAX_KEYWORDS_PER_GROUP, ANTENNA_MATCH_MAX_USERS, ANTENNA_MAX_USERS } from '@/misc/antenna-limits.js';
import type { Packed } from '@/misc/json-schema.js';
import type { AntennasRepository, UserListMembershipsRepository } from '@/models/_.js';
import type { MiAntenna } from '@/models/Antenna.js';
import type { MiNote } from '@/models/Note.js';
import type { MiUser } from '@/models/User.js';
import { CacheService } from '@/core/CacheService.js';
import { deserializeAntenna } from '@/core/deserializeAntenna.js';
import type { OnApplicationShutdown } from '@nestjs/common';

type NoteUser = { id: MiUser['id']; username: string; host: string | null; isBot: boolean; };

type AntennaEvent = Extract<GlobalEvents['internal']['payload'], { type: 'antennaCreated' | 'antennaUpdated' | 'antennaDeleted' }>;

// 旗鯖fork: アンテナの設定から作った、照合に使う形。使うときに 1 度だけ作る
type AntennaMatcher = {
	accts?: Set<string>;
	keywords?: string[][];
	excludeKeywords?: string[][];
};

// 旗鯖fork: ノートから作った、照合に使う形。ノート 1 件の照合の間だけ持つ
type NoteMatchTarget = {
	acct?: string;
	text?: string;
	lowerText?: string;
};

@Injectable()
export class AntennaService implements OnApplicationShutdown {
	private antennasFetched: boolean;
	private antennas: MiAntenna[];
	// 旗鯖fork: 最初の読み込みは 1 つを共有し、その間に届いた変更は控えておいて読み込みのあとに当てる
	private antennasLoading: Promise<void> | null = null;
	private eventsWhileLoading: AntennaEvent[] = [];
	// 旗鯖fork: 鍵はアンテナの実体。更新のイベントで実体ごと入れ替わるので、古い設定の物は使われない
	private matchers = new WeakMap<MiAntenna, AntennaMatcher>();

	constructor(
		@Inject(DI.redisForTimelines)
		private redisForTimelines: Redis.Redis,

		@Inject(DI.redisForSub)
		private redisForSub: Redis.Redis,

		@Inject(DI.antennasRepository)
		private antennasRepository: AntennasRepository,

		@Inject(DI.userListMembershipsRepository)
		private userListMembershipsRepository: UserListMembershipsRepository,

		private cacheService: CacheService,
		private utilityService: UtilityService,
		private globalEventService: GlobalEventService,
		private fanoutTimelineService: FanoutTimelineService,
	) {
		this.antennasFetched = false;
		this.antennas = [];

		this.redisForSub.on('message', this.onRedisMessage);
	}

	@bindThis
	private async onRedisMessage(_: string, data: string): Promise<void> {
		const obj = JSON.parse(data);

		if (obj.channel === 'internal') {
			const event = obj.message as GlobalEvents['internal']['payload'];
			switch (event.type) {
				case 'antennaCreated':
				case 'antennaUpdated':
				case 'antennaDeleted':
					// 旗鯖fork: 読み込む前の変更は DB に入っているので、読み込みに任せる
					if (this.antennasFetched) {
						this.applyAntennaEvent(event);
					} else if (this.antennasLoading != null) {
						this.eventsWhileLoading.push(event);
					}
					break;
				default:
					break;
			}
		}
	}

	// 旗鯖fork: 作成も、読み込んだ一覧に既にあれば置き換える（読み込みとイベントの両方で届いても二重にしない）
	@bindThis
	private applyAntennaEvent(event: AntennaEvent): void {
		if (event.type === 'antennaDeleted') {
			this.antennas = this.antennas.filter(a => a.id !== event.body.id);
			return;
		}

		const antenna = deserializeAntenna(event.body);
		const idx = this.antennas.findIndex(a => a.id === antenna.id);
		if (idx >= 0) {
			this.antennas[idx] = antenna;
		} else {
			this.antennas.push(antenna);
		}
	}

	@bindThis
	public async addNoteToAntennas(note: MiNote, noteUser: NoteUser): Promise<MiAntenna[]> {
		const matchedAntennas = await this.filterHitAntennas(await this.getAntennas(), note, noteUser);

		const redisPipeline = this.redisForTimelines.pipeline();

		for (const antenna of matchedAntennas) {
			this.fanoutTimelineService.push(`antennaTimeline:${antenna.id}`, note.id, 200, redisPipeline);
		}

		redisPipeline.exec();

		return matchedAntennas;
	}

	// 旗鯖fork: CherryPick のユーザーグループは廃止した（src='group' は無い）
	// NOTE: フォローしているユーザーのノート、リストのユーザーのノート指定はパフォーマンス上の理由で無効になっている

	@bindThis
	public async checkHitAntenna(antenna: MiAntenna, note: (MiNote | Packed<'Note'>), noteUser: NoteUser): Promise<boolean> {
		return (await this.filterHitAntennas([antenna], note, noteUser)).length > 0;
	}

	// 旗鯖fork: 条件はすべて「外れたら当たらない」の AND なので、順を変えても結果は同じ。
	// メモリだけで決まる条件で先に絞り、フォローとリストの所属は残った分だけを調べる
	@bindThis
	private async filterHitAntennas(antennas: MiAntenna[], note: (MiNote | Packed<'Note'>), noteUser: NoteUser): Promise<MiAntenna[]> {
		const target: NoteMatchTarget = {};
		let candidates = antennas.filter(antenna => this.matchWithoutQuery(antenna, note, noteUser, target));

		if (note.visibility === 'followers') {
			const visible = await Promise.all(candidates.map(async antenna =>
				antenna.userId === note.userId || Object.hasOwn(await this.cacheService.userFollowingsCache.fetch(antenna.userId), note.userId)));
			candidates = candidates.filter((_, i) => visible[i]);
		}

		// UserListService.membersCache は使わない。リストの削除と利用者の削除（CASCADE）では消えず、
		// 外れたはずの人のノートが入るため。代わりに、このノートの分だけを 1 本の問い合わせで確かめる
		const listIds = new Set<string>();
		for (const antenna of candidates) {
			if (antenna.src === 'list' && antenna.userListId != null) listIds.add(antenna.userListId);
		}
		if (listIds.size === 0) return candidates;

		const memberships = await this.userListMembershipsRepository.find({
			where: { userListId: In([...listIds]), userId: note.userId },
			select: { userListId: true },
		});
		const joinedListIds = new Set(memberships.map(x => x.userListId));
		return candidates.filter(antenna => antenna.src !== 'list' || joinedListIds.has(antenna.userListId!));
	}

	/** 旗鯖fork: DB にもキャッシュにも聞かずに決まる条件だけを見る */
	@bindThis
	private matchWithoutQuery(antenna: MiAntenna, note: (MiNote | Packed<'Note'>), noteUser: NoteUser, target: NoteMatchTarget): boolean {
		if (antenna.excludeOwnNotes && note.userId === antenna.userId) return false;

		if (antenna.excludeNotesInSensitiveChannel && note.channel?.isSensitive) return false;

		if (antenna.excludeBots && noteUser.isBot) return false;

		if (antenna.localOnly && noteUser.host != null) return false;

		if (!antenna.withReplies && note.replyId != null) return false;

		if (note.visibility === 'specified') {
			if (note.userId !== antenna.userId) {
				if (note.visibleUserIds == null) return false;
				if (!note.visibleUserIds.includes(antenna.userId)) return false;
			}
		}

		let matcher = this.matchers.get(antenna);
		if (matcher == null) {
			matcher = {};
			this.matchers.set(antenna, matcher);
		}

		if (antenna.src === 'home') {
			// TODO
		} else if (antenna.src === 'list') {
			// リストに入っているかは filterHitAntennas でまとめて調べる
			if (antenna.userListId == null) return false;
		} else if (antenna.src === 'users' || antenna.src === 'users_blacklist') {
			matcher.accts ??= new Set(antenna.users.slice(0, ANTENNA_MATCH_MAX_USERS).map(x => {
				const { username, host } = Acct.parse(x);
				return this.utilityService.getFullApAccount(username, host).toLowerCase();
			}));
			target.acct ??= this.utilityService.getFullApAccount(noteUser.username, noteUser.host).toLowerCase();
			if (matcher.accts.has(target.acct) !== (antenna.src === 'users')) return false;
		}

		matcher.keywords ??= this.normalizeKeywords(antenna.keywords, antenna.caseSensitive);

		if (matcher.keywords.length > 0) {
			if (note.text == null && note.cw == null) return false;
			const text = this.getMatchText(note, target, antenna.caseSensitive);
			if (!matcher.keywords.some(and => and.every(keyword => text.includes(keyword)))) return false;
		}

		matcher.excludeKeywords ??= this.normalizeKeywords(antenna.excludeKeywords, antenna.caseSensitive);

		if (matcher.excludeKeywords.length > 0) {
			if (note.text == null && note.cw == null) return false;
			const text = this.getMatchText(note, target, antenna.caseSensitive);
			if (matcher.excludeKeywords.some(and => and.every(keyword => text.includes(keyword)))) return false;
		}

		if (antenna.withFile) {
			if (note.fileIds && note.fileIds.length === 0) return false;
		}

		// TODO: eval expression

		return true;
	}

	@bindThis
	private normalizeKeywords(keywords: string[][], caseSensitive: boolean): string[][] {
		return keywords
			// Clean up
			.map(xs => xs.filter(x => x !== ''))
			.filter(xs => xs.length > 0)
			// 旗鯖fork: ノートごとに照合するので、極端に多い設定は先頭だけを使う
			.slice(0, ANTENNA_MATCH_MAX_KEYWORD_GROUPS)
			.map(xs => xs.slice(0, ANTENNA_MATCH_MAX_KEYWORDS_PER_GROUP))
			.map(xs => caseSensitive ? xs : xs.map(x => x.toLowerCase()));
	}

	@bindThis
	private getMatchText(note: (MiNote | Packed<'Note'>), target: NoteMatchTarget, caseSensitive: boolean): string {
		target.text ??= (note.text ?? '') + '\n' + (note.cw ?? '');
		return caseSensitive ? target.text : (target.lowerText ??= target.text.toLowerCase());
	}

	@bindThis
	public async getAntennas() {
		if (!this.antennasFetched) {
			// 旗鯖fork: 失敗したときは控えを残さず、次の呼び出しで読み直す
			this.antennasLoading ??= this.loadAntennas().finally(() => {
				this.antennasLoading = null;
				this.eventsWhileLoading = [];
			});
			await this.antennasLoading;
		}

		return this.antennas;
	}

	@bindThis
	private async loadAntennas(): Promise<void> {
		this.antennas = await this.antennasRepository.findBy({
			isActive: true,
		});
		for (const event of this.eventsWhileLoading) this.applyAntennaEvent(event);
		this.antennasFetched = true;
	}

	@bindThis
	public async onMoveAccount(src: MiUser, dst: MiUser): Promise<void> {
		// There is a possibility for users to add the srcUser to their antennas, but it's low, so we don't check it.

		// Get MiAntenna[] from cache and filter to select antennas with the src user is in the users list
		const srcUserAcct = this.utilityService.getFullApAccount(src.username, src.host).toLowerCase();
		const antennasToMigrate: { id: MiAntenna['id']; srcEntry: string }[] = [];
		for (const antenna of await this.getAntennas()) {
			const srcEntry = antenna.users.find(user => {
				const { username, host } = Acct.parse(user);
				return this.utilityService.getFullApAccount(username, host).toLowerCase() === srcUserAcct;
			});
			if (srcEntry != null) antennasToMigrate.push({ id: antenna.id, srcEntry });
		}

		if (antennasToMigrate.length === 0) return;

		const antennaIds = antennasToMigrate.map(x => x.id);

		const dstUserAcct = '@' + Acct.toString({ username: dst.username, host: dst.host });

		// 旗鯖fork: 上流 2026.12.1 に合わせ、移行先が既に入っていれば足さず、保存できる件数に達していれば移行元と置き換える
		for (const { id, srcEntry } of antennasToMigrate) {
			await this.antennasRepository.createQueryBuilder('antenna')
				.update()
				.set({
					users: () => `CASE
						WHEN :dstUserAcct = ANY(antenna.users) THEN antenna.users
						WHEN cardinality(antenna.users) < :usersMax THEN array_append(antenna.users, :dstUserAcct)
						ELSE array_replace(antenna.users, :srcEntry, :dstUserAcct)
					END`,
				})
				.where('antenna.id = :id', { id })
				.setParameters({ dstUserAcct, srcEntry, usersMax: ANTENNA_MAX_USERS })
				.execute();
		}

		// announce update to event
		for (const newAntenna of await this.antennasRepository.findBy({ id: In(antennaIds) })) {
			this.globalEventService.publishInternalEvent('antennaUpdated', newAntenna);
		}
	}

	@bindThis
	public dispose(): void {
		this.redisForSub.off('message', this.onRedisMessage);
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
