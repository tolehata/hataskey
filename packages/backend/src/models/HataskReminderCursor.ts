/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask の予定・ToDo の通知を、次にいつ調べるか。
 * 予定の原本は registry だけに置き、ここには予定名などを保存しない。
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { HataskReminderKind } from '@/core/hatask-reminder-cursor.js';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('hatask_reminder_cursor')
@Index('IDX_HATASK_REMINDER_CURSOR_DUE', ['nextFireAt'], { where: '"nextFireAt" IS NOT NULL' })
export class MiHataskReminderCursor {
	@PrimaryColumn(id())
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn()
	public user: MiUser;

	@PrimaryColumn('varchar', { length: 8 })
	public kind: HataskReminderKind;

	// 次に調べる時刻。通知がなければ null
	@Column('timestamp with time zone', { nullable: true })
	public nextFireAt: Date | null;

	// この時刻までの通知は処理済み
	@Column('timestamp with time zone')
	public processedUntil: Date;

	// 続けて失敗した回数。0 でない間は、届けていない通知が残っている
	@Column('integer', { default: 0 })
	public failureCount: number;
}
