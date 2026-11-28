/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: Hatask の予定・ToDo の通知を届ける。設計は packages/frontend/hatask-reminder/DESIGN.md。
 * system キューは毎日の重い処理と並ぶので、専用のキューで動かす。
 */

import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import locales from '../../../../../locales/index.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { NotificationService } from '@/core/NotificationService.js';
import { QueueService } from '@/core/QueueService.js';
import {
	getNextHataskReminderAt,
	readHataskOwnerTimeZones,
	readHataskReminderCollection,
	readHataskReminderSettings,
	readHataskRsvpEvents,
	type HataskReminderKind,
} from '@/core/hatask-reminder-cursor.js';
import {
	collectHataskEventReminders,
	collectHataskRsvpReminders,
	collectHataskTodoReminders,
	getHataskReminderTimeZone,
	getNextHataskRsvpReminderAt,
	isHataskRsvpReminderEnabled,
	isHataskTodoReminderEnabled,
	planHataskReminderDeliveries,
	type HataskReminder,
	type HataskReminderDelivery,
} from '@/misc/hatask-reminder.js';
import { QueueLoggerService } from '../QueueLoggerService.js';
import type { DataSource, EntityManager } from 'typeorm';

/** 毎分の起動に間に合うよう、1回の処理はここで区切る */
const RUN_LIMIT_MS = 50_000;
/** 凍結中などで届けられない人を次に調べるまで */
const INACTIVE_RETRY_MS = 86_400_000;
const MAX_BACKOFF_MINUTES = 60;
const MAX_TEXT_LENGTH = 200;

type CursorRow = { userId: string; kind: HataskReminderKind; processedUntil: Date; failureCount: number };
type Message = { header: string | null; body: string; link: string };

function truncate(text: string): string {
	const characters = [...text];
	return characters.length <= MAX_TEXT_LENGTH ? text : `${characters.slice(0, MAX_TEXT_LENGTH).join('')}…`;
}

function fill(template: string, values: Record<string, string>): string {
	return template.replaceAll(/\{(\w+)\}/gu, (placeholder, name) => Object.hasOwn(values, name) ? values[name] : placeholder);
}

