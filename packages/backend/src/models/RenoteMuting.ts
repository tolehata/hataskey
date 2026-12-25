/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PrimaryColumn, Entity, Index, JoinColumn, Column, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('renote_muting')
// 旗鯖fork: 本家の宣言（一意と、列ごとの索引）は DB に作られておらず、重複した行がありうる。
// 実際の DB に合わせて一意にせず、問い合わせに使う 1 本だけにする
@Index('IDX_hata_renote_muting_muterId_muteeId', ['muterId', 'muteeId'])
export class MiRenoteMuting {
	@PrimaryColumn(id())
	public id: string;

	@Column({
		...id(),
		comment: 'The mutee user ID.',
	})
	public muteeId: MiUser['id'];

	@ManyToOne(type => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public mutee: MiUser | null;

	@Column({
		...id(),
		comment: 'The muter user ID.',
	})
	public muterId: MiUser['id'];

	@ManyToOne(type => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public muter: MiUser | null;
}
