/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { SendNotificationEmailDigestProcessorService } from '@/queue/processors/SendNotificationEmailDigestProcessorService.js';
import type { Packed } from '@/misc/json-schema.js';

const jst = (s: string) => Date.parse(`${s}+09:00`);
const now = jst('2026-12-18T20:03:00');
const slot = jst('2026-12-18T20:00:00');
const TTL = 604800;

type ProfileRow = { userId: string; email: string; lang: string | null; emailNotificationTypes: string[] };

const allowMention = { emailNotifyMention: true, emailNotifyReply: false, emailNotifyQuote: false, emailNotifyFollow: false, emailNotifyFollowRequest: false, emailNotifyGroupInvited: false };

function mention(userId: string, createdAt: number): Packed<'Notification'> {
	return {
		id: `n-${userId}-${createdAt}`,
		type: 'mention',
		createdAt: new Date(createdAt).toISOString(),
		user: { id: 'sender', username: 'jiro', name: '次郎', host: null, avatarUrl: 'https://example.invalid/avatar.webp' },
		note: { id: 'note', visibility: 'public', cw: null, text: 'こんにちは' },
	} as unknown as Packed<'Notification'>;
}

/** 印を取る・戻す Lua と同じ動きをする、Map で持つ Redis の偽物 */
function fakeRedis() {
	const store = new Map<string, { value: string; ttl: number }>();
	return {
		store,
		get: (key: string) => store.get(key)?.value ?? null,
		eval: vi.fn(async (script: string, _numKeys: number, key: string, ...args: string[]) => {
			const prev = store.get(key)?.value ?? null;
			if (script.includes('current ~=')) {
				// 戻す：印がまだ今回の回のときだけ、前の値に戻す
				const [current, previous, ttl] = args;
				if (prev !== current) return 0;
				store.set(key, { value: previous, ttl: Number(ttl) });
				return 1;
			}
			// 取る：もう slot 以上なら nil、そうでなければ進めて前の値（無ければ空文字）を返す
			const [nextSlot, ttl] = args;
			if (prev != null && Number(prev) >= Number(nextSlot)) return null;
			store.set(key, { value: nextSlot, ttl: Number(ttl) });
			return prev ?? '';
		}),
	};
}

function fixture(rows: ProfileRow[], options: { enableEmail?: boolean; policies?: Record<string, Record<string, boolean>> } = {}) {
	const meta = { enableEmail: options.enableEmail ?? true };
	const redis = fakeRedis();
	const queries: { conditions: string[]; params: Record<string, unknown>; selects: string[] }[] = [];
	const repository = {
		createQueryBuilder: vi.fn((_alias: string) => {
			const query = { conditions: [] as string[], params: {} as Record<string, unknown>, selects: [] as string[] };
			queries.push(query);
			const builder = {
				innerJoin: vi.fn().mockReturnThis(),
				select: vi.fn((selection: string) => { query.selects.push(selection); return builder; }),
				addSelect: vi.fn((selection: string) => { query.selects.push(selection); return builder; }),
				orderBy: vi.fn().mockReturnThis(),
				limit: vi.fn().mockReturnThis(),
				where: vi.fn((condition: string, params?: Record<string, unknown>) => {
					query.conditions.push(condition); Object.assign(query.params, params); return builder;
				}),
				andWhere: vi.fn((condition: string, params?: Record<string, unknown>) => builder.where(condition, params)),
				getRawMany: vi.fn(async () => rows
					.filter(row => row.userId > String(query.params.cursor))
					.sort((a, b) => a.userId < b.userId ? -1 : 1)
					.slice(0, 100)
					.map(row => structuredClone(row))),
			};
			return builder;
		}),
	};
	const roleService = { getUserPolicies: vi.fn(async (userId: string) => options.policies?.[userId] ?? allowMention) };
	const notifications = {
		getUnreadNotificationsForEmail: vi.fn(async (userId: string, range: { since: number; until: number; types: readonly string[] }) =>
			[mention(userId, range.until - 60_000)]),
	};
	const email = { sendTemplateEmailOrThrow: vi.fn(async (_to: string, _input: unknown, _locale?: string | null) => {}) };
	const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };
	const service = new SendNotificationEmailDigestProcessorService(
		meta as never, redis as never, repository as never, roleService as never,
		notifications as never, email as never, { logger } as never,
	);
	return { meta, redis, queries, repository, roleService, notifications, email, logger, service };
}

