/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Bull from 'bullmq';
import * as Redis from 'ioredis';
import { And, In, LessThan, Not } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { DriveFilesRepository, NotesRepository, UserNotePiningsRepository, UserProfilesRepository, UsersRepository } from '@/models/_.js';
import type { Config } from '@/config.js';
import type Logger from '@/logger.js';
import { DriveService } from '@/core/DriveService.js';
import type { MiUser } from '@/models/User.js';
import { EmailService } from '@/core/EmailService.js';
import { IdService } from '@/core/IdService.js';
import { QueueService } from '@/core/QueueService.js';
import { bindThis } from '@/decorators.js';
import { NoteDeleteService } from '@/core/NoteDeleteService.js';
import { QueueLoggerService } from '../QueueLoggerService.js';
import type { DbUserTruncateJobData } from '../types.js';

// 旗鯖fork: 投稿の全削除が、ほかの人の配送と相手のサーバーを圧迫しないようにする。
// 前は 100 件ずつ一度に消し、その全部の Delete を続けて配送のキューに積んでいた。

/** 連合に出る投稿を消す間隔 */
const FEDERATED_DELETE_INTERVAL = 1000;
/** 1 回の処理を区切る時間。db キューの worker は同時に 1 つしか動かず、停止のときは動いているジョブの終わりを待つため、短く保つ */
const STEP_TIME_LIMIT = 2000;
/** 配送の待ちが多いときに、次に見に来るまでの長さの上限 */
const MAX_REST = 30 * 1000;
/** 凍結されている間、解除を見に来る間隔 */
const SUSPENDED_REST = 60 * 60 * 1000;

const NOTES_PER_QUERY = 20;
const FILES_PER_QUERY = 10;

@Injectable()
export class TruncateAccountProcessorService {
	private logger: Logger;

	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		@Inject(DI.userNotePiningsRepository)
		private userNotePiningsRepository: UserNotePiningsRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private driveService: DriveService,
		private emailService: EmailService,
		private queueLoggerService: QueueLoggerService,
		private noteDeleteService: NoteDeleteService,