export function composeHataskReminder(delivery: HataskReminderDelivery, lang: string | null): Message {
	const locale = lang != null && Object.hasOwn(locales, lang) ? lang : 'ja-JP';
	const copy = locales[locale]._hata._hatask._main;
	const eventLink = '/hatask?notice=calendar';
	const todoLink = '/hatask?notice=todo';

	if (delivery.type === 'batch') {
		const isEvent = delivery.kind !== 'todo';
		return {
			header: fill(isEvent ? copy.reminderEventBatchTitle : copy.reminderTodoBatchTitle, { n: String(delivery.count) }),
			body: isEvent ? copy.reminderEventBatchBody : copy.reminderTodoBatchBody,
			link: isEvent ? eventLink : todoLink,
		};
	}

	const { reminder } = delivery;
	switch (reminder.kind) {
		case 'event': {
			const range = reminder.timeStart == null ? copy.allDay
				: reminder.timeEnd == null ? reminder.timeStart
				: fill(copy.reminderTimeRange, { start: reminder.timeStart, end: reminder.timeEnd });
			const timings: Record<string, string> = {
				'15分前': copy.notify15MinutesBefore,
				'30分前': copy.notify30MinutesBefore,
				'1時間前': copy.notify1HourBefore,
				'1日前': copy.notify1DayBefore,
			};
			// 遅れて届くときに「15分前です」と書くと嘘になるので、日時だけを伝える。
			// 終日の共有予定も、基準の9時は利用者が決めた時刻ではないので日付で伝える
			const body = delivery.late || (reminder.source === 'rsvp' && reminder.timeStart == null)
				? fill(copy.reminderEventLate, {
					date: new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${reminder.date}T00:00:00Z`)),
					range,
				})
				: fill(copy.reminderEvent, { timing: timings[reminder.timing], range });
			return { header: truncate(reminder.title) || null, body, link: eventLink };
		}
		case 'todo':
			return { header: truncate(reminder.text) || null, body: fill(copy.reminderTodo, { time: reminder.time }), link: todoLink };
		case 'todo-day':
			return {
				header: fill(copy.reminderTodoDayTitle, { n: String(reminder.count) }),
				body: truncate(reminder.texts.join(' / ')),
				link: todoLink,
			};
	}
}

@Injectable()
export class HataskReminderProcessorService implements OnApplicationBootstrap {
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		private notificationService: NotificationService,
		private queueService: QueueService,
		private queueLoggerService: QueueLoggerService,
	) { }

	public async onApplicationBootstrap(): Promise<void> {
		await this.queueService.hataskReminderQueue.upsertJobScheduler('hatask-reminder', { pattern: '* * * * *' }, {
			name: 'deliver', data: {}, opts: { removeOnComplete: true, removeOnFail: 10 },
		});
	}

	@bindThis
	public async process(): Promise<void> {
		const startedAt = Date.now();
		// この回で調べた行は、もう取らない。配信中に保存し直されて再び時刻が来ても、
		// 次の回に回し、ほかの人の配信を先に進める
		const handled: string[] = [];
		while (Date.now() - startedAt < RUN_LIMIT_MS) {
			const key = await this.deliverNext(handled);
			if (key == null) return;
			handled.push(key);
		}
	}

	/** 時刻の来た1人・1種類を処理する。なければ null */
	private async deliverNext(handled: readonly string[]): Promise<string | null> {
		const now = Date.now();
		let row: CursorRow | undefined;
		try {
			return await this.db.transaction(async manager => {
				const rows: CursorRow[] = await manager.query(
					`SELECT "userId", kind, "processedUntil", "failureCount" FROM hatask_reminder_cursor
					WHERE "nextFireAt" <= $1 AND "userId" || ':' || kind <> ALL($2::varchar[]) ORDER BY "nextFireAt", "userId", kind LIMIT 1 FOR UPDATE SKIP LOCKED`,
					[new Date(now), handled],
				);
				row = rows.at(0);
				if (row == null) return null;
				const next = await this.deliver(manager, row, now);
				// 進まない時刻を書くと、毎分この人を調べ続けることになる
				if (next != null && next <= now) throw new RangeError('Hatask reminder did not advance');
				await manager.query(
					'UPDATE hatask_reminder_cursor SET "nextFireAt" = $3, "processedUntil" = $4, "failureCount" = 0 WHERE "userId" = $1 AND kind = $2',
					[row.userId, row.kind, next == null ? null : new Date(next), new Date(now)],
				);
				return `${row.userId}:${row.kind}`;
			});
		} catch (error) {
			if (row == null) throw error;
			// 1人の失敗で全員の配信を止めない。予定名・本文・保存値・SQL の引数はログに出さない
			this.queueLoggerService.logger.error('Hatask reminder failed', {
				userId: row.userId, kind: row.kind, error: error instanceof Error ? error.name : 'unknown',
			});
			const failureCount = row.failureCount + 1;
			const backoff = Math.min(MAX_BACKOFF_MINUTES, 2 ** Math.min(failureCount, 10)) * 60_000;
			// 待っている間に保存し直されても、届けていない通知の印（failureCount）は残す
			await this.db.query(
				'UPDATE hatask_reminder_cursor SET "nextFireAt" = $3, "failureCount" = $4 WHERE "userId" = $1 AND kind = $2 AND "nextFireAt" <= $5',
				[row.userId, row.kind, new Date(now + backoff), failureCount, new Date(now)],
			);
			return `${row.userId}:${row.kind}`;
		}
	}

	/** 通知を届け、次に調べる時刻を返す */
	private async deliver(manager: EntityManager, row: CursorRow, now: number): Promise<number | null> {
		const owners: { lang: string | null }[] = await manager.query(
			`SELECT p.lang FROM "user" u JOIN user_profile p ON p."userId" = u.id
			WHERE u.id = $1 AND u.host IS NULL AND u."isDeleted" = false AND u."isSuspended" = false`,
			[row.userId],
		);
		const owner = owners.at(0);
		if (owner == null) return now + INACTIVE_RETRY_MS;

		// 編集・完了・削除・設定の変更は、ここで読み直した値に反映されている
		const settings = await readHataskReminderSettings(manager, row.userId);
		const after = row.processedUntil.getTime();

		if (row.kind === 'rsvp') {
			if (!isHataskRsvpReminderEnabled(settings)) return null;
			const events = await readHataskRsvpEvents(manager, row.userId, now);
			const timeZones = await readHataskOwnerTimeZones(manager, events.map(event => event.ownerId));
			await this.send(row.userId, collectHataskRsvpReminders(events, timeZones, after, now), owner.lang, now);
			return getNextHataskRsvpReminderAt(events, timeZones, now);
		}

		const value = await readHataskReminderCollection(manager, row.userId, row.kind);
		const timeZone = getHataskReminderTimeZone(settings);
		let reminders: HataskReminder[] = [];
		if (row.kind === 'event') reminders = collectHataskEventReminders(value, timeZone, after, now);
		else if (isHataskTodoReminderEnabled(settings)) reminders = collectHataskTodoReminders(value, timeZone, after, now);
		await this.send(row.userId, reminders, owner.lang, now);
		return getNextHataskReminderAt(row.kind, value, settings, now);
	}

	private async send(userId: string, reminders: readonly HataskReminder[], lang: string | null, now: number): Promise<void> {
		for (const delivery of planHataskReminderDeliveries(reminders, now)) {
			const message = composeHataskReminder(delivery, lang);
			// 配信後にコミットが失敗しても、同じ鍵の再送は Redis 側で止まる。
			// 受信設定でミュート中なら null が返るが、処理済みとして扱う
			await this.notificationService.createNotificationAsync(userId, 'app', {
				appAccessTokenId: null,
				customHeader: message.header,
				customBody: message.body,
				customIcon: null,
				customLink: message.link,
			}, undefined, delivery.key);
		}
	}
}
