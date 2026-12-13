/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレへ同時投稿した写しの対応を持つ。署名と送信は端末で行うので、ここは対応の記録だけを扱う。
 */
import { Inject, Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { IdService } from '@/core/IdService.js';
import type { HataConcrntCopiesRepository, NotesRepository } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import type { MiHataConcrntCopy } from '@/models/HataConcrntCopy.js';

export class HataConcrntCopyError extends Error {
	constructor(public reason: 'noSuchNote' | 'notCrosspostable' | 'conflict' | 'noSuchCopy' | 'invalidMessageUri') {
		super(reason);
	}
}

/**
 * 同時投稿で端末の publish が作る投稿の鍵の形（cckv://<ccid>/concrnt.world/profiles/<プロフィール>/posts/<CDID>）。
 * 端末はこの行を見て、その利用者の鍵でコンカレの記録を消すので、投稿の鍵より広いもの（プロフィール・リスト・ほかの人の記録）は受け付けない。
 */
const CONCRNT_POST_KEY = /^cckv:\/\/(con1[0-9a-z]{38})\/concrnt\.world\/profiles\/([^/?#\\\s]{1,128})\/posts\/[0-9a-z]{1,64}$/;

/** messageUri が、その ccid とプロフィールの投稿の鍵か */
export function isHataConcrntPostKey(messageUri: string, ccid: string, profile: string): boolean {
	const match = CONCRNT_POST_KEY.exec(messageUri);
	return match != null && match[1] === ccid && match[2] === profile;
}

export type HataConcrntCopyInput = {
	noteId: string;
	ccid: string;
	domain: string;
	profile: string;
	messageUri: string;
	mediaUris: string[];
};

export type HataConcrntPendingKind = 'delete-requested' | 'note-deleted' | 'kept';

@Injectable()
export class HataConcrntCopyService {
	constructor(
		@Inject(DI.hataConcrntCopiesRepository)
		private hataConcrntCopiesRepository: HataConcrntCopiesRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		private idService: IdService,
	) {}

	@bindThis
	public async create(me: MiUser['id'], input: HataConcrntCopyInput): Promise<MiHataConcrntCopy> {
		const note = await this.notesRepository.findOneBy({ id: input.noteId });
		if (note == null || note.userId !== me) throw new HataConcrntCopyError('noSuchNote');
		// コンカレへ出せるのは、公開・連合あり・CW なし・チャンネルなしのノートだけ
		if (note.visibility !== 'public' || note.localOnly || note.cw !== null || note.channelId !== null) {
			throw new HataConcrntCopyError('notCrosspostable');
		}
		if (!isHataConcrntPostKey(input.messageUri, input.ccid, input.profile)) throw new HataConcrntCopyError('invalidMessageUri');

		const existing = await this.show(me, input.noteId);
		if (existing) return this.sameOrConflict(existing, input);

		const now = new Date();
		const row: MiHataConcrntCopy = {
			id: this.idService.gen(now.getTime()),
			userId: me,
			user: null,
			noteId: input.noteId,
			ccid: input.ccid,
			domain: input.domain,
			profile: input.profile,
			messageUri: input.messageUri,
			mediaUris: input.mediaUris,
			state: 'sent',
			noteDeletedAt: null,
			createdAt: now,
			updatedAt: now,
		};
		try {
			await this.hataConcrntCopiesRepository.insert(row);
		} catch (err) {
			// 同時に 2 つ来たとき、後から来た方は一意の索引で弾かれる。先に入った行と照らす
			if ((err as { code?: string }).code === '23505') {
				const raced = await this.show(me, input.noteId);
				if (raced) return this.sameOrConflict(raced, input);
			}
			throw err;
		}
		return row;
	}

	@bindThis
	private sameOrConflict(existing: MiHataConcrntCopy, input: HataConcrntCopyInput): MiHataConcrntCopy {
		if (existing.messageUri === input.messageUri) return existing;
		throw new HataConcrntCopyError('conflict');
	}

	@bindThis
	public async show(me: MiUser['id'], noteId: string): Promise<MiHataConcrntCopy | null> {
		return await this.hataConcrntCopiesRepository.findOneBy({ userId: me, noteId });
	}

	/** ノートが消えていても、行があれば変えられる */
	@bindThis
	public async setState(me: MiUser['id'], noteId: string, state: 'delete-requested' | 'kept'): Promise<MiHataConcrntCopy> {
		const result = await this.hataConcrntCopiesRepository.update({ userId: me, noteId }, { state, updatedAt: new Date() });
		if (!result.affected) throw new HataConcrntCopyError('noSuchCopy');
		const row = await this.show(me, noteId);
		if (row == null) throw new HataConcrntCopyError('noSuchCopy');
		return row;
	}

	@bindThis
	public async pending(me: MiUser['id'], include: HataConcrntPendingKind[], limit: number): Promise<MiHataConcrntCopy[]> {
		const where: Record<string, unknown>[] = [];
		const kinds = new Set(include);
		if (kinds.has('delete-requested')) where.push({ userId: me, state: 'delete-requested' });
		if (kinds.has('note-deleted')) where.push({ userId: me, state: 'sent', noteDeletedAt: Not(IsNull()) });
		if (kinds.has('kept')) where.push({ userId: me, state: 'kept' });
		if (where.length === 0) return [];
		return await this.hataConcrntCopiesRepository.find({ where, order: { id: 'ASC' }, take: limit });
	}

	@bindThis
	public async remove(me: MiUser['id'], id: MiHataConcrntCopy['id']): Promise<void> {
		await this.hataConcrntCopiesRepository.delete({ userId: me, id });
	}

	/** ノートを消したとき、送ったままの写しに印を付ける。行が無ければ何もしない */
	@bindThis
	public async markNoteDeleted(noteId: string, userId: MiUser['id']): Promise<void> {
		await this.hataConcrntCopiesRepository.update({ userId, noteId, state: 'sent' }, { noteDeletedAt: new Date(), updatedAt: new Date() });
	}
}
