/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: コンカレントのアカウント（ccid）と Hataskey のアカウント・登録申請の連携。
 * どちらか 1 つだけに結び付く（userId と applicationId の片方だけが入る）。
 */
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiRegistrationApplication } from './RegistrationApplication.js';

@Entity('hata_concrnt_signin')
@Index('IDX_hata_concrnt_signin_ccid', ['ccid'], { unique: true })
@Index('IDX_hata_concrnt_signin_user', ['userId'], { unique: true })
@Index('IDX_hata_concrnt_signin_application', ['applicationId'], { unique: true })
@Check('CHK_hata_concrnt_signin_owner', '("userId" IS NULL) <> ("applicationId" IS NULL)')
export class MiHataConcrntSignin {
	@PrimaryColumn({ ...id(), primaryKeyConstraintName: 'PK_hata_concrnt_signin' })
	public id: string;

	@Column('varchar', { length: 128 })
	public ccid: string;

	@Column({ ...id(), nullable: true })
	public userId: MiUser['id'] | null;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_hata_concrnt_signin_user' })
	public user: MiUser | null;

	@Column({ ...id(), nullable: true })
	public applicationId: MiRegistrationApplication['id'] | null;

	@ManyToOne(() => MiRegistrationApplication, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'applicationId', foreignKeyConstraintName: 'FK_hata_concrnt_signin_application' })
	public application: MiRegistrationApplication | null;

	@Column('varchar', { length: 128, nullable: true })
	public name: string | null;

	@Column('varchar', { length: 256, nullable: true })
	public domain: string | null;

	@Column('timestamp with time zone')
	public linkedAt: Date;

	@Column('timestamp with time zone', { nullable: true })
	public lastUsedAt: Date | null;
}
