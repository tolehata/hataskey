/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { HataboReceipt, HataboStatus } from '@/core/hatabo.js';
import { id } from './util/id.js';
import { MiUser } from './User.js';

// 履歴と相談記録は独立して消せるようにする。DMや個別の通知、フォームの値は保存しない。
abstract class HataboTurn {
	@PrimaryColumn(id())
	public id: string;

	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	public user: MiUser | null;

	@Column('uuid')
	public requestId: string;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('text')
	public message: string;

	@Column('text', { default: '' })
	public answer: string;

	@Column('integer', { default: 0 })
	public elapsedMs: number;

	@Column('varchar', { length: 16, default: 'pending' })
	public status: HataboStatus;
}

@Entity('hatabo_history')
@Index('IDX_hatabo_history_owner', ['userId', 'id'])
@Index('IDX_hatabo_history_expires', ['createdAt'])
export class MiHataboHistory extends HataboTurn {}

@Entity('hatabo_log')
@Index('IDX_hatabo_log_request', ['userId', 'requestId'], { unique: true })
@Index('IDX_hatabo_log_chain', ['userId', 'chainId', 'id'])
@Index('IDX_hatabo_log_quota', ['userId', 'createdAt'])
@Index('IDX_hatabo_log_owner', ['userId', 'id'])
export class MiHataboLog extends HataboTurn {
	@Column('boolean')
	public charged: boolean;

	@Column(id())
	public chainId: string;

	@Column({ ...id(), nullable: true })
	public previousId: string | null;

	@Column('jsonb', { default: [] })
	public receipts: HataboReceipt[];
}

@Entity('hatabo_review')
@Index('IDX_hatabo_review_owner', ['userId', 'id'])
export class MiHataboReview {
	@PrimaryColumn(id())
	public id: string;

	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	public user: MiUser | null;

	@Column(id())
	public reviewerId: string;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('varchar', { length: 32 })
	public reason: string;

	@Column('varchar', { length: 32, nullable: true })
	public untilId: string | null;
}

@Entity('hata_ui_c_layout')
export class MiHataUiCLayout {
	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	public user: MiUser | null;

	@Column('integer')
	public revision: number;

	@Column('jsonb')
	public layout: Record<string, unknown>;
}
