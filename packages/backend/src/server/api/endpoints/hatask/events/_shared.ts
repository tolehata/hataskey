import { createHash } from 'node:crypto';
import { And, In, type FindOperator } from 'typeorm';
import type { MiHataskEvent } from '@/models/HataskEvent.js';
import type { HataskRsvpsRepository, MiUser, UsersRepository } from '@/models/_.js';
import { canViewHataskEvent, visibleHataskEventUser } from './_visibility.js';

export const HATASK_EVENT_DATE_PATTERN = '^(?:[0-9]{4})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$';
export const HATASK_EVENT_OPTIONAL_DATE_PATTERN = '^(?:|(?:[0-9]{4})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01]))$';
export const HATASK_EVENT_TIME_PATTERN = '^(?:|(?:[01][0-9]|2[0-3]):[0-5][0-9])$';
export const HATASK_EVENT_COLOR_PATTERN = '^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$';

export const HATASK_EVENT_INVALID_SCHEDULE_ERROR = {
	message: 'The event date, time, or color is invalid.',
	code: 'INVALID_HATASK_EVENT_SCHEDULE',
	id: '4f4daa0c-7ca5-4e91-b210-c709206fec0b',
} as const;

type HataskEventSchedule = Pick<MiHataskEvent, 'date' | 'dateEnd' | 'timeStart' | 'timeEnd' | 'allDay' | 'color'>;

function isValidDate(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
	if (match == null) return false;

	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (year < 1 || month < 1 || month > 12 || day < 1) return false;

	return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isValidTime(value: string): boolean {
	return value === '' || /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value);
}

/**
 * JSON Schema rejects malformed input; this also rejects impossible dates and
 * inconsistent ranges before PostgreSQL receives them.
 */
export function isValidHataskEventSchedule(schedule: HataskEventSchedule): boolean {
	if (!isValidDate(schedule.date)) return false;
	if (schedule.dateEnd !== '' && (!isValidDate(schedule.dateEnd) || schedule.dateEnd < schedule.date)) return false;
	if (!isValidTime(schedule.timeStart) || !isValidTime(schedule.timeEnd)) return false;
	if (!schedule.allDay) {
		if (schedule.timeStart === '' || schedule.timeEnd === '') return false;
		const effectiveEndDate = schedule.dateEnd || schedule.date;
		if (effectiveEndDate === schedule.date && schedule.timeEnd < schedule.timeStart) return false;
	}
	if (!/^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/u.test(schedule.color)) return false;
	return true;
}

type HataskEventRevisionSource = Pick<MiHataskEvent,
	'id' | 'userId' | 'title' | 'emoji' | 'date' | 'dateEnd' | 'timeStart' | 'timeEnd' |
	'allDay' | 'color' | 'rsvp' | 'rsvpClosed' | 'createdAt'
> & Partial<Pick<MiHataskEvent, 'visibility' | 'visibleUserIds'>>;

export function hashHataskEvent(event: HataskEventRevisionSource): string {
	return createHash('sha256').update(JSON.stringify([
		event.id, event.userId, event.title, event.emoji, event.date, event.dateEnd, event.timeStart, event.timeEnd,
		event.allDay, event.color, event.rsvp, event.rsvpClosed, event.createdAt.toISOString(),
		event.visibility ?? 'public', [...(event.visibleUserIds ?? [])].sort(),
	])).digest('hex');
}

type HataskEventUser = Pick<MiUser, 'id' | 'username' | 'avatarUrl'>;

export async function packHataskEvent(
	event: MiHataskEvent,
	viewerId: string,
	hataskRsvpsRepository: HataskRsvpsRepository,
	usersRepository: UsersRepository,
) {
	const [packed] = await packHataskEvents([event], viewerId, hataskRsvpsRepository, usersRepository);
	return packed;
}

/** 回答・回答者・作成者を、予定ごとではなくまとめて引く。 */
export async function packHataskEvents(
	events: MiHataskEvent[],
	viewerId: string,
	hataskRsvpsRepository: HataskRsvpsRepository,
	usersRepository: UsersRepository,
) {
	if (events.some(event => !canViewHataskEvent(event, viewerId))) throw new Error('Hatask event is not visible to this viewer.');
	if (events.length === 0) return [];

	const findUsers = async (userIds: string[], ...conditions: FindOperator<string>[]): Promise<Map<string, HataskEventUser>> => {
		if (userIds.length === 0) return new Map();
		const users = await usersRepository.find({
			where: { id: And(In([...new Set(userIds)]), ...conditions) },
			select: { id: true, username: true, avatarUrl: true },
		});
		return new Map(users.map(user => [user.id, user]));
	};

	const rsvpEventById = new Map(events.filter(event => event.rsvp).map(event => [event.id, event]));
	const rsvps = rsvpEventById.size === 0 ? [] : (await hataskRsvpsRepository.find({
		where: { eventId: In([...rsvpEventById.keys()]) },
		order: { respondedAt: 'ASC', id: 'ASC' },
	})).filter(rsvp => canViewHataskEvent(rsvpEventById.get(rsvp.eventId)!, rsvp.userId));
	const [responders, creators] = await Promise.all([
		// 見る人とブロック関係にある人・凍結された人の回答は、人数にも入れない
		findUsers(rsvps.map(rsvp => rsvp.userId), visibleHataskEventUser(viewerId)),
		findUsers(events.map(event => event.userId)),
	]);

	return events.map(event => packHataskEventWith(
		event,
		viewerId,
		creators.get(event.userId),
		rsvps.flatMap(rsvp => {
			const user = rsvp.eventId === event.id ? responders.get(rsvp.userId) : undefined;
			return user == null ? [] : [{
				userId: rsvp.userId,
				username: user.username,
				avatarUrl: user.avatarUrl,
				status: rsvp.status,
				respondedAt: rsvp.respondedAt.toISOString(),
			}];
		}),
	));
}

function packHataskEventWith(
	event: MiHataskEvent,
	viewerId: string,
	creator: HataskEventUser | undefined,
	rsvpResponses: { userId: string; username: string; avatarUrl: string | null; status: string; respondedAt: string }[],
) {
	return {
		id: event.id,
		userId: event.userId,
		username: creator?.username ?? 'unknown',
		avatarUrl: creator?.avatarUrl ?? null,
		title: event.title,
		emoji: event.emoji,
		date: event.date,
		dateEnd: event.dateEnd,
		timeStart: event.timeStart,
		timeEnd: event.timeEnd,
		allDay: event.allDay,
		color: event.color,
		rsvp: event.rsvp,
		visibility: event.visibility,
		visibleUserIds: event.userId === viewerId ? [...event.visibleUserIds] : event.visibility === 'specified' ? [viewerId] : [],
		rsvpClosed: event.rsvpClosed,
		createdAt: event.createdAt.toISOString(),
		revision: hashHataskEvent(event),
		rsvpResponses,
		isOwner: event.userId === viewerId,
	};
}
