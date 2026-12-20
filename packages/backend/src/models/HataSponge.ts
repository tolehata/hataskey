/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { SpongeAccess, SpongeEvent, SpongeFrame, SpongeImage, SpongeMold, SpongeStatus } from '@/core/hata-sponge.js';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('hata_sponge_work')
@Index('IDX_sponge_author', ['authorId'])
@Index('IDX_sponge_public', ['id'], { where: '"status" = \'public\'' })
@Index('IDX_sponge_pending', ['id'], { where: '"pendingReports" > 0' })
export class MiHataSpongeWork {
	@PrimaryColumn(id())
	public id: string;

	@Column(id())
	public authorId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'authorId' })
	public author: MiUser;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('varchar', { length: 60 })
	public title: string;

	@Column('varchar', { length: 4, default: 'view' })
	public access: SpongeAccess;

	@Column('boolean', { default: false })
	public isSensitive: boolean;

	@Column('varchar', { length: 10, default: 'public' })
	public status: SpongeStatus;

	@Column('integer', { default: 0 })
	public revision: number;

	@Column('integer', { default: 0 })
	public pendingReports: number;

	@Column('jsonb', { nullable: true, select: false })
	public thumbnail: SpongeImage | null;

	@Column('jsonb', { nullable: true, select: false })
	public frame: SpongeFrame | null;

	@Column('jsonb', { nullable: true, select: false })
	public mold: SpongeMold | null;
}

// 通報・運営操作・取り下げを作品ごとに同じ連番で残す。通報者や担当者の退会で履歴に穴をあけない。
@Entity('hata_sponge_event')
@Index('IDX_sponge_actor', ['actorId'])
export class MiHataSpongeEvent {
	@PrimaryColumn(id())
	public workId: string;

	@ManyToOne(() => MiHataSpongeWork, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'workId' })
	public work: MiHataSpongeWork;

	@PrimaryColumn('integer')
	public revision: number;

	@Column({ ...id(), nullable: true })
	public actorId: string | null;

	@ManyToOne(() => MiUser, { onDelete: 'SET NULL' })
	@JoinColumn({ name: 'actorId' })
	public actor: MiUser | null;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('varchar', { length: 8 })
	public action: SpongeEvent;

	@Column('varchar', { length: 400, nullable: true })
	public reason: string | null;
}
