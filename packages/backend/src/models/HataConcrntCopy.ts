/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hataskey のノートをコンカレへ同時投稿した「写し」の対応。
 * 署名と送信は端末で行い、サーバーは対応（どのノートがどのメッセージか）だけを持つ。
 */
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

export type HataConcrntCopyState = 'sent' | 'delete-requested' | 'kept';

@Entity('hata_concrnt_copy')
@Index('IDX_hata_concrnt_copy_user_note', ['userId', 'noteId'], { unique: true })
@Index('IDX_hata_concrnt_copy_user_state', ['userId', 'state'])
export class MiHataConcrntCopy {
	@PrimaryColumn({ ...id(), primaryKeyConstraintName: 'PK_hata_concrnt_copy' })
	public id: string;

	@Column(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_hata_concrnt_copy_user' })
	public user: MiUser | null;

	// ノートが消えても対応を残すので、外部キーは張らない
	@Column(id())
	public noteId: string;

	@Column('varchar', { length: 128 })
	public ccid: string;

	@Column('varchar', { length: 256 })
	public domain: string;

	@Column('varchar', { length: 128 })
	public profile: string;

	@Column('varchar', { length: 1024 })
	public messageUri: string;

	@Column('varchar', { length: 1024, array: true, default: '{}' })
	public mediaUris: string[];

	@Column('varchar', { length: 32 })
	public state: HataConcrntCopyState;

	@Column('timestamp with time zone', { nullable: true })
	public noteDeletedAt: Date | null;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('timestamp with time zone')
	public updatedAt: Date;
}
