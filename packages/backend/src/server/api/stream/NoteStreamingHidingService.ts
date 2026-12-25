/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { NoteEntityService, type ChannelVisibilityNote, type SharedLoad } from '@/core/entities/NoteEntityService.js';
import { deepClone } from '@/misc/clone.js';
import { isRenotePacked, isQuotePacked } from '@/misc/is-renote.js';
import type { Packed } from '@/misc/json-schema.js';
import type { MiUser } from '@/models/User.js';
import type { GlobalEvents } from '@/core/GlobalEventService.js';
import type { MiMeta } from '@/models/_.js';

/**
 * 旗鯖fork: pack() が作った完全なノートを、チャンネルの判定用の節に写す。
 * pack() はチャンネル外の channelId を省くので、ここで「チャンネル外」と明示する。省いたままだと「未取得」とみなされ、接続ごとに DB を引く。
 * 欠けの意味が違う noteStream の更新イベント（canReceiveUpdates）には使わない。使うと非公開チャンネルの投稿が漏れうる。
 */
function toChannelVisibilityNote(note: Packed<'Note'>): ChannelVisibilityNote {
	// pack() は replyId と renoteId を必ず載せる（無ければ null）。どちらかが欠けた物は完全なノートではないので、未取得のまま DB で確かめる。
	const isComplete = note.replyId !== undefined && note.renoteId !== undefined;
	return {
		id: note.id,
		userId: note.userId,
		channelId: note.channelId ?? (isComplete ? null : undefined),
		replyId: note.replyId,
		renoteId: note.renoteId,
		// pack() が省いた先祖は undefined のままにし、判定側が DB で確かめる。
		reply: note.reply && toChannelVisibilityNote(note.reply),
		renote: note.renote && toChannelVisibilityNote(note.renote),
	};
}

/** Streamにおいて、ノートを隠す（hideNote）を適用するためのService */
@Injectable()
export class NoteStreamingHidingService {
	/**
	 * 旗鯖fork: 更新イベント 1 件ごとの投稿者の行。イベントは同じ物が全接続に渡るので、それを鍵にして 1 回だけ引く。
	 * 次のイベントは別の物なので、必ず引き直す。閲覧者ごとの判定は共有しない。
	 */
	private updateAuthors = new WeakMap<GlobalEvents['note']['payload']['body'], SharedLoad<MiUser | null>>();

	constructor(
		@Inject(DI.meta)
		private meta: MiMeta,

		private noteEntityService: NoteEntityService,
	) {}

	@bindThis
	public async canReceiveUpdates(note: GlobalEvents['note']['payload']['body'], meId: MiUser['id'] | null): Promise<boolean> {
		// Deleted roots cannot restore missing references from the DB. Reject incomplete snapshots.
		if (note.userHost === undefined || note.channelId === undefined || note.replyId === undefined || note.renoteId === undefined) return false;
		let author = this.updateAuthors.get(note);
		if (author == null) this.updateAuthors.set(note, author = {});
		return await this.noteEntityService.isVisibleForMe(note, meId, { author });
	}

	private collectRenoteChain(note: Packed<'Note'>): Packed<'Note'>[] {
		const renoteChain: Packed<'Note'>[] = [];

		for (let current: Packed<'Note'> | null | undefined = note; current != null; current = current.renote) {
			renoteChain.push(current);
			// A quote has its own content. Its hidden source must not suppress a
			// renote of that otherwise visible quote.
			if (!isRenotePacked(current) || isQuotePacked(current)) break;
		}

		return renoteChain;
	}

	/**
	 * ストリーミング配信用にノートの内容を隠す（あるいはそもそも送信しない）判定及び処理を行う。
	 *
	 * 隠す処理が必要な場合は元のノートをクローンして変更を適用したものを返し、
	 * 送信すべきでない場合は `null` を返す。
	 * 変更が不要な場合は元のノートの参照をそのまま返す。
	 *
	 * @param note - 処理対象のノート（pack() が作った完全な物に限る）
	 * @param meId - 閲覧者のユーザー ID （未ログインの場合は `null`）
	 * @returns 配信するノートオブジェクト、または配信スキップの場合は `null`
	 */
	@bindThis
	public async filter(note: Packed<'Note'>, meId: MiUser['id'] | null): Promise<Packed<'Note'> | null> {
		if (meId == null) {
			if (this.meta.ugcVisibilityForVisitor === 'none') return null;
			if (this.meta.ugcVisibilityForVisitor === 'local' && note.user.host != null) return null;
		}
		if (!await this.noteEntityService.isChannelVisibleForMe(toChannelVisibilityNote(note), meId)) return null;

		// The fork packs detailed replies as well as renotes. Inspect every
		// attached note, not only the root renote chain and its immediate replies.
		const notes: Packed<'Note'>[] = [];
		const pending = [note];
		while (pending.length > 0) {
			const current = pending.pop()!;
			notes.push(current);
			if (current.reply) pending.push(current.reply);
			if (current.renote) pending.push(current.renote);
		}
		// 旗鯖fork: この 1 人・この 1 件の判定の間だけ、管理者かどうかを共有する。
		const iAmAdministrator: SharedLoad<boolean> = {};
		const decisions = await Promise.all(notes.map(n => this.noteEntityService.shouldHideNote(n, meId, {
			channelVisibilityChecked: true,
			iAmAdministrator,
			// 旗鯖fork: pack() が返信先のそのまた返信先を省いた所。「自分への返信なら見せる」を同じに判定するために渡す。
			omittedReply: n.replyId != null && n.reply === undefined ? {} : undefined,
		})));
		if (!decisions.some(Boolean)) return note;
		const shouldHide = new Map(notes.map((n, i) => [n, decisions[i]]));

		const renoteChain = this.collectRenoteChain(note);
		if (renoteChain.some(n => shouldHide.get(n)) && renoteChain.some(n => isRenotePacked(n) && !isQuotePacked(n))) {
			// A hidden reply alone must not suppress an otherwise visible pure renote.
			return null;
		}

		const clonedNote = deepClone(note);
		const clonedPairs = [{ original: note, cloned: clonedNote }];
		while (clonedPairs.length > 0) {
			const { original, cloned } = clonedPairs.pop()!;
			if (shouldHide.get(original)) this.noteEntityService.hideNote(cloned);
			if (original.reply && cloned.reply) clonedPairs.push({ original: original.reply, cloned: cloned.reply });
			if (original.renote && cloned.renote) clonedPairs.push({ original: original.renote, cloned: cloned.renote });
		}

		return clonedNote;
	}
}
