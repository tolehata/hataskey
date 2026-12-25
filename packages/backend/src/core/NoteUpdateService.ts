/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { note as noteUtils } from 'cherrypick-js';
import { RoleService } from '@/core/RoleService.js';
import { validateAiUsage } from '@/misc/ai-usage.js';
import { setImmediate } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import * as mfm from 'mfm-js';
import { MiNote } from '@/models/Note.js';
import type { NotesRepository, UsersRepository } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import { RelayService } from '@/core/RelayService.js';
import { DI } from '@/di-symbols.js';
import ActiveUsersChart from '@/core/chart/charts/active-users.js';
import { CustomEmojiService } from '@/core/CustomEmojiService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { QueueService } from '@/core/QueueService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { deliverNoteActivity } from '@/core/activitypub/note-delivery.js';
import { ApDeliverManagerService } from '@/core/activitypub/ApDeliverManagerService.js';
import { getNoteDisplayText } from '@/misc/get-note-display-text.js';
import { bindThis } from '@/decorators.js';
import { DB_MAX_NOTE_TEXT_LENGTH } from '@/const.js';
import Logger from '@/logger.js';
import { SearchService } from '@/core/SearchService.js';
import { UtageService } from '@/core/UtageService.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { MiDriveFile } from '@/models/_.js';
import { MiPoll, IPoll } from '@/models/Poll.js';
import { concat } from '@/misc/prelude/array.js';
import { extractHashtags } from '@/misc/extract-hashtags.js';
import { extractCustomEmojisFromMfm } from '@/misc/extract-custom-emojis-from-mfm.js';
import { NoteHistorySerivce } from './NoteHistoryService.js';

const logger = new Logger('note/update');

type Option = {
	updatedAt?: Date | null;
	files?: MiDriveFile[] | null;
	name?: string | null;
	text?: string | null;
	aiUsage?: MiNote['aiUsage'];
	disableRightClick?: boolean | null;
	cw?: string | null;
	apHashtags?: string[] | null;
	apEmojis?: string[] | null;
	poll?: IPoll | null;
	deleteAt?: Date | null;
};

@Injectable()
export class NoteUpdateService implements OnApplicationShutdown {
	#shutdownController = new AbortController();

	constructor(
		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private userEntityService: UserEntityService,
		private globalEventService: GlobalEventService,
		private queueService: QueueService,
		private relayService: RelayService,
		private apDeliverManagerService: ApDeliverManagerService,
		private apRendererService: ApRendererService,
		private searchService: SearchService,
		private activeUsersChart: ActiveUsersChart,
		private noteHistoryService: NoteHistorySerivce,
		private utageService: UtageService,
		private customEmojiService: CustomEmojiService,
		private roleService: RoleService,
	) { }

