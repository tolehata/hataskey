/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import type { NotesRepository, UsersRepository, PollsRepository, PollVotesRepository, MiUser } from '@/models/_.js';
import type { MiNote } from '@/models/Note.js';
import { RelayService } from '@/core/RelayService.js';
import { IdService } from '@/core/IdService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { deliverNoteActivity } from '@/core/activitypub/note-delivery.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { bindThis } from '@/decorators.js';
import { UserBlockingService } from '@/core/UserBlockingService.js';
import { QueueService } from '@/core/QueueService.js';
import { LoggerService } from '@/core/LoggerService.js';

// 旗鯖fork: 票数の更新をほかのサーバーへ送る間隔（ミリ秒）
const QUESTION_UPDATE_INTERVAL = 1000 * 30;
// 旗鯖fork: 予約の印の寿命。ジョブを積む前に落ちて印だけが残っても、これを過ぎれば次の票で予約し直せる
const QUESTION_UPDATE_RESERVATION_TTL = QUESTION_UPDATE_INTERVAL * 2;

// 旗鯖fork: まとめるための Redis の返事を待つ上限。これを過ぎたら、まとめずにすぐ送る
const QUESTION_UPDATE_REDIS_TIMEOUT = 1000 * 3;

const questionUpdateSentKey = (noteId: MiNote['id']) => `questionUpdate:sent:${noteId}`;
const questionUpdateReservedKey = (noteId: MiNote['id']) => `questionUpdate:reserved:${noteId}`;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
	let timer: NodeJS.Timeout;
	return Promise.race([
		promise,
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error('Redis timed out')), QUESTION_UPDATE_REDIS_TIMEOUT);
		}),
	]).finally(() => clearTimeout(timer));
}

@Injectable()
export class PollService {
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		@Inject(DI.pollsRepository)
		private pollsRepository: PollsRepository,

		@Inject(DI.pollVotesRepository)
		private pollVotesRepository: PollVotesRepository,

		private userEntityService: UserEntityService,
		private idService: IdService,
		private relayService: RelayService,
		private globalEventService: GlobalEventService,
		private userBlockingService: UserBlockingService,
		private apRendererService: ApRendererService,
		private apDeliverManagerService: ApDeliverManagerService,