const row = (userId: string, over: Partial<ProfileRow> = {}): ProfileRow => ({
	userId, email: `${userId}@example.invalid`, lang: 'ja-JP', emailNotificationTypes: ['mention', 'follow'], ...over,
});

describe('SendNotificationEmailDigestProcessorService', () => {
	test('does nothing when email is disabled', async () => {
		const { service, repository, email, redis } = fixture([row('u1')], { enableEmail: false });
		await service.process(now);
		expect(repository.createQueryBuilder).not.toHaveBeenCalled();
		expect(email.sendTemplateEmailOrThrow).not.toHaveBeenCalled();
		expect(redis.eval).not.toHaveBeenCalled();
	});

	test('selects only local, active, verified users who chose one of the six kinds', async () => {
		const { service, queries } = fixture([]);
		await service.process(now);
		expect(queries).toHaveLength(1);
		const [{ conditions, params, selects }] = queries;
		const where = conditions.join(' AND ');
		expect(where).toContain('user.host IS NULL');
		expect(where).toContain('user.isDeleted = false');
		expect(where).toContain('user.isSuspended = false');
		expect(where).toContain('profile.email IS NOT NULL');
		expect(where).toContain('profile.emailVerified = true');
		expect(where).toContain('jsonb_exists_any(profile."emailNotificationTypes"');
		expect(where).not.toContain('?|');
		expect(params.types).toEqual(['mention', 'reply', 'quote', 'follow', 'receiveFollowRequest', 'groupInvited']);
		expect(params.cursor).toBe('');
		expect(selects.join(' ')).toMatch(/profile\.userId.*profile\.email.*profile\.lang.*profile\.emailNotificationTypes/);
	});

	test('sends one digest per user for the selected ∩ allowed kinds over (previous slot, slot]', async () => {
		const { service, notifications, email, redis } = fixture([row('u1')]);
		await service.process(now);
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledTimes(1);
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledWith('u1', { since: jst('2026-12-18T12:00:00'), until: slot, types: ['mention'] });
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledTimes(1);
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledWith('u1@example.invalid', expect.objectContaining({ kind: 'unread-digest', since: jst('2026-12-18T12:00:00'), slot }), 'ja-JP');
		const input = email.sendTemplateEmailOrThrow.mock.calls[0][1] as { sections: { type: string; count: number }[] };
		expect(input.sections).toEqual([expect.objectContaining({ type: 'mention', count: 1 })]);
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBe(String(slot));
		expect(redis.store.get('notificationEmailDigest:lastSlot:u1')?.ttl).toBe(TTL);
	});

	test('a job that wakes before 8:00 JST handles the previous 20:00 slot', async () => {
		const { service, notifications, redis } = fixture([row('u1')]);
		await service.process(jst('2026-12-19T07:30:00'));
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledWith('u1', { since: jst('2026-12-18T12:00:00'), until: slot, types: ['mention'] });
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBe(String(slot));
	});

	test('skips users already at this slot (a retried job sends nothing twice)', async () => {
		const { service, email, notifications } = fixture([row('u1')]);
		await service.process(now);
		// 同じ回の中でやり直したジョブ・遅れて起きたジョブ
		await service.process(now);
		await service.process(jst('2026-12-18T23:59:00'));
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledTimes(1);
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledTimes(1);
	});

	test('advances the slot without sending when nothing is unread', async () => {
		const { service, email, notifications, redis } = fixture([row('u1')]);
		notifications.getUnreadNotificationsForEmail.mockResolvedValue([]);
		await service.process(now);
		expect(email.sendTemplateEmailOrThrow).not.toHaveBeenCalled();
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBe(String(slot));
	});

	test('does not advance the slot when no kind is allowed by the role', async () => {
		const { service, email, notifications, redis } = fixture([row('u1', { emailNotificationTypes: ['follow'] })]);
		await service.process(now);
		expect(redis.eval).not.toHaveBeenCalled();
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBeNull();
		expect(notifications.getUnreadNotificationsForEmail).not.toHaveBeenCalled();
		expect(email.sendTemplateEmailOrThrow).not.toHaveBeenCalled();
	});

	test('resends the previous slot after a rolled back failure', async () => {
		const { service, email, notifications, redis } = fixture([row('u1')]);
		const key = 'notificationEmailDigest:lastSlot:u1';
		redis.store.set(key, { value: String(jst('2026-12-18T08:00:00')), ttl: TTL });

		// 12:00 の回で送信が失敗 → 印は 8:00 のまま、process は投げる
		email.sendTemplateEmailOrThrow.mockRejectedValueOnce(Object.assign(new Error('550 rejected <u1@example.invalid>'), { responseCode: 550 }));
		await expect(service.process(jst('2026-12-18T12:01:00'))).rejects.toThrow('Notification email digest failed for 1 users');
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenLastCalledWith('u1', { since: jst('2026-12-18T08:00:00'), until: jst('2026-12-18T12:00:00'), types: ['mention'] });
		expect(redis.get(key)).toBe(String(jst('2026-12-18T08:00:00')));

		// 20:00 の回では since が 8:00 になり、1 通で送られる
		await service.process(now);
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenLastCalledWith('u1', { since: jst('2026-12-18T08:00:00'), until: slot, types: ['mention'] });
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledTimes(2);
		expect(email.sendTemplateEmailOrThrow).toHaveBeenLastCalledWith('u1@example.invalid', expect.objectContaining({ since: jst('2026-12-18T08:00:00'), slot }), 'ja-JP');
		expect(redis.get(key)).toBe(String(slot));
	});

	test('a failure with no earlier mark writes back the since it used, so the next run resends that slot', async () => {
		const { service, email, notifications, redis } = fixture([row('u1')]);
		const key = 'notificationEmailDigest:lastSlot:u1';
		email.sendTemplateEmailOrThrow.mockRejectedValueOnce(new Error('connection refused'));
		await expect(service.process(now)).rejects.toThrow('Notification email digest failed for 1 users');
		// 印は消さず、使った since（前の回の 12:00）に戻す
		expect(redis.get(key)).toBe(String(jst('2026-12-18T12:00:00')));

		// 翌日 8:00 の回は、前日 12:00 から（失敗した 20:00 の回の分も含めて）送り直す
		await service.process(jst('2026-12-19T08:02:00'));
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenLastCalledWith('u1', { since: jst('2026-12-18T12:00:00'), until: jst('2026-12-19T08:00:00'), types: ['mention'] });
		expect(redis.get(key)).toBe(String(jst('2026-12-19T08:00:00')));
	});

	test('a failure while fetching the notifications rolls the mark back', async () => {
		const { service, email, notifications, redis } = fixture([row('u1')]);
		const key = 'notificationEmailDigest:lastSlot:u1';
		redis.store.set(key, { value: String(jst('2026-12-18T08:00:00')), ttl: TTL });
		notifications.getUnreadNotificationsForEmail.mockRejectedValueOnce(new Error('redis down'));
		await expect(service.process(jst('2026-12-18T12:01:00'))).rejects.toThrow('Notification email digest failed for 1 users');
		expect(email.sendTemplateEmailOrThrow).not.toHaveBeenCalled();
		expect(redis.get(key)).toBe(String(jst('2026-12-18T08:00:00')));
	});

	test('since is never older than 7 days before the slot, however long failures kept the mark', async () => {
		const { service, notifications, redis } = fixture([row('u1')]);
		const key = 'notificationEmailDigest:lastSlot:u1';
		redis.store.set(key, { value: String(jst('2026-12-01T08:00:00')), ttl: TTL });
		await service.process(now);
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledWith('u1', { since: slot - 7 * 24 * 60 * 60 * 1000, until: slot, types: ['mention'] });
	});

	test('a worker clock a few seconds behind still resolves to the slot that just began', async () => {
		const { service, notifications, redis } = fixture([row('u1')]);
		await service.process(jst('2026-12-19T07:59:58'));
		expect(notifications.getUnreadNotificationsForEmail).toHaveBeenCalledWith('u1', { since: jst('2026-12-18T20:00:00'), until: jst('2026-12-19T08:00:00'), types: ['mention'] });
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBe(String(jst('2026-12-19T08:00:00')));
	});

	test('rollback leaves the mark alone when another run has already moved it', async () => {
		const { service, email, redis } = fixture([row('u1')]);
		const key = 'notificationEmailDigest:lastSlot:u1';
		email.sendTemplateEmailOrThrow.mockImplementationOnce(async () => {
			// 送っているあいだに、ほかの処理が印を次の回まで進めた
			redis.store.set(key, { value: String(jst('2026-12-19T08:00:00')), ttl: TTL });
			throw new Error('timeout');
		});
		await expect(service.process(now)).rejects.toThrow();
		expect(redis.get(key)).toBe(String(jst('2026-12-19T08:00:00')));
	});

	test('one failing user does not stop the others and logs only userId, code and the error name', async () => {
		const { service, email, logger, redis } = fixture([row('u1'), row('u2', { lang: 'en-US' })]);
		email.sendTemplateEmailOrThrow.mockImplementation(async (to: string) => {
			if (to === 'u1@example.invalid') throw Object.assign(new Error('550 5.1.1 <u1@example.invalid>: Recipient address rejected'), { responseCode: 550 });
		});
		await expect(service.process(now)).rejects.toThrow('Notification email digest failed for 1 users');
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledTimes(2);
		expect(email.sendTemplateEmailOrThrow).toHaveBeenLastCalledWith('u2@example.invalid', expect.objectContaining({ kind: 'unread-digest' }), 'en-US');
		expect(redis.get('notificationEmailDigest:lastSlot:u1')).toBe(String(jst('2026-12-18T12:00:00')));
		expect(redis.get('notificationEmailDigest:lastSlot:u2')).toBe(String(slot));
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(logger.error).toHaveBeenCalledWith(expect.any(String), { userId: 'u1', code: 550, error: 'Error' });
		expect(JSON.stringify(logger.error.mock.calls)).not.toContain('@');
		expect(JSON.stringify(logger.error.mock.calls)).not.toContain('こんにちは');
	});

	test('a failure without an SMTP code logs code null and the error name, not the message', async () => {
		const { service, roleService, logger } = fixture([row('u1')]);
		roleService.getUserPolicies.mockRejectedValueOnce(new TypeError('db down for u1@example.invalid'));
		await expect(service.process(now)).rejects.toThrow('Notification email digest failed for 1 users');
		expect(logger.error).toHaveBeenCalledWith(expect.any(String), { userId: 'u1', code: null, error: 'TypeError' });
		expect(JSON.stringify(logger.error.mock.calls)).not.toContain('db down');
	});

	test('a thrown value that is not an Error logs error null', async () => {
		const { service, roleService, logger } = fixture([row('u1')]);
		roleService.getUserPolicies.mockRejectedValueOnce('boom');
		await expect(service.process(now)).rejects.toThrow('Notification email digest failed for 1 users');
		expect(logger.error).toHaveBeenCalledWith(expect.any(String), { userId: 'u1', code: null, error: null });
	});

	test('pages through users 100 at a time', async () => {
		const rows = Array.from({ length: 150 }, (_, i) => row(`u${String(i).padStart(3, '0')}`));
		const { service, email, queries } = fixture(rows);
		await service.process(now);
		expect(queries.map(query => query.params.cursor)).toEqual(['', 'u099']);
		expect(email.sendTemplateEmailOrThrow).toHaveBeenCalledTimes(150);
	});
});
