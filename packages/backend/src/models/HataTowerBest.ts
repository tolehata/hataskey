/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { HataTowerMode } from 'misskey-bubble-game';
import { id } from './util/id.js';
import { MiUser } from './User.js';

/** 旗鯖fork: つみつみハタキュの、一人用の自己最高 */
@Entity('hata_tower_best')
@Index('IDX_hata_tower_best_ranking', { synchronize: false })
export class MiHataTowerBest {
	@PrimaryColumn(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'FK_hata_tower_best_user' })
	public user: MiUser | null;

	@PrimaryColumn('varchar', { length: 16 })
	public mode: HataTowerMode;

	/** cm */
	@Column('integer')
	public height: number;

	/** その回に落とした駒の数 */
	@Column('integer')
	public placed: number;

	@Column('timestamp with time zone')
	public achievedAt: Date;
}
