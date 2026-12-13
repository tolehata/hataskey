/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HataskRecapResult, HataskRecapStatus } from '@/utility/hatask-recap.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));

const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hours = Array.from({ length: 24 }, (_, i) => i + 1);

// Task 1 の試しと同じ形
const result: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months, hours, weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 3, failed: 1, blocked: 2 },
		features: [
			{ key: 'todo', days: 30 }, { key: 'cal', days: 20 }, { key: 'mood', days: 15 },
			{ key: 'meal', days: 10 }, { key: 'hatady', days: 5 }, { key: 'garden', days: 2 },
		],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 99999, months, hours },
		activePeak: { count: 80, at: '2026-08-24T13:00:00.000Z', hours },
		reactions: [{ reaction: ':a:', count: 5 }, { reaction: ':b:', count: 4 }, { reaction: ':c:', count: 3 }],
		utage: { succeeded: 10, failed: 2 },
		flowers: { harvested: 100, drops: 200, festivalsBloomed: 3 },
		newcomers: 12,
	},
};

const status: HataskRecapStatus = { active: true, year: 2026, startsAt: '2026-12-14T15:00:00.000Z', endsAt: '2027-01-15T15:00:00.000Z', limit: 3, used: 1, remaining: 2, createdAt: null };
const me = { id: 'u1', username: 'hata', name: 'Hata', avatarUrl: null };

/** misskeyApi が投げる失敗（id を持つ） */
const apiError = (id: string) => Object.assign(new Error('API error'), { id });
const statusCalls = () => api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/status');
const createCalls = () => api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/create');

// 試しの間でモジュールの状態が残らないよう、試しのたびに読み直す
async function load(i: unknown = me) {
	vi.resetModules();
	vi.doMock('@/i.js', () => ({ $i: i }));
	return await import('@/utility/hatask-recap-status.js');
}

/** 決まるまで待つ Promise（決めるのは試しの側） */
function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

