/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask Recap（1 年のふり返り）。1 人・1 年に 1 行で、作り直すと中身を置き換え、作った回数を数える。
 * 数字だけを持ち、気分・食事の中身やノートの本文は持たない。
 */
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { HataskRecapPersonal } from '@/misc/hatask-recap.js';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('hatask_recap')
@Index('IDX_hatask_recap_user_year', ['userId', 'year'], { unique: true })
export class MiHataskRecap {
	@PrimaryColumn(id())
	public id: string;

	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_hatask_recap_user' })
	public user: MiUser | null;

	@Column('integer')
	public year: number;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('integer', { default: 0 })
	public makeCount: number;

	@Column('jsonb')
	public data: HataskRecapPersonal;
}
