/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Brackets, DataSource, IsNull, type EntityManager } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { IdService } from '@/core/IdService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { MiHataConsentRecord, MiHataTermsRevision, MiUserProfile } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import type { HataTermsKind } from '@/models/HataTermsRevision.js';

const HISTORY_LIMIT = 50;

/** 今の同意を持つ user_profile の列 */
const columns = {
	noteCharm: { agreed: 'hataConsentNoteCharm', date: 'hataConsentNoteCharmDate', version: 'hataConsentNoteCharmVersion' },
	towerMaterial: { agreed: 'hataConsentTowerMaterial', date: 'hataConsentTowerMaterialDate', version: 'hataConsentTowerMaterialVersion' },
} as const satisfies Record<HataTermsKind, Record<string, keyof MiUserProfile>>;

export class HataTermsError extends Error {
	constructor(public readonly reason: 'changed' | 'conflict' | 'empty') {
		super(`Hata terms rejected: ${reason}`);
	}
}

/** 旗鯖fork: 管理者が編集できる規約の版と、利用者の同意の記録 */
@Injectable()
export class HataTermsService {
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		private idService: IdService,
		private moderationLogService: ModerationLogService,
	) {
	}

	/** body が null なら初期の文章 */
	@bindThis
	public async current(kind: HataTermsKind, manager: EntityManager = this.db.manager): Promise<{ kind: HataTermsKind; revision: number; body: string | null; updatedAt: Date | null }> {
		const latest = await manager.findOne(MiHataTermsRevision, { where: { kind }, order: { revision: 'DESC' } });
		return { kind, revision: latest?.revision ?? 0, body: latest?.body ?? null, updatedAt: latest?.createdAt ?? null };
	}

	/** 新しい順 */
	@bindThis
	public async history(kind: HataTermsKind): Promise<MiHataTermsRevision[]> {
		return await this.db.manager.find(MiHataTermsRevision, { where: { kind }, order: { revision: 'DESC' }, relations: { editor: true }, take: HISTORY_LIMIT });
	}

	@bindThis
	public async update(editor: { id: MiUser['id'] }, p: { kind: HataTermsKind; body: string | null; expectedRevision: number; reconsent: boolean }): Promise<{ revision: number; cleared: number }> {
		const { kind, body, reconsent } = p;
		if (body != null && body.trim() === '') throw new HataTermsError('empty');
		const column = columns[kind];

		const { before, revision, cleared } = await this.db.transaction(async manager => {
			// 同意の処理が終わるのを待ち、終わるまで新しい同意も待たせる
			await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hata-terms:${kind}`]);
			const current = await this.current(kind, manager);
			if (current.revision !== p.expectedRevision) throw new HataTermsError('conflict');
			const revision = current.revision + 1;
			await manager.insert(MiHataTermsRevision, { kind, revision, body, editorId: editor.id, createdAt: new Date(), reconsent });
			// 同意するのはローカルの利用者だけ。索引のある userHost で絞り、リモートの利用者まで調べて時間切れになるのを防ぐ
			const result = reconsent
				? await manager.update(MiUserProfile, { userHost: IsNull(), [column.agreed]: true }, { [column.agreed]: false, [column.date]: null, [column.version]: null })
				: null;
			return { before: current.body, revision, cleared: result?.affected ?? 0 };
		});

		await this.moderationLogService.log(editor, 'updateHataTerms', { kind, revision, before, after: body, reconsent, cleared });
		return { revision, cleared };
	}

	/** 画面で見ていた版への同意を記録する。その間に文章が変わっていたら断る */
	@bindThis
	public async agree(userId: MiUser['id'], kind: HataTermsKind, revision: number): Promise<void> {
		const column = columns[kind];
		await this.db.transaction(async manager => {
			await manager.query('SELECT pg_advisory_xact_lock_shared(hashtext($1))', [`hata-terms:${kind}`]);
			if ((await this.current(kind, manager)).revision !== revision) throw new HataTermsError('changed');
			const agreedAt = new Date();
			// 同じ版に同意済みなら何も変えない。同時に届いても、履歴を書くのは 1 回だけになる
			const result = await manager.createQueryBuilder()
				.update(MiUserProfile)
				.set({ [column.agreed]: true, [column.date]: agreedAt, [column.version]: revision })
				.where('"userId" = :userId', { userId })
				.andWhere(new Brackets(qb => qb
					.where(`"${column.agreed}" = false`)
					.orWhere(`"${column.version}" IS DISTINCT FROM :revision`, { revision })))
				.execute();
			if (result.affected) await manager.insert(MiHataConsentRecord, { id: this.idService.gen(), userId, kind, revision, agreedAt });
		});
	}

	/** 履歴は残し、今の同意だけを外す */
	@bindThis
	public async revoke(userId: MiUser['id'], kind: HataTermsKind): Promise<void> {
		const column = columns[kind];
		await this.db.manager.update(MiUserProfile, { userId }, { [column.agreed]: false, [column.date]: null, [column.version]: null });
	}

	@bindThis
	public async hasAgreed(userId: MiUser['id'], kind: HataTermsKind): Promise<boolean> {
		return await this.db.manager.existsBy(MiUserProfile, { userId, [columns[kind].agreed]: true });
	}
}
