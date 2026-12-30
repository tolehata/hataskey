/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiHataTowerMaterial } from './HataTowerMaterial.js';
import { MiUser } from './User.js';

/** 旗鯖fork: つみつみハタキュの素材への通報。同じ人が同じ素材を通報できるのは 1 回 */
@Entity('hata_tower_material_report')
export class MiHataTowerMaterialReport {
	@PrimaryColumn(id())
	public materialId: MiHataTowerMaterial['id'];

	@ManyToOne(() => MiHataTowerMaterial, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_material_report_material' })
	public material: MiHataTowerMaterial | null;

	@Index('IDX_hata_tower_material_report_user')
	@PrimaryColumn(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_material_report_user' })
	public user: MiUser | null;

	@Column('varchar', { length: 500 })
	public reason: string;

	@Column('timestamp with time zone')
	public createdAt: Date;
}
