/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Brackets, In, IsNull, Not } from 'typeorm';
import { Injectable, Inject, type OnModuleInit } from '@nestjs/common';
import * as Redis from 'ioredis';
import type { MiUser, MiLocalUser, MiRemoteUser } from '@/models/User.js';
import type { MiNote, IMentionedRemoteUsers } from '@/models/Note.js';
import type { InstancesRepository, MiMeta, NotesRepository, UsersRepository } from '@/models/_.js';
import { RelayService } from '@/core/RelayService.js';
import { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import NotesChart from '@/core/chart/charts/notes.js';
import PerUserNotesChart from '@/core/chart/charts/per-user-notes.js';
import InstanceChart from '@/core/chart/charts/instance.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import { SearchService } from '@/core/SearchService.js';
import { LoggerService } from '@/core/LoggerService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { IdService } from '@/core/IdService.js';
import { isQuote, isRenote } from '@/misc/is-renote.js';
// 旗鯖fork: トレンドタイムライン (削除時のスコアクリア)
import { TrendingService, SCORE_RENOTE, SCORE_QUOTE_RENOTE } from '@/core/TrendingService.js';
// 旗鯖fork: コンカレの写しの対応に、ノートが消えた印を付ける
import { HataConcrntCopyService } from '@/core/HataConcrntCopyService.js';

// 旗鯖fork: hata-14.2（2026-12-22）より前は、ダイレクト投稿でも編集とアンケートの票の Update を、本文ごと全フォロワーのサーバーとリレーへ送っていた。
// 各サーバーがいつ更新したかは分からないので、この処理が入った版で初めて起動した時刻（ミリ秒）を Redis に覚えて区切る。
const NARROWED_AT_KEY = 'noteDelete:specifiedUpdatesNarrowedAt';

@Injectable()
export class NoteDeleteService implements OnModuleInit {
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		@Inject(DI.instancesRepository)
		private instancesRepository: InstancesRepository,

		private userEntityService: UserEntityService,
		private globalEventService: GlobalEventService,
		private relayService: RelayService,
		private federatedInstanceService: FederatedInstanceService,
		private apRendererService: ApRendererService,
		private apDeliverManagerService: ApDeliverManagerService,
		private searchService: SearchService,
		private moderationLogService: ModerationLogService,
		private notesChart: NotesChart,
		private perUserNotesChart: PerUserNotesChart,
		private instanceChart: InstanceChart,
		// 旗鯖fork: トレンドタイムライン
		private trendingService: TrendingService,
		// 旗鯖fork: コンカレの写しの対応に、ノートが消えた印を付ける
		private hataConcrntCopyService: HataConcrntCopyService,
		private loggerService: LoggerService,
		private idService: IdService,
		@Inject(DI.redis)
		private redisClient: Redis.Redis,
	) {}

	// 旗鯖fork: 起動は待たせない。覚えられなくても、消すときに広く送る側に倒れるだけ
	@bindThis
	public onModuleInit(): void {
		this.redisClient.set(NARROWED_AT_KEY, Date.now(), 'NX').catch(() => { /* 消すときにもう一度覚える */ });
	}

	/**
	 * 投稿を削除します。
	 * @param user 投稿者
	 * @param note 投稿
	 */
	async delete(user: { id: MiUser['id']; uri: MiUser['uri']; host: MiUser['host']; isBot: MiUser['isBot']; }, note: MiNote, quiet = false, deleter?: MiUser) {
		const deletedAt = new Date();

		// 旗鯖fork: トレンドタイムライン用のスコアクリア
		// 1. 削除されるノート自身に積まれたスコアを全バケットから削除
		// 2. 削除されるノートがリノート/引用リノートなら、元ノートに積んだ +2/+3 をキャンセル
		// 外部影響なし: Redis 操作のみ、ActivityPub fetch は発生しない
		this.trendingService.clearNoteScore(note.id).catch(() => { /* ignore */ });
		if (isRenote(note) && note.renoteId != null) {
			const cancelScore = isQuote(note) ? -SCORE_QUOTE_RENOTE : -SCORE_RENOTE;
			this.trendingService.addToRanking(note.renoteId, cancelScore).catch(() => { /* ignore */ });
		}

		// 旗鯖fork: コンカレの写しの対応に、ノートが消えた印を付ける
		// 失敗してもノートの削除は止めない。リモートのユーザーのノートに写しは無い
		if (user.host == null) {
			try {
				this.hataConcrntCopyService.markNoteDeleted(note.id, user.id).catch(() => { /* ignore */ });
			} catch { /* ignore */ }
		}

		if (note.replyId) {
			await this.notesRepository.decrement({ id: note.replyId }, 'repliesCount', 1);
		}

		if (!quiet) {
			this.globalEventService.publishNoteStream(note, 'deleted', {
				deletedAt: deletedAt,
			});

			//#region ローカルの投稿なら削除アクティビティを配送
			if (this.userEntityService.isLocalUser(user) && !note.localOnly) {
				let renote: MiNote | null = null;

				// if deleted note is renote
				if (isRenote(note) && !isQuote(note)) {
					renote = await this.notesRepository.findOneBy({
						id: note.renoteId,
					});
				}

				const content = this.apRendererService.addContext(renote
					? this.apRendererService.renderUndo(this.apRendererService.renderAnnounce(renote.uri ?? `${this.config.url}/notes/${renote.id}`, note), user)
					: this.apRendererService.renderDelete(this.apRendererService.renderTombstone(`${this.config.url}/notes/${note.id}`), user));

				this.deliverToConcerned(user, note, content);
			}
			//#endregion

			this.notesChart.update(note, false);
			if (this.meta.enableChartsForRemoteUser || (user.host == null)) {
				this.perUserNotesChart.update(user, note, false);
			}

			if (this.meta.enableStatsForFederatedInstances) {
				if (this.userEntityService.isRemoteUser(user)) {
					this.federatedInstanceService.fetchOrRegister(user.host).then(async i => {
						this.instancesRepository.decrement({ id: i.id }, 'notesCount', 1);
						if (this.meta.enableChartsForFederatedInstances) {
							this.instanceChart.updateNote(i.host, note, false);
						}
					});
				}
			}
		}

		this.searchService.unindexNote(note);

		await this.notesRepository.delete({
			id: note.id,
			userId: user.id,
		});

		if (deleter && (note.userId !== deleter.id)) {
			const user = await this.usersRepository.findOneByOrFail({ id: note.userId });
			this.moderationLogService.log(deleter, 'deleteNote', {
				noteId: note.id,
				noteUserId: note.userId,
				noteUserUsername: user.username,
				noteUserHost: user.host,
				note: note,
			});
		}
	}

	@bindThis
	private async getMentionedRemoteUsers(note: MiNote) {
		const where = [] as any[];

		// mention / reply / dm
		const uris = (JSON.parse(note.mentionedRemoteUsers) as IMentionedRemoteUsers).map(x => x.uri);
		if (uris.length > 0) {
			where.push(
				{ uri: In(uris) },
			);
		}

		// renote / quote
		if (note.renoteUserId) {
			where.push({
				id: note.renoteUserId,
			});
		}

		if (where.length === 0) return [];

		return await this.usersRepository.find({
			where,
			// 旗鯖fork: 配送に使う列だけを読む
			select: { id: true, inbox: true, sharedInbox: true },
		}) as MiRemoteUser[];
	}

	/**
	 * 旗鯖fork: ダイレクト投稿が、作成か編集のときに届いた相手。
	 * 今の規則（visibleUserIds だけ）と、a0b5d4c791 より前の規則（メンション・返信先・引用元）の両方を含める。
	 * 配送先を選んだ投稿でも、以前はホストを問わず送っていたので、ここでは絞らない。
	 */
	@bindThis
	private async getSpecifiedRemoteUsers(note: MiNote) {
		const ids = new Set([...note.visibleUserIds, ...note.mentions]);
		if (note.replyUserId) ids.add(note.replyUserId);
		if (note.renoteUserId) ids.add(note.renoteUserId);
		if (ids.size === 0) return [];

		return await this.usersRepository.find({
			where: { id: In([...ids]), host: Not(IsNull()) },
			select: { id: true, inbox: true, sharedInbox: true },
		}) as MiRemoteUser[];
	}

	@bindThis
	private async getRenotedOrRepliedRemoteUsers(note: MiNote) {
		const query = this.notesRepository.createQueryBuilder('note')
			.leftJoin('note.user', 'user')
			// 旗鯖fork: 配送に使う列だけを読む
			.select(['note.id', 'user.id', 'user.inbox', 'user.sharedInbox'])
			.where(new Brackets(qb => {
				qb.orWhere('note.renoteId = :renoteId', { renoteId: note.id });
				qb.orWhere('note.replyId = :replyId', { replyId: note.id });
			}))
			.andWhere({ userHost: Not(IsNull()) });
		const notes = await query.getMany() as (MiNote & { user: MiRemoteUser })[];
		const remoteUsers = notes.map(({ user }) => user);
		return remoteUsers;
	}

	@bindThis
	private async deliverToConcerned(user: { id: MiLocalUser['id']; host: null; }, note: MiNote, content: any) {
		// 旗鯖fork: ダイレクト投稿は関係者だけに送る
		if (note.visibility === 'specified') {
			await this.deliverToSpecified(user, note, content);
			return;
		}

		// 旗鯖fork: 投稿のときと同じく 1 つの DeliverManager で配り、同じサーバーの sharedInbox と個人の inbox に同じ Delete を重ねて送らない。
		// 配送先を選んだ投稿は、sharedInbox に送るサーバーの人にも個人の inbox だけで届けていることがあるので、これまでどおり両方に送る。
		const isDeliveredWithFollowers = note.deliveryTargets == null;

		if (!isDeliveredWithFollowers) this.apDeliverManagerService.deliverToFollowers(user, content);
		this.relayService.deliverToRelays(user, content);

		let concerned: MiRemoteUser[] = [];
		try {
			concerned = [
				...await this.getMentionedRemoteUsers(note),
				...await this.getRenotedOrRepliedRemoteUsers(note),
			];
		} catch (error) {
			// 直接の宛先が分からなくても、フォロワーへは必ず送る
			this.logDeliveryFailure('note-delete.recipients.fetch-failed', 'Failed to list direct recipients of a note deletion', note, error);
		}

		if (!isDeliveredWithFollowers) {
			await this.apDeliverManagerService.deliverToUsers(user, content, concerned);
			return;
		}

		const manager = this.apDeliverManagerService.createDeliverManager(user, content);
		manager.addFollowersRecipe();
		for (const to of concerned) manager.addDirectRecipe(to);
		try {
			await manager.execute();
		} catch (error) {
			this.logDeliveryFailure('note-delete.deliver.failed', 'Failed to deliver a note deletion', note, error);
			// フォロワーの宛先を DB から読めなかったときは、まだ何も積んでいない。直接の宛先には、これまでどおり送る。
			// キューへの書き込みの失敗では、積めていた分と重なりうるので送らない。
			if (!manager.enqueueStarted) await this.apDeliverManagerService.deliverToUsers(user, content, concerned);
		}
	}

	/** 旗鯖fork: ダイレクト投稿の削除を、届いた相手と、返信・リノートした人だけに送る。フォロワーとリレーには送らない。 */
	@bindThis
	private async deliverToSpecified(user: { id: MiLocalUser['id']; host: null; }, note: MiNote, content: any) {
		// 1 つが読めなくても、ほかで分かった人には送れるように分けて読む。
		// どの読み出しもこの場で始める（このあとノートの行が消えると、返信とリノートの行も一緒に消える）
		const results = await Promise.allSettled([
			this.getSpecifiedRemoteUsers(note),
			this.getMentionedRemoteUsers(note),
			this.getRenotedOrRepliedRemoteUsers(note),
		]);

		const recipients: MiRemoteUser[] = [];
		let failed = false;
		for (const result of results) {
			if (result.status === 'fulfilled') {
				recipients.push(...result.value);
			} else {
				failed = true;
				this.logDeliveryFailure('note-delete.recipients.fetch-failed', 'Failed to list direct recipients of a note deletion', note, result.reason);
			}
		}

		const deliveries = [this.apDeliverManagerService.deliverToUsers(user, content, recipients)];
		// 宛先を読めなかったときは、消し残すより広く送るほうを選ぶ（Delete に本文は含まれない）
		if (failed || await this.mayHaveReachedFollowers(note)) {
			deliveries.push(
				this.apDeliverManagerService.deliverToFollowers(user, content),
				this.relayService.deliverToRelays(user, content),
			);
		}
		for (const result of await Promise.allSettled(deliveries)) {
			if (result.status === 'rejected') this.logDeliveryFailure('note-delete.deliver.failed', 'Failed to deliver a note deletion', note, result.reason);
		}
	}

	/** 旗鯖fork: 以前の版の編集・票の Update で、ダイレクト投稿がフォロワーのサーバーとリレーにも届いていたかもしれないか */
	private async mayHaveReachedFollowers(note: MiNote): Promise<boolean> {
		if (!note.hasPoll && note.updatedAt == null) return false;
		try {
			const narrowedAt = await this.redisClient.get(NARROWED_AT_KEY);
			if (narrowedAt != null) return this.idService.parse(note.id).date.getTime() < Number(narrowedAt);
			// Redis の記録が消えていたら、今までの投稿はどれも届いていたかもしれないとみなす
			await this.redisClient.set(NARROWED_AT_KEY, Date.now(), 'NX');
		} catch { /* 分からないときは、消し残すより広く送る */ }
		return true;
	}

	private logDeliveryFailure(eventName: string, message: string, note: MiNote, error: unknown) {
		this.loggerService.getLogger('note-delete').error({ eventName, message, attributes: { noteId: note.id }, error });
	}
}