beforeEach(() => {
	api.mockReset();
	// 読むのに失敗したときの知らせは試しの出力に出さない
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Recap の状態の置き場', () => {
	test('同時に読んでも API は 1 回、作るのも 1 回で、作った後に状態を読み直す', async () => {
		const { loadHataskRecapStatus, createHataskRecap } = await load();
		api.mockImplementation(async (ep: string) => ep === 'hata/hatask/recap/create' ? result : status);
		await Promise.all([loadHataskRecapStatus(), loadHataskRecapStatus()]);
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/status')).toHaveLength(1);
		await Promise.all([createHataskRecap(), createHataskRecap()]);
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/create')).toHaveLength(1);
		expect(api.mock.calls.filter(c => c[0] === 'hata/hatask/recap/status')).toHaveLength(2);
	});

	test('作るのに失敗しても状態を読み直す', async () => {
		const { createHataskRecap } = await load();
		api.mockImplementation(async (ep: string) => { if (ep === 'hata/hatask/recap/create') throw apiError('4bfe16e9-5657-4dac-bedf-b0b84a590f97'); return status; });
		await expect(createHataskRecap()).rejects.toMatchObject({ id: '4bfe16e9-5657-4dac-bedf-b0b84a590f97' });
		expect(api).toHaveBeenLastCalledWith('hata/hatask/recap/status', {});
	});

	test('作れたときも失敗したときも、読み直した状態を置いてから決まる（回数は自分で減らさない）', async () => {
		const { createHataskRecap, hataskRecapStatus } = await load();
		const made = { ...status, used: 2, remaining: 1, createdAt: '2026-12-15T12:04:00.000Z' };
		const reload = deferred<HataskRecapStatus>();
		api.mockImplementation((ep: string) => ep === 'hata/hatask/recap/create' ? Promise.resolve(result) : reload.promise);
		let settled = false;
		const making = createHataskRecap().then(r => { settled = true; return r; });
		// 作り終わっても、読み直しが済むまでは決まらない
		await new Promise(resolve => window.setTimeout(resolve, 0));
		expect(statusCalls()).toHaveLength(1);
		expect(settled).toBe(false);
		reload.resolve(made);
		expect(await making).toBe(result);
		expect(hataskRecapStatus.value).toEqual(made);

		// 通信の失敗（id の無い失敗）でも読み直す。数はサーバーの数のまま
		api.mockReset();
		api.mockImplementation(async (ep: string) => { if (ep === 'hata/hatask/recap/create') throw new TypeError('Failed to fetch'); return { ...made, remaining: 1 }; });
		await expect(createHataskRecap()).rejects.toThrow('Failed to fetch');
		expect(statusCalls()).toHaveLength(1);
		expect(hataskRecapStatus.value?.remaining).toBe(1);
	});

	test('作っている間の呼び出しは同じ Promise を返し、終わった後はまた作れる', async () => {
		const { createHataskRecap, hataskRecapCreating } = await load();
		const first = deferred<HataskRecapResult>();
		api.mockImplementation((ep: string) => ep === 'hata/hatask/recap/create' ? first.promise : Promise.resolve(status));
		expect(hataskRecapCreating()).toBe(false);
		const a = createHataskRecap();
		expect(hataskRecapCreating()).toBe(true);
		const b = createHataskRecap();
		expect(b).toBe(a);
		first.resolve(result);
		await a;
		expect(hataskRecapCreating()).toBe(false);
		api.mockImplementation(async (ep: string) => ep === 'hata/hatask/recap/create' ? result : status);
		await createHataskRecap();
		expect(createCalls()).toHaveLength(2);
	});

	test('読んだことがあれば、force でなければ API を呼ばずにそれを返す。force なら読み直す', async () => {
		const { loadHataskRecapStatus, hataskRecapStatus } = await load();
		api.mockResolvedValue(status);
		expect(await loadHataskRecapStatus()).toEqual(status);
		expect(await loadHataskRecapStatus()).toEqual(status);
		expect(statusCalls()).toHaveLength(1);
		const later = { ...status, remaining: 0 };
		api.mockResolvedValue(later);
		expect(await loadHataskRecapStatus(true)).toEqual(later);
		expect(hataskRecapStatus.value).toEqual(later);
		expect(statusCalls()).toHaveLength(2);
	});

	test('読むのに失敗したら前の値を残し、それを返す。読めたことが無ければ、次はまた読みに行く', async () => {
		const { loadHataskRecapStatus, hataskRecapStatus } = await load();
		api.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await loadHataskRecapStatus()).toBeNull();
		expect(hataskRecapStatus.value).toBeNull();
		api.mockResolvedValue(status);
		expect(await loadHataskRecapStatus()).toEqual(status);
		expect(statusCalls()).toHaveLength(2);
		api.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await loadHataskRecapStatus(true)).toEqual(status);
		expect(hataskRecapStatus.value).toEqual(status);
	});

	test('読んでいる途中に force で呼ばれたら、その読みの後でもう 1 回だけ読み、新しい方を返す', async () => {
		const { loadHataskRecapStatus, hataskRecapStatus } = await load();
		const first = deferred<HataskRecapStatus>();
		api.mockReturnValueOnce(first.promise);
		const made = { ...status, createdAt: '2026-12-15T12:04:00.000Z' };
		api.mockResolvedValue(made);
		const plain = loadHataskRecapStatus();
		const forced = [loadHataskRecapStatus(true), loadHataskRecapStatus(true)];
		first.resolve(status);
		expect(await plain).toEqual(status);
		expect(await forced[0]).toEqual(made);
		expect(await forced[1]).toEqual(made);
		expect(statusCalls()).toHaveLength(2);
		expect(hataskRecapStatus.value).toEqual(made);
	});

	test('ログインしていなければ null で、API を呼ばない', async () => {
		const { loadHataskRecapStatus, hataskRecapScreenVisible } = await load(null);
		expect(await loadHataskRecapStatus(true)).toBeNull();
		expect(api).not.toHaveBeenCalled();
		expect(hataskRecapScreenVisible()).toBe(false);
	});

	test('画面に出すのは、状態があり、期間中で、作れるか作ったことがあるときだけ', async () => {
		const { hataskRecapStatus, hataskRecapScreenVisible } = await load();
		expect(hataskRecapScreenVisible()).toBe(false);
		hataskRecapStatus.value = status;
		expect(hataskRecapScreenVisible()).toBe(true);
		hataskRecapStatus.value = { ...status, limit: 0, remaining: 0 };
		expect(hataskRecapScreenVisible()).toBe(false);
		hataskRecapStatus.value = { ...status, limit: 0, remaining: 0, createdAt: '2026-12-15T12:04:00.000Z' };
		expect(hataskRecapScreenVisible()).toBe(true);
		hataskRecapStatus.value = { ...status, active: false };
		expect(hataskRecapScreenVisible()).toBe(false);
	});

	test('見るのは show を呼ぶ。失敗の id は種類に分ける', async () => {
		const { showHataskRecap, hataskRecapErrorKind } = await load();
		api.mockResolvedValue(result);
		expect(await showHataskRecap()).toBe(result);
		expect(api).toHaveBeenLastCalledWith('hata/hatask/recap/show', {});
		expect(hataskRecapErrorKind({ id: '09ce648f-447c-45a7-8031-d0e93728f298' })).toBe('notActive');
		expect(hataskRecapErrorKind({ id: '4bfe16e9-5657-4dac-bedf-b0b84a590f97' })).toBe('limitReached');
		expect(hataskRecapErrorKind({ id: '1fdd9809-bf33-4156-a76e-a9a3ae587658' })).toBe('notFound');
		expect(hataskRecapErrorKind(new TypeError('Failed to fetch'))).toBeNull();
		expect(hataskRecapErrorKind(null)).toBeNull();
	});
});