	@bindThis
	public async update(user: {
		id: MiUser['id'];
		username: MiUser['username'];
		host: MiUser['host'];
		isBot: MiUser['isBot'];
	}, data: Option, note: MiNote, silent = false): Promise<MiNote | null> {
		// A legacy client omitting the field cannot silently drop a declaration.
		if (data.aiUsage === undefined) data.aiUsage = note.aiUsage;
		if (data.aiUsage != null || note.aiUsage != null) {
			const allowed = note.userId === user.id && user.host == null && (await this.roleService.getUserPolicies(user.id)).canUseAiUsage === true;
			validateAiUsage(data.aiUsage, allowed, user.id, data.text, data.files, note.aiUsage);
		}
		if (data.updatedAt == null) data.updatedAt = new Date();

		if (data.text) {
			if (data.text.length > DB_MAX_NOTE_TEXT_LENGTH) {
				data.text = data.text.slice(0, DB_MAX_NOTE_TEXT_LENGTH);
			}
			data.text = data.text.trim();
		} else {
			data.text = null;
		}

		let tags = data.apHashtags;
		let emojis = data.apEmojis;

		// Parse MFM if needed
		if (!tags || !emojis) {
			const tokens = data.text ? mfm.parse(data.text)! : [];
			const cwTokens = data.cw ? mfm.parse(data.cw)! : [];
			const choiceTokens = data.poll && data.poll.choices
				? concat(data.poll.choices.map(choice => mfm.parse(choice)!))
				: [];

			const combinedTokens = tokens.concat(cwTokens).concat(choiceTokens);

			tags = data.apHashtags ?? extractHashtags(combinedTokens);

			emojis = data.apEmojis ?? extractCustomEmojisFromMfm(combinedTokens);
		}

		tags = tags.filter(tag => Array.from(tag ?? '').length <= 128).splice(0, 32);

		const updatedNote = await this.updateNote(user, note, data, tags, emojis);

		if (updatedNote) {
			setImmediate('post updated', { signal: this.#shutdownController.signal }).then(
				() => this.postNoteUpdated(updatedNote, user, silent),
				() => { /* aborted, ignore this */ },
			);
		}

		return updatedNote;
	}

	@bindThis
	private async updateNote(user: {
		id: MiUser['id']; host: MiUser['host'];
	}, note: MiNote, data: Option, tags: string[], emojis: string[]): Promise<MiNote | null> {
		const updatedAtHistory = note.updatedAtHistory ? note.updatedAtHistory : [];

		const values = new MiNote({
			updatedAt: data.updatedAt,
			fileIds: data.files ? data.files.map(file => file.id) : [],
			text: data.text,
			// 旗鯖fork: 題名は表示に使う（NoteEntityService の【題名】）ので、連合先での編集を反映する。渡されない編集（ローカル）では変えない
			...(data.name !== undefined ? { name: data.name?.slice(0, 256) ?? null } : {}),
			hasPoll: data.poll != null,
			cw: data.cw ?? null,
			tags: tags.map(tag => normalizeTag(tag)),
			emojis,
			aiUsage: data.aiUsage ?? null,
			disableRightClick: data.disableRightClick!,
			attachedFileTypes: data.files ? data.files.map(file => file.type) : [],
			updatedAtHistory: [...updatedAtHistory, new Date()],
			deleteAt: data.deleteAt!,
		});

		// 投稿を更新
		try {
			const originalPoll = note.hasPoll
				? await this.db.getRepository(MiPoll).findOneBy({ noteId: note.id }).then(poll =>
					poll ? {
						choices: poll.choices,
						multiple: poll.multiple,
						expiresAt: poll.expiresAt,
					} : null,
				)
				: null;

			// 旗鯖fork: CherryPick のノートのイベントは廃止した
			// Start transaction for any poll changes
			const utageCandidate = this.utageService.isCandidate(note);
			let utageChange: Awaited<ReturnType<UtageService['onNoteUpdatedInTransaction']>> = null;
			const needsTransaction = note.hasPoll || values.hasPoll || utageCandidate;

			if (needsTransaction) {
				await this.db.transaction(async transactionalEntityManager => {
					const utageSession = utageCandidate ? await this.utageService.lock(transactionalEntityManager, note.id) : null;
					await transactionalEntityManager.update(MiNote, { id: note.id }, values);
					utageChange = await this.utageService.onNoteUpdatedInTransaction(transactionalEntityManager, note, { ...note, text: values.text, cw: values.cw }, utageSession);

					if (note.hasPoll && values.hasPoll) {
						const old_poll = await transactionalEntityManager.findOneBy(MiPoll, { noteId: note.id });
						if (old_poll && (old_poll.choices.toString() !== data.poll!.choices.toString() || old_poll.multiple !== data.poll!.multiple)) {
							await transactionalEntityManager.delete(MiPoll, { noteId: note.id });
							const poll = new MiPoll({
								noteId: note.id,
								choices: data.poll!.choices,
								expiresAt: data.poll!.expiresAt,
								multiple: data.poll!.multiple,
								votes: new Array(data.poll!.choices.length).fill(0),
								noteVisibility: note.visibility,
								userId: user.id,
								userHost: user.host,
							});
							await transactionalEntityManager.insert(MiPoll, poll);
						}
					} else if (!note.hasPoll && values.hasPoll) {
						const poll = new MiPoll({
							noteId: note.id,
							choices: data.poll!.choices,
							expiresAt: data.poll!.expiresAt,
							multiple: data.poll!.multiple,
							votes: new Array(data.poll!.choices.length).fill(0),
							noteVisibility: note.visibility,
							userId: user.id,
							userHost: user.host,
						});
						await transactionalEntityManager.insert(MiPoll, poll);
					} else if (note.hasPoll && !values.hasPoll) {
						// Remove poll
						await transactionalEntityManager.delete(MiPoll, { noteId: note.id });
					}
				});
			} else {
				await this.notesRepository.update({ id: note.id }, values);
			}

			if (utageChange) await this.utageService.afterCommit([utageChange]);
			await this.noteHistoryService.recordHistory(values, note, originalPoll, { updatedAt: data.updatedAt });

			return await this.notesRepository.findOneBy({ id: note.id });
		} catch (e) {
			logger.error('Failed to update a note');

			throw e;
		}
	}

	@bindThis
	private async postNoteUpdated(note: MiNote, user: {
		id: MiUser['id'];
		username: MiUser['username'];
		host: MiUser['host'];
		isBot: MiUser['isBot'];
	}, silent: boolean) {
		if (!silent) {
			if (this.userEntityService.isLocalUser(user)) this.activeUsersChart.write(user);

			if (note.deleteAt) {
				const delay = note.deleteAt.getTime() - Date.now();
				await this.queueService.scheduledNoteDeleteQueue.remove(note.id);
				await this.queueService.scheduledNoteDeleteQueue.add(note.id, {
					noteId: note.id,
				}, {
					delay,
					removeOnComplete: true,
				});
			}

			let emojis: Record<string, string> | undefined;
			if (user.host != null) {
				try {
					emojis = note.emojis.length === 0 ? {} : await this.customEmojiService.populateEmojis(note.emojis, user.host);
				} catch (error) {
					logger.warn({
						message: 'Failed to resolve remote emojis for a note update',
						attributes: { noteId: note.id },
						error,
					});
				}
			}
			const text = getNoteDisplayText(note); // 旗鯖fork: 表示中の画面から題名と元の URL が消えないよう、取得のときと同じ本文を送る
			this.globalEventService.publishNoteStream(note, 'updated', {
				cw: note.cw,
				text: text == null ? null : noteUtils.aiText(text, note.aiUsage, false),
				aiUsage: note.aiUsage ?? null,
				updatedAt: note.updatedAt,
				...(emojis == null ? {} : { emojis }),
				disableRightClick: note.disableRightClick,
				deleteAt: note.deleteAt,
			});

			//#region AP deliver
			if (this.userEntityService.isLocalUser(user) && !note.localOnly) {
				await deliverNoteActivity(note, user, {
					users: this.usersRepository, entities: this.userEntityService,
					manager: this.apDeliverManagerService, relay: this.relayService, renderer: this.apRendererService,
				});
			}
			//#endregion
		}

		// Register to search database
		this.reIndex(note);
	}

	@bindThis
	private reIndex(note: MiNote) {
		if (note.text == null && note.cw == null) return;

		this.searchService.unindexNote(note);
		this.searchService.indexNote(note);
	}

	@bindThis
	public dispose(): void {
		this.#shutdownController.abort();
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