		// 旗鯖fork: 速さを抑え、短く区切って続けるため
		@Inject(DI.config)
		private config: Config,
		@Inject(DI.redisForJobQueue)
		private redisForJobQueue: Redis.Redis,
		private queueService: QueueService,
		private idService: IdService,
	) {
		this.logger = this.queueLoggerService.logger.createSubLogger('truncate-account');
	}

	/**
	 * 旗鯖fork: 数秒以内の 1 回分だけを進め、残りがあれば自分のジョブを後の時刻へ回す（DelayedError）。
	 * どこまで進んだかは覚えず、毎回 DB に残っている物から続ける。途中で落ちて再実行されても、続きから進む。
	 */
	@bindThis
	public async process(job: Bull.Job<DbUserTruncateJobData>, token?: string): Promise<string | void> {
		const state = { progressed: false };
		try {
			return await this.processStep(job, token, state);
		} catch (err) {
			// 進んでから失敗した回も数え直す。ときどき失敗するだけの相手（オブジェクトストレージなど）で、途中で打ち切らない
			if (state.progressed && !(err instanceof Bull.DelayedError)) {
				await this.resetFailureCount(job).catch(() => { /* 元の失敗を優先する */ });
			}
			throw err;
		}
	}

	private async processStep(job: Bull.Job<DbUserTruncateJobData>, token: string | undefined, state: { progressed: boolean }): Promise<string | void> {
		const userId = job.data.user.id;
		// 古い形のジョブには依頼の時刻が無いので、ジョブを作った時刻を使う
		const requestedAt = job.data.requestedAt ?? job.timestamp;

		// 古い形のジョブは id が人ごとに決まっていない。同じ人の処理が 2 つにならないよう、決まった id のジョブに引き継ぐ
		if (job.id !== this.queueService.getTruncateAccountJobId(userId)) {
			await this.queueService.createTruncateAccountJob({ id: userId }, requestedAt);
			return `[${userId}] Handed over to the job of the account`;
		}

		if (job.attemptsStarted <= 1) this.logger.info(`Truncate notes and drives account of ${userId} ...`);

		const user = await this.usersRepository.findOneBy({ id: userId });
		// 削除中のアカウントのノートとファイルは、アカウントの削除の処理がまとめて消す
		if (user == null || user.isDeleted) {
			return `[${userId}] Account is gone`;
		}

		// 凍結すると、相手のサーバーではアカウントが削除された扱いになり、投稿の削除を連絡しても効かない。
		// 解除のあとで連絡が届くように、それまで休む
		if (user.isSuspended) {
			return await this.continueAt(job, token, Date.now() + SUSPENDED_REST, false);
		}

		// 依頼より後の投稿とファイルは消さない
		const untilId = this.idService.genTimePrefix(requestedAt);
		const startedAt = Date.now();
		const isTimeUp = () => Date.now() - startedAt >= STEP_TIME_LIMIT;

		{ // Delete notes
			const pinings = await this.userNotePiningsRepository.findBy({ userId });
			const piningNoteIds = pinings.map(pining => pining.noteId); // pining.note always undefined (bug?)
			let federatedAt: number | null = null;

			while (true) {
				const notes = await this.notesRepository.find({
					where: {
						userId,
						visibility: In(['public', 'home', 'followers']),
						id: And(Not(In(piningNoteIds)), LessThan(untilId)),
					},
					take: NOTES_PER_QUERY,
					// 新しい順に消す。自分の投稿のリノートより先に元の投稿を消すと、リノートの取り消し（Undo）を送れなくなる
					order: {
						id: -1,
					},
				});

				if (notes.length === 0) break;

				for (const note of notes) {
					// 連合に出ない投稿は連絡を伴わないので、速さを抑えない
					if (!note.localOnly) {
						if (federatedAt != null) {
							return await this.continueAt(job, token, federatedAt + FEDERATED_DELETE_INTERVAL, state.progressed);
						}

						const rest = await this.getRestTime();
						if (rest > 0) return await this.continueAt(job, token, Date.now() + rest, state.progressed);

						federatedAt = Date.now();
					}

					await this.noteDeleteService.delete(user, note, false, user);
					state.progressed = true;

					if (isTimeUp()) {
						return await this.continueAt(job, token, federatedAt != null ? federatedAt + FEDERATED_DELETE_INTERVAL : Date.now(), state.progressed);
					}
				}
			}
		}

		// Delete files
		while (true) {
			const files = await this.findFilesToDelete(userId, untilId);
			if (files.length === 0) break;

			for (const file of files) {
				await this.driveService.deleteFileSync(file);
				state.progressed = true;

				if (isTimeUp()) return await this.continueAt(job, token, Date.now(), state.progressed);
			}
		}

		// 最後の回の間にもう一度依頼されていたら、その時刻までの分を続ける
		const latest = await this.queueService.dbQueue.getJob(job.id);
		if (latest?.data.requestedAt > requestedAt) {
			return await this.continueAt(job, token, Date.now(), state.progressed);
		}

		this.logger.succ(`All of notes and files deleted: ${userId}`);
		await this.sendEmail(job, user);
		await this.redisForJobQueue.set(this.queueService.getTruncateAccountDoneKey(job.id), requestedAt, 'EX', 60)
			.catch(() => { /* 同じ範囲をもう一度見て、メールが 2 通になるだけ */ });

		return `[${userId}] Account notes and drives are truncated`;
	}

	/** 残した投稿（固定した投稿・ダイレクト・依頼より後の投稿）が使っていないファイル。ノートを消し終えてから呼ぶ */
	private async findFilesToDelete(userId: MiUser['id'], untilId: string) {
		const notes = await this.notesRepository.createQueryBuilder('note')
			.select('note.fileIds', 'fileIds')
			.where('note.userId = :userId', { userId })
			.andWhere('note.fileIds != \'{}\'')
			.getRawMany<{ fileIds: string[] }>();
		const keepFileIds = [...new Set(notes.flatMap(note => note.fileIds))];

		return await this.driveFilesRepository.createQueryBuilder('file')
			.where('file.userId = :userId', { userId })
			.andWhere('file.id < :untilId', { untilId })
			.andWhere('file.id != ALL(CAST(:keepFileIds AS varchar[]))', { keepFileIds })
			.orderBy('file.id', 'ASC')
			.take(FILES_PER_QUERY)
			.getMany();
	}

	/**
	 * 配送の待ちが多いときに休む長さ（ミリ秒）。休まなくてよければ 0。
	 *
	 * 境目は、配送の worker が 1 秒に送り出す上限（deliverJobPerSec）の 1 秒分。待ちがこれ以下なら、
	 * 前に消した投稿の連絡はほぼ送り終えていて、次の 1 件を足しても、ほかの人の配送が待つのは
	 * 「1 秒 + 投稿 1 件分」までで済む。境目を大きくすると、その分だけほかの人の配送が常に遅れる。
	 * 再送待ち（delayed）は、止まっているサーバーがあると何日も残るので数えない。
	 */
	private async getRestTime(): Promise<number> {
		const perSec = this.config.deliverJobPerSec ?? 128;
		const waiting = await this.queueService.deliverQueue.getJobCountByTypes('waiting', 'prioritized');
		if (waiting <= perSec) return 0;
		// 上限の速さで送り切れるころに見に来る
		return Math.min(Math.ceil(waiting / perSec) * 1000, MAX_REST);
	}

	/** 残りを timestamp からの回に回し、worker を空ける */
	private async continueAt(job: Bull.Job<DbUserTruncateJobData>, token: string | undefined, timestamp: number, progressed: boolean): Promise<never> {
		if (progressed) await this.resetFailureCount(job);

		await job.moveToDelayed(timestamp, token);
		throw new Bull.DelayedError();
	}

	/**
	 * BullMQ は、失敗（atm）と、プロセスが落ちたこと（stc）の回数を、ジョブが終わるまで足し続ける。
	 * 何時間も続く間に離れて起きた分が積もって打ち切られないよう、先へ進めたら数え直す。同じ所で続けて失敗したときは、上限で終わる
	 */
	private async resetFailureCount(job: Bull.Job<DbUserTruncateJobData>): Promise<void> {
		if (job.attemptsMade === 0 && job.stalledCounter === 0) return;
		await this.redisForJobQueue.hdel(this.queueService.dbQueue.toKey(job.id!), 'atm', 'stc');
		// 今の回を打ち切るかは、手元の回数で決まる
		job.attemptsMade = 0;
	}

	// Send email notification
	private async sendEmail(job: Bull.Job<DbUserTruncateJobData>, user: MiUser): Promise<void> {
		// 完了を記録する前に落ちて再実行されても 2 通目を送らないよう、先に印を付ける
		if (typeof job.progress === 'object' && 'notified' in job.progress) return;

		const profile = await this.userProfilesRepository.findOneByOrFail({ userId: user.id });
		await job.updateProgress({ notified: true });
		if (profile.email && profile.emailVerified) {
			this.emailService.sendTemplateEmail(profile.email, { kind: 'account-truncated' }, profile.lang)
				.catch(err => this.logger.error(`Failed to send an email: ${err}`));
		}
	}
}
