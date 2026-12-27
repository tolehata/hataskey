/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import * as Bull from 'bullmq';
import { IsNull, Not } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { NotesRepository, UsersRepository } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import type Logger from '@/logger.js';
import { bindThis } from '@/decorators.js';
import { IdService } from '@/core/IdService.js';
import { NoteDeleteService } from '@/core/NoteDeleteService.js';
import { QueueService } from '@/core/QueueService.js';
import { FEDERATED_DELETE_INTERVAL, getDeliverRestTime } from '../federated-delete-pace.js';
import { QueueLoggerService } from '../QueueLoggerService.js';
import type { AutoDeleteNotesStepJobData } from '../types.js';

// 旗鯖fork: 前は notes の行を直接消していて、ほかのサーバーに削除を伝えず、相手に投稿が残っていた。
// ふつうの削除と同じ処理を通し、連合に出る投稿は、全員分を合わせて 1 秒に 1 件ずつ消す。

/** 1 人について、1 回の実行（1 日）で消す件数の上限 */
const MAX_NOTES_PER_USER = 1000;
/** 1 回の処理を区切る時間。systemDaily の worker は同時に 1 つしか動かないので、短く保つ */
const STEP_TIME_LIMIT = 2000;
const NOTES_PER_QUERY = 20;
const DAY = 1000 * 60 * 60 * 24;

@Injectable()
export class AutoDeleteNotesProcessorService {
	private logger: Logger;

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private idService: IdService,
		private queueLoggerService: QueueLoggerService,
		private noteDeleteService: NoteDeleteService,
		private queueService: QueueService,
	) {
		this.logger = this.queueLoggerService.logger.createSubLogger('auto-delete-notes');
	}

	/** 毎日の起動。消すのは続きのジョブ（processStep）で行う。前の日の分がまだ終わっていなければ、何もしない */
	@bindThis
	public async process(): Promise<string> {
		const users = await this.usersRepository.find({
			where: { autoDeleteNotesAfterDays: Not(IsNull()) },
			select: { id: true },
			order: { id: 'ASC' },
		});
		if (users.length === 0) return 'No users with auto-delete settings';

		await this.queueService.createAutoDeleteNotesStepJob({ userIds: users.map(user => user.id), count: 0 });
		return `${users.length} users with auto-delete settings`;
	}

	/** 数秒以内の 1 回分だけを進め、残りがあれば自分のジョブを後の時刻へ回す（DelayedError） */
	@bindThis
	public async processStep(job: Bull.Job<AutoDeleteNotesStepJobData>, token?: string): Promise<void> {
		const state = { ...job.data, userIds: [...job.data.userIds] };
		const startedAt = Date.now();
		let federatedAt: number | null = null;

		const continueAt = async (timestamp: number): Promise<never> => {
			await job.updateData(state);
			await job.moveToDelayed(timestamp, token);
			throw new Bull.DelayedError();
		};

		while (state.userIds.length > 0) {
			// 途中で設定を変えたり止めたりしたら、すぐに従う
			const user = await this.usersRepository.findOneBy({ id: state.userIds[0] });
			const notes = user != null && state.count < MAX_NOTES_PER_USER ? await this.findNotes(user, state.untilId) : [];

			for (const note of notes) {
				if (state.count >= MAX_NOTES_PER_USER) break;

				// 連合に出ない投稿は連絡を伴わないので、速さを抑えない
				if (!note.localOnly) {
					if (federatedAt != null) return await continueAt(federatedAt + FEDERATED_DELETE_INTERVAL);

					const rest = await getDeliverRestTime(this.config, this.queueService.deliverQueue);
					if (rest > 0) return await continueAt(Date.now() + rest);

					federatedAt = Date.now();
				}

				try {
					await this.noteDeleteService.delete(user!, note, false, user!);
				} catch (error) {
					// 1 件の失敗で全体を止めない。残った投稿は次の日にもう一度消す
					this.logger.error(`Failed to delete note ${note.id}: ${error}`);
				}
				state.untilId = note.id;
				state.count++;

				if (Date.now() - startedAt >= STEP_TIME_LIMIT) {
					return await continueAt(federatedAt != null ? federatedAt + FEDERATED_DELETE_INTERVAL : Date.now());
				}
			}

			if (notes.length === 0 || state.count >= MAX_NOTES_PER_USER) {
				if (state.count > 0) this.logger.info(`Processed ${state.count} notes of user ${state.userIds[0]}`);
				state.userIds.shift();
				state.untilId = undefined;
				state.count = 0;
			}
		}

		this.logger.succ('Auto-delete notes process completed.');
	}

	/**
	 * 新しい順に返す。自分の投稿へのリノートや返信より先に元の投稿を消すと、
	 * それらの行も一緒に消えて、ほかのサーバーに削除を伝えられなくなる
	 */
	private async findNotes(user: MiUser, untilId: string | undefined) {
		const days = user.autoDeleteNotesAfterDays;
		// 削除中のアカウントのノートは、アカウントの削除の処理が消す。
		// 凍結中は相手のサーバーに削除を伝えても効かないので、解除されるまで消さない
		if (days == null || days <= 0 || user.isDeleted || user.isSuspended) return [];

		const query = this.notesRepository.createQueryBuilder('note')
			.where('note.userId = :userId', { userId: user.id })
			.andWhere('note.id < :deleteBeforeId', { deleteBeforeId: this.idService.genTimePrefix(Date.now() - days * DAY) });
		if (untilId != null) query.andWhere('note.id < :untilId', { untilId });
		if (user.autoDeleteKeepFavorites) {
			query.andWhere('NOT EXISTS (SELECT 1 FROM note_favorite WHERE "noteId" = note.id)');
		}
		return await query.orderBy('note.id', 'DESC').limit(NOTES_PER_QUERY).getMany();
	}
}
