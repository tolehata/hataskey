/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { MiUserListMembership, UserListMembershipsRepository, UserListsRepository } from '@/models/_.js';
import type { Packed } from '@/misc/json-schema.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { isRenotePacked, isQuotePacked } from '@/misc/is-renote.js';
import type { JsonObject } from '@/misc/json-value.js';
import Channel, { type MiChannelService } from '../channel.js';

class UserListChannel extends Channel {
	public readonly chName = 'userList';
	public static shouldShare = false;
	public static requireCredential = false as const;
	private listId: string;
	private membershipsMap: Record<string, Pick<MiUserListMembership, 'withReplies'> | undefined> = {};
	private listUsersFetchCount = 0;
	private isListDeleted = false;
	private withFiles: boolean;
	private withRenotes: boolean;

	constructor(
		private userListsRepository: UserListsRepository,
		private userListMembershipsRepository: UserListMembershipsRepository,
		private noteEntityService: NoteEntityService,

		id: string,
		connection: Channel['connection'],
	) {
		super(id, connection);
		//this.updateListUsers = this.updateListUsers.bind(this);
		//this.onNote = this.onNote.bind(this);
	}

	@bindThis
	public async init(params: JsonObject): Promise<boolean> {
		if (typeof params.listId !== 'string') return false;
		this.listId = params.listId;
		this.withFiles = !!(params.withFiles ?? false);
		this.withRenotes = !!(params.withRenotes ?? true);

		// Check existence and owner
		const listExist = await this.userListsRepository.exists({
			where: {
				id: this.listId,
				userId: this.user!.id,
			},
		});
		if (!listExist) return false;

		// Subscribe stream
		this.subscriber.on(`userListStream:${this.listId}`, this.onListEvent);

		this.subscriber.on('notesStream', this.onNote);

		// 初回。以降はイベントを受けたときだけ読み直す
		this.updateListUsers();

		return true;
	}

	@bindThis
	private onListEvent(data: GlobalEvents['userList']['payload']) {
		if (data.type === 'internalListDeleted') {
			// リストが削除されたら、以降のノートを配信しない
			this.isListDeleted = true;
			this.listUsersFetchCount++;
			this.membershipsMap = {};
			return;
		}

		// 所属の読み直しは、メンバーシップの変更時に必ず発行される internalMembershipUpdated だけをきっかけにする
		if (data.type === 'internalMembershipUpdated') {
			this.updateListUsers();
			return;
		}

		// クライアントに転送するのはメンバーの追加・削除のみ
		if (data.type === 'userAdded' || data.type === 'userRemoved') {
			this.send(data);
		}
	}

	@bindThis
	private async updateListUsers() {
		const fetchCount = ++this.listUsersFetchCount;

		let memberships: Pick<MiUserListMembership, 'userId' | 'withReplies'>[];
		try {
			memberships = await this.userListMembershipsRepository.find({
				where: {
					userListId: this.listId,
				},
				select: { userId: true, withReplies: true },
			});
		} catch {
			// 取得に失敗した場合は何もしない
			return;
		}

		// 読み込み中に次の読み込みが始まっていれば古い結果は使わない
		if (fetchCount !== this.listUsersFetchCount) return;

		const membershipsMap: Record<string, Pick<MiUserListMembership, 'withReplies'> | undefined> = {};
		for (const membership of memberships) {
			membershipsMap[membership.userId] = {
				withReplies: membership.withReplies,
			};
		}
		this.membershipsMap = membershipsMap;
	}

	// 旗鯖fork: 上流 2026.12.0 は基底の Channel の isNoteVisibleForMe を使うが、こちらの Channel には無いので同じ判定をここに持つ。
	// QueryService.generateVisibilityQuery の判定と合わせること
	private isNoteVisibleForMe(note: Packed<'Note'>): boolean {
		const meId = this.user?.id ?? null;

		if (note.visibility === 'specified') {
			if (meId == null) return false;
			if (meId === note.userId) return true;
			return note.visibleUserIds?.some(id => meId === id) ?? false;
		}

		if (note.visibility === 'followers') {
			if (meId == null) return false;
			if (meId === note.userId) return true;
			if (note.reply && meId === note.reply.userId) return true;
			if (note.mentions?.some(id => meId === id)) return true;
			return Object.hasOwn(this.following, note.userId);
		}

		return true;
	}

	@bindThis
	private async onNote(note: Packed<'Note'>) {
		const isMe = this.user!.id === note.userId;

		// チャンネル投稿は無視する
		if (note.channelId) return;

		if (this.withFiles && (note.fileIds == null || note.fileIds.length === 0)) return;

		if (!Object.hasOwn(this.membershipsMap, note.userId)) return;

		if (note.visibility === 'followers') {
			if (!isMe && !Object.hasOwn(this.following, note.userId)) return;
		} else if (note.visibility === 'specified') {
			if (!note.visibleUserIds!.includes(this.user!.id)) return;
		}

		if (note.reply) {
			const reply = note.reply;
			// 「チャンネル接続主への返信」「チャンネル接続主が行った返信」「投稿者の投稿者自身への返信」は、設定にかかわらず対象
			if (reply.userId !== this.user!.id && !isMe && reply.userId !== note.userId) {
				// それ以外の返信は「返信を含める」が有効なメンバーのものだけを対象とし、自分が見られない投稿への返信は弾く
				if (!this.membershipsMap[note.userId]?.withReplies) return;
				if (!this.isNoteVisibleForMe(reply)) return;
			}
		}

		if (isRenotePacked(note) && !isQuotePacked(note) && !this.withRenotes) return;

		if (this.isNoteMutedOrBlocked(note)) return;

		let noteToSend = note;
		if (this.user && isRenotePacked(note) && !isQuotePacked(note)) {
			if (note.renote) {
				const myRenoteReaction = await this.noteEntityService.populateMyReaction(note.renote, this.user.id);
				// The stream event is shared by other viewers until asynchronous delivery.
				noteToSend = { ...note, renote: { ...note.renote, myReaction: myRenoteReaction } };
			}
		}

		// 処理中にリストが削除されていれば送らない
		if (this.isListDeleted) return;

		await this.sendNote(noteToSend, () => !this.isListDeleted);
	}

	@bindThis
	public dispose() {
		// Unsubscribe events
		this.subscriber.off(`userListStream:${this.listId}`, this.onListEvent);
		this.subscriber.off('notesStream', this.onNote);
	}
}

@Injectable()
export class UserListChannelService implements MiChannelService<false> {
	public readonly shouldShare = UserListChannel.shouldShare;
	public readonly requireCredential = UserListChannel.requireCredential;
	public readonly kind = UserListChannel.kind;

	constructor(
		@Inject(DI.userListsRepository)
		private userListsRepository: UserListsRepository,

		@Inject(DI.userListMembershipsRepository)
		private userListMembershipsRepository: UserListMembershipsRepository,

		private noteEntityService: NoteEntityService,
	) {
	}

	@bindThis
	public create(id: string, connection: Channel['connection']): UserListChannel {
		return new UserListChannel(
			this.userListsRepository,
			this.userListMembershipsRepository,
			this.noteEntityService,
			id,
			connection,
		);
	}
}