		// 旗鯖fork: 票数の更新をまとめて送るため
		@Inject(DI.redis)
		private redisClient: Redis.Redis,
		private queueService: QueueService,
		private loggerService: LoggerService,
	) {
	}

	@bindThis
	public async vote(user: MiUser, note: MiNote, choice: number) {
		const poll = await this.pollsRepository.findOneBy({ noteId: note.id });

		if (poll == null) throw new Error('poll not found');

		// Check whether is valid choice
		if (poll.choices[choice] == null) throw new Error('invalid choice param');

		// Check blocking
		if (note.userId !== user.id) {
			const blocked = await this.userBlockingService.checkBlocked(note.userId, user.id);
			if (blocked) {
				throw new Error('blocked');
			}
		}

		// if already voted
		const exist = await this.pollVotesRepository.findBy({
			noteId: note.id,
			userId: user.id,
		});

		if (poll.multiple) {
			if (exist.some(x => x.choice === choice)) {
				throw new Error('already voted');
			}
		} else if (exist.length !== 0) {
			throw new Error('already voted');
		}

		await this.pollVotesRepository.insert({
			id: this.idService.gen(),
			noteId: note.id,
			userId: user.id,
			choice: choice,
		});

		// Increment votes count
		const index = choice + 1; // In SQL, array index is 1 based
		await this.pollsRepository.query('UPDATE poll SET votes[$1] = votes[$1] + 1 WHERE "noteId" = $2', [index, poll.noteId]);

		this.globalEventService.publishNoteStream(note, 'pollVoted', {
			choice: choice,
			userId: user.id,
		});
	}

	/**
	 * 旗鯖fork: 票が入ったことをほかのサーバーへ伝える。最初の 1 票はすぐ送り、続けて入った票は 30 秒ごとに 1 回にまとめる。
	 * 票を DB に書き終えてから呼ぶこと。待たずに呼ばれるので、失敗しても投げずに記録する。
	 */
	@bindThis
	public async deliverQuestionUpdate(note: Pick<MiNote, 'id' | 'userHost' | 'localOnly' | 'channelId'>): Promise<void> {
		// 配らないノートでは、DB も Redis も使わない
		if (note.userHost != null || note.localOnly || note.channelId != null) return;

		try {
			if (await this.postponeQuestionUpdate(note.id)) return;
			await this.sendQuestionUpdate(note.id);
		} catch (error) {
			this.loggerService.getLogger('poll').error({
				eventName: 'poll.question-update.failed',
				message: 'Failed to deliver a question update',
				attributes: { noteId: note.id },
				error,
			});
		}
	}

	/** 旗鯖fork: 予約した送信のジョブ。締め切りを過ぎていても、その時点の票数を送る */
	@bindThis
	public async processQuestionUpdateJob(noteId: MiNote['id']): Promise<void> {
		// DB を読む前に予約を消す。ここより後の票は自分で予約し直すので、読んだ後に入った票も落ちない
		await this.redisClient.del(questionUpdateReservedKey(noteId));

		// 起きるまでの間にほかの票がすぐ送られていたら、その 30 秒後へ回す
		if (await this.postponeQuestionUpdate(noteId)) return;
		await this.sendQuestionUpdate(noteId, true);
	}

	/**
	 * 旗鯖fork: 前に送ってから 30 秒たっていなければ、その終わりに 1 回だけ送るよう予約する。
	 * @returns あとで送られるなら true。false なら、呼んだ側がすぐ送る
	 */
	@bindThis
	private async postponeQuestionUpdate(noteId: MiNote['id']): Promise<boolean> {
		const sentKey = questionUpdateSentKey(noteId);
		const reservedKey = questionUpdateReservedKey(noteId);
		// 予約したのが自分かを見分ける値
		const token = randomUUID();
		let reserving: Promise<'OK' | null> | null = null;

		try {
			// つながっていない間は、再接続の試行が尽きるまで 1 分以上返事が来ない
			if (this.redisClient.status !== 'ready') throw new Error('Redis is not ready');

			if (await withTimeout(this.redisClient.set(sentKey, '1', 'PX', QUESTION_UPDATE_INTERVAL, 'NX')) === 'OK') return false;

			reserving = this.redisClient.set(reservedKey, token, 'PX', QUESTION_UPDATE_RESERVATION_TTL, 'NX');
			// 返事だけが切断で失われると、ioredis が送り直した 2 度目は、自分の置いた印に当たって null になる
			const reserved = await withTimeout(reserving) === 'OK' || await withTimeout(this.redisClient.get(reservedKey)) === token;
			// 予約したジョブは、予約を消してから DB を読むので、この票も含めて送る
			if (!reserved) return true;

			await this.queueService.createQuestionUpdateJob(noteId, Math.max(0, await withTimeout(this.redisClient.pttl(sentKey))));
			return true;
		} catch (error) {
			// まとめられないときは、票を落とさないよう、まとめずにすぐ送る
			this.loggerService.getLogger('poll').warn({
				eventName: 'poll.question-update.postpone-failed',
				message: 'Failed to postpone a question update; delivering it now',
				attributes: { noteId },
				error,
			});
			// 積めなかった予約の印を残すと、ほかの票が予約済みと思って待つ。遅れて通る場合もあるので、返事を待たずに片付ける
			void reserving
				?.then(async () => { if (await this.redisClient.get(reservedKey) === token) await this.redisClient.del(reservedKey); })
				.catch(() => { /* 印は寿命で消える */ });
			return false;
		}
	}

	@bindThis
	private async sendQuestionUpdate(noteId: MiNote['id'], delayed = false): Promise<void> {
		try {
			const note = await this.notesRepository.findOneBy({ id: noteId });
			// Delete の後に Update を送ると、相手の側で復活しうる
			if (note == null) return;

			const user = await this.usersRepository.findOneBy({ id: note.userId });
			if (user == null || !this.userEntityService.isLocalUser(user)) return;
			// 待っている間に作者が凍結・削除されていたら、相手にはもうアカウントの Delete が届いている
			if (delayed && (user.isSuspended || user.isDeleted)) return;

			await deliverNoteActivity(note, user, {
				users: this.usersRepository, entities: this.userEntityService,
				manager: this.apDeliverManagerService, renderer: this.apRendererService,
				// リレーだけの失敗でやり直すと、もう積んだフォロワーのサーバーにも同じ更新をもう一度送ることになる
				relay: {
					deliverToRelays: async (actor, activity) => {
						try {
							await this.relayService.deliverToRelays(actor, activity);
						} catch (error) {
							this.loggerService.getLogger('poll').error({
								eventName: 'poll.question-update.relay-failed',
								message: 'Failed to deliver a question update to relays',
								attributes: { noteId },
								error,
							});
						}
					},
				},
			});
		} catch (error) {
			// 送れていないので、次の票やジョブのやり直しを待たせない
			await this.redisClient.del(questionUpdateSentKey(noteId)).catch(() => {});
			throw error;
		}
	}
}
