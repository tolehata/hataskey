/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

/** 管理者が文章を編集できる規約 */
export const hataTermsKinds = ['noteCharm', 'towerMaterial'] as const;
export type HataTermsKind = typeof hataTermsKinds[number];

/** 旗鯖fork: 規約の版。1 度も変えていない種類（版 0）には行が無い */
@Entity('hata_terms_revision')
export class MiHataTermsRevision {
	@PrimaryColumn('varchar', { length: 32 })
	public kind: HataTermsKind;

	@PrimaryColumn('integer')
	public revision: number;

	/** null なら初期の文章（訳のファイルにある） */
	@Column('varchar', { length: 5000, nullable: true })
	public body: string | null;

	@Column({ ...id(), nullable: true })
	public editorId: MiUser['id'] | null;

	@ManyToOne(() => MiUser, { onDelete: 'SET NULL' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_terms_revision_editor' })
	public editor: MiUser | null;

	@Column('timestamp with time zone')
	public createdAt: Date;

	/** この版で、全員に再同意を求めたか */
	@Column('boolean')
	public reconsent: boolean;
}
