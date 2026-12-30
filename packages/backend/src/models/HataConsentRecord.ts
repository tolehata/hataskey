/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import type { HataTermsKind } from './HataTermsRevision.js';

/** 旗鯖fork: 規約への同意の履歴。取り消しや再同意では消さない（今の同意は user_profile が持つ） */
@Entity('hata_consent_record')
export class MiHataConsentRecord {
	@PrimaryColumn(id())
	public id: string;

	@Index('IDX_hata_consent_record_user')
	@Column(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_consent_record_user' })
	public user: MiUser | null;

	@Column('varchar', { length: 32 })
	public kind: HataTermsKind;

	@Column('integer')
	public revision: number;

	@Column('timestamp with time zone')
	public agreedAt: Date;
}
