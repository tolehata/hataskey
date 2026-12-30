/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { HataTowerShape } from 'misskey-bubble-game';
import { id } from './util/id.js';
import { MiDriveFile } from './DriveFile.js';
import { MiUser } from './User.js';

export const hataTowerMaterialStatuses = ['public', 'hidden', 'removed'] as const;

/** 旗鯖fork: つみつみハタキュの、利用者が追加した素材 */
@Entity('hata_tower_material')
export class MiHataTowerMaterial {
	@PrimaryColumn(id())
	public id: string;

	@Index('IDX_hata_tower_material_user')
	@Column(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_material_user' })
	public user: MiUser | null;

	@Column('varchar', { length: 30 })
	public title: string;

	/** 元の画像。消されても素材は残る */
	@Index('IDX_hata_tower_material_source')
	@Column({ ...id(), nullable: true })
	public sourceFileId: MiDriveFile['id'] | null;

	@ManyToOne(() => MiDriveFile, { onDelete: 'SET NULL' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_material_source' })
	public sourceFile: MiDriveFile | null;

	/** 縁取りした絵。持ち主のないファイルとして保存する */
	@Index('IDX_hata_tower_material_image')
	@Column({ ...id(), nullable: true })
	public imageFileId: MiDriveFile['id'] | null;

	@ManyToOne(() => MiDriveFile, { onDelete: 'SET NULL' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_material_image' })
	public imageFile: MiDriveFile | null;

	@Column('jsonb')
	public shape: Omit<HataTowerShape, 'name'>;

	/** hidden は運営の判断か、元の画像がセンシティブになったとき。removed は運営が削除したあと、本人に状態を知らせるために残す行 */
	@Column('varchar', { length: 16, default: 'public' })
	public status: typeof hataTowerMaterialStatuses[number];

	/** 運営がまだ確かめていない通報の数 */
	@Column('integer', { default: 0 })
	public reportCount: number;
}
