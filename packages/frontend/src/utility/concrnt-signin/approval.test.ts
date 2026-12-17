/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effectScope } from 'vue';
import { POLL_TIMEOUT_MS, useConcrntApproval } from './approval.js';
import { PROOF_LIFETIME_MS, effectiveDeadlineMs } from './lifetime.js';
import type { ConcrntApprovalRequest } from './approval.js';

// 旗鯖fork: コンカレントのアプリでの承認を待つ部品の状態。
type R = { status: 'pending' } | { status: 'signed-in'; who: string } | { status: 'denied' };
const NOW = 1_800_000_000_000;
const req = (extra: Partial<ConcrntApprovalRequest> = {}): ConcrntApprovalRequest => ({
	postUri: 'concrnt-auth://post/hata.example/signin/concrnt?n=n1',
	displayCode: '🐙🌵🎈🍙🚲🔔',
	exp: NOW / 1000 + 300,
	pollToken: 'poll-1',
	...extra,
});
let hidden = false;
const setHidden = (v: boolean) => { hidden = v; window.document.dispatchEvent(new Event('visibilitychange')); };
const deferred = <T>() => { let resolve!: (v: T) => void; let reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function setup(poll: (t: string) => Promise<R>, start: () => Promise<ConcrntApprovalRequest> = async () => req()) {
	const onResult = vi.fn();
	const onError = vi.fn();
	const a = useConcrntApproval<R>({ start, poll, onResult, onError });
	return { a, onResult, onError };
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW });
	hidden = false;
	Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => hidden });
});
afterEach(() => {
	vi.useRealTimers();
	delete (window.document as { hidden?: boolean }).hidden;
});

describe('useConcrntApproval の取得の間隔', () => {
	test('0・2・4 秒に取りに行く', async () => {
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		expect(poll).toHaveBeenCalledTimes(1);
		expect(poll).toHaveBeenCalledWith('poll-1');
		await vi.advanceTimersByTimeAsync(1999);
		expect(poll).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(poll).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(2000);
		expect(poll).toHaveBeenCalledTimes(3);
		expect(a.phase.value).toBe('waiting');
		a.stop();
	});

	test('前の応答が返るまで次を送らない', async () => {
		const d = deferred<R>();
		const poll = vi.fn(() => d.promise);
		const { a } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(5000);
		expect(poll).toHaveBeenCalledTimes(1);
		d.resolve({ status: 'pending' });
		await vi.advanceTimersByTimeAsync(2000);
		expect(poll).toHaveBeenCalledTimes(2);
		a.stop();
	});

	test('隠れている間は取りに行かず、戻ると即 1 回取りに行く', async () => {
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll);
		hidden = true;
		await a.begin();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(poll).toHaveBeenCalledTimes(0);
		setHidden(false);
		await vi.advanceTimersByTimeAsync(0);
		expect(poll).toHaveBeenCalledTimes(1);
		a.stop();
	});

	test('隠れたまま期限が過ぎ、戻ったら 1 回取りに行く: 承認されていれば結果、そうでなければ期限切れ', async () => {
		for (const [answer, expected] of [[{ status: 'signed-in', who: 'x' }, 'settled'], [{ status: 'pending' }, 'expired']] as const) {
			vi.setSystemTime(NOW);
			const poll = vi.fn(async () => ({ status: 'pending' }) as R);
			const { a, onResult } = setup(poll);
			await a.begin();
			await vi.advanceTimersByTimeAsync(0);
			poll.mockClear();
			poll.mockImplementation(async () => answer as R);
			hidden = true;
			await vi.advanceTimersByTimeAsync(400_000);
			expect(poll).toHaveBeenCalledTimes(0);
			setHidden(false);
			await vi.advanceTimersByTimeAsync(0);
			expect(poll).toHaveBeenCalledTimes(1);
			expect(a.phase.value).toBe(expected);
			expect(onResult).toHaveBeenCalledTimes(answer.status === 'signed-in' ? 1 : 0);
			await vi.advanceTimersByTimeAsync(10_000);
			expect(poll).toHaveBeenCalledTimes(1);
			a.stop();
		}
	});

	test('表示していて期限が来たら、あと 1 回取りに行ってから期限切れにする', async () => {
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(299_000);
		expect(a.phase.value).toBe('waiting');
		expect(a.remaining.value).toBe(1);
		const before = poll.mock.calls.length;
		await vi.advanceTimersByTimeAsync(2500);
		expect(poll.mock.calls.length).toBe(before + 1);
		expect(a.phase.value).toBe('expired');
		expect(a.remaining.value).toBe(0);
		const n = poll.mock.calls.length;
		await vi.advanceTimersByTimeAsync(10_000);
		expect(poll.mock.calls.length).toBe(n);
	});
});

describe('useConcrntApproval の結果とエラー', () => {
	test('pending 以外の結果は onResult に渡して止まる', async () => {
		const poll = vi.fn(async () => ({ status: 'denied' }) as R);
		const { a, onResult } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).toHaveBeenCalledWith({ status: 'denied' });
		expect(a.phase.value).toBe('settled');
		await vi.advanceTimersByTimeAsync(10_000);
		expect(poll).toHaveBeenCalledTimes(1);
	});

	test('通信の失敗が続いても waiting のまま取り続ける', async () => {
		const poll = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
		const { a, onError } = setup(poll as never);
		await a.begin();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(poll.mock.calls.length).toBeGreaterThanOrEqual(5);
		expect(a.phase.value).toBe('waiting');
		expect(onError).not.toHaveBeenCalled();
		a.stop();
	});

	test.each([
		['サーバーの内部エラー', '5d37dbcb-891e-41ca-a3d6-e690c97775ac'],
		['回数の制限（ログインの API）', '22d05606-fbcf-421a-a2db-b32610dcfd1b'],
		['回数の制限（ふつうの API）', 'd5826d14-3982-4d2e-8011-b9e9f02499ef'],
	])('%s は「まだ」と同じに扱い、間隔を変えずに取り続け、承認されていれば結果を使う', async (_, id) => {
		let next: () => R = () => { throw Object.assign(new Error('x'), { id }); };
		const poll = vi.fn(async () => next());
		const { a, onError, onResult } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		expect(poll).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1999);
		expect(poll).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(6001);
		expect(poll).toHaveBeenCalledTimes(5);
		expect(a.phase.value).toBe('waiting');
		next = () => ({ status: 'denied' });
		await vi.advanceTimersByTimeAsync(2000);
		expect(onResult).toHaveBeenCalledExactlyOnceWith({ status: 'denied' });
		expect(onError).not.toHaveBeenCalled();
	});

	test('サーバーの内部エラーが期限まで続いたら、期限切れにする', async () => {
		const poll = vi.fn(async () => { throw Object.assign(new Error('x'), { id: '5d37dbcb-891e-41ca-a3d6-e690c97775ac' }); });
		const { a, onError } = setup(poll as never);
		await a.begin();
		await vi.advanceTimersByTimeAsync(303_000);
		expect(a.phase.value).toBe('expired');
		expect(onError).not.toHaveBeenCalled();
		// 2 秒おきの 150 回と、期限のあとの 1 回
		expect(poll.mock.calls.length).toBeLessThanOrEqual(152);
	});

	test('API のエラー（id あり）は onError を呼んで止まる', async () => {
		const err = Object.assign(new Error('x'), { id: 'e03a5f46-d309-4865-9b69-56282d94e1eb', code: 'SUSPENDED' });
		const poll = vi.fn(async () => { throw err; });
		const { a, onError } = setup(poll as never);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		expect(onError).toHaveBeenCalledWith(err);
		expect(a.phase.value).toBe('settled');
		await vi.advanceTimersByTimeAsync(10_000);
		expect(poll).toHaveBeenCalledTimes(1);
	});

	test('開始に失敗すると start-failed（API のエラーなら onError も）', async () => {
		const net = setup(async () => ({ status: 'pending' }), async () => { throw new TypeError('Failed to fetch'); });
		await net.a.begin();
		expect(net.a.phase.value).toBe('start-failed');
		expect(net.onError).not.toHaveBeenCalled();
		const api = setup(async () => ({ status: 'pending' }), async () => { throw Object.assign(new Error('x'), { id: 'b15a57c7-50dd-474d-a475-1e964d32878b' }); });
		await api.a.begin();
		expect(api.a.phase.value).toBe('start-failed');
		expect(api.onError).toHaveBeenCalledTimes(1);
	});

	test('begin 中は starting、成功すると waiting で request と remaining が入る', async () => {
		const d = deferred<ConcrntApprovalRequest>();
		const { a } = setup(async () => ({ status: 'pending' }), () => d.promise);
		const p = a.begin();
		expect(a.phase.value).toBe('starting');
		d.resolve(req());
		await p;
		expect(a.phase.value).toBe('waiting');
		expect(a.request.value?.pollToken).toBe('poll-1');
		expect(a.remaining.value).toBe(300);
		a.stop();
	});
});

describe('useConcrntApproval の古い応答', () => {
	test('stop のあとに届いた応答は捨て、pollToken も捨てる', async () => {
		const d = deferred<R>();
		const { a, onResult } = setup(() => d.promise);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		a.stop();
		expect(a.phase.value).toBe('idle');
		expect(a.request.value).toBeNull();
		d.resolve({ status: 'signed-in', who: 'x' });
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).not.toHaveBeenCalled();
	});

	test('begin し直したあとに届いた古い応答は捨てる', async () => {
		const first = deferred<R>();
		const polls = [first.promise, new Promise<R>(() => {})];
		const poll = vi.fn(() => polls.shift() ?? new Promise<R>(() => {}));
		let n = 0;
		const { a, onResult } = setup(poll, async () => req({ pollToken: `poll-${++n}` }));
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		first.resolve({ status: 'signed-in', who: 'old' });
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).not.toHaveBeenCalled();
		expect(a.request.value?.pollToken).toBe('poll-2');
		a.stop();
	});

	test('pollToken や URI をコンソールに出さない', async () => {
		const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
		const { a } = setup(async () => { throw new TypeError('Failed to fetch'); });
		await a.begin();
		await vi.advanceTimersByTimeAsync(5000);
		a.stop();
		const text = spies.flatMap(s => s.mock.calls).flat().join(' ');
		expect(text).not.toContain('poll-1');
		expect(text).not.toContain('concrnt-auth');
		spies.forEach(s => s.mockRestore());
	});
});

describe('useConcrntApproval の期限をまたぐ取得', () => {
	// 隠れる前に送った取得が止まったまま、期限を過ぎて戻る。戻ってから送った 1 回が結果を決める。
	test.each([
		['古い取得が失敗し、新しい取得が承認を返す', 'reject', 'signed-in', 'settled', 1],
		['古い取得が pending を返し、新しい取得も pending', 'pending', 'pending', 'expired', 0],
		['古い取得が pending を返し、新しい取得が承認を返す', 'pending', 'signed-in', 'settled', 1],
		['古い取得が失敗し、新しい取得は返ってこない（上限で期限切れ）', 'reject', 'never', 'expired', 0],
		['古い取得も新しい取得も返ってこない', 'never', 'never', 'expired', 0],
	] as const)('%s', async (_name, oldOutcome, newOutcome, phase, results) => {
		const old = deferred<R>();
		const fresh = deferred<R>();
		const poll = vi.fn()
			.mockImplementationOnce(() => old.promise)
			.mockImplementationOnce(() => (newOutcome === 'never' ? new Promise<R>(() => {}) : fresh.promise));
		const { a, onResult, onError } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		expect(poll).toHaveBeenCalledTimes(1);
		hidden = true;
		await vi.advanceTimersByTimeAsync(400_000);
		expect(poll).toHaveBeenCalledTimes(1);
		setHidden(false);
		await vi.advanceTimersByTimeAsync(0);
		// 戻ったら、古い取得を待たずに 1 回だけ新しく取りに行く
		expect(poll).toHaveBeenCalledTimes(2);
		if (oldOutcome === 'reject') old.reject(new TypeError('Failed to fetch'));
		if (oldOutcome === 'pending') old.resolve({ status: 'pending' });
		await vi.advanceTimersByTimeAsync(0);
		// 古い取得の失敗・pending では決まらない
		expect(a.phase.value).toBe('waiting');
		if (newOutcome === 'signed-in') fresh.resolve({ status: 'signed-in', who: 'x' });
		if (newOutcome === 'pending') fresh.resolve({ status: 'pending' });
		await vi.advanceTimersByTimeAsync(newOutcome === 'never' ? POLL_TIMEOUT_MS : 0);
		expect(a.phase.value).toBe(phase);
		expect(onResult).toHaveBeenCalledTimes(results);
		expect(onError).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(poll).toHaveBeenCalledTimes(2);
		a.stop();
	});

	test('手放した古い取得が遅れて本当の結果を返したら使う（onResult は 1 回だけ）', async () => {
		const old = deferred<R>();
		const fresh = deferred<R>();
		const poll = vi.fn().mockImplementationOnce(() => old.promise).mockImplementationOnce(() => fresh.promise);
		const { a, onResult } = setup(poll);
		await a.begin();
		hidden = true;
		await vi.advanceTimersByTimeAsync(400_000);
		setHidden(false);
		await vi.advanceTimersByTimeAsync(0);
		old.resolve({ status: 'signed-in', who: 'old' });
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).toHaveBeenCalledTimes(1);
		expect(onResult).toHaveBeenCalledWith({ status: 'signed-in', who: 'old' });
		fresh.resolve({ status: 'signed-in', who: 'new' });
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).toHaveBeenCalledTimes(1);
		expect(a.phase.value).toBe('settled');
	});

	test('見えているまま、遅い取得が期限をまたいだら、期限のあとにもう 1 回取りに行き、その結果で決まる', async () => {
		const slow = deferred<R>();
		const calls: number[] = [];
		const poll = vi.fn(() => {
			calls.push(Date.now() - NOW);
			if (Date.now() - NOW >= 297_500 && calls.filter(t => t >= 297_500).length === 1) return slow.promise;
			if (Date.now() - NOW >= 300_000) return Promise.resolve({ status: 'signed-in', who: 'x' } as R);
			return Promise.resolve({ status: 'pending' } as R);
		});
		const { a, onResult } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(299_000);
		expect(a.phase.value).toBe('waiting');
		const before = poll.mock.calls.length;
		await vi.advanceTimersByTimeAsync(1500);
		expect(poll.mock.calls.length).toBe(before + 1);
		expect(calls.at(-1)).toBeGreaterThanOrEqual(300_000);
		expect(onResult).toHaveBeenCalledTimes(1);
		slow.resolve({ status: 'pending' });
		await vi.advanceTimersByTimeAsync(5000);
		expect(onResult).toHaveBeenCalledTimes(1);
		expect(a.phase.value).toBe('settled');
	});

	test('返ってこない取得は上限で手放し、画面は止まらずに次へ進む', async () => {
		const poll = vi.fn(() => new Promise<R>(() => {}));
		const { a } = setup(poll);
		await a.begin();
		await vi.advanceTimersByTimeAsync(POLL_TIMEOUT_MS + 2100);
		expect(poll.mock.calls.length).toBeGreaterThanOrEqual(2);
		expect(a.phase.value).toBe('waiting');
		await vi.advanceTimersByTimeAsync(400_000);
		expect(a.phase.value).toBe('expired');
	});
});

describe('useConcrntApproval の後始末と重なり', () => {
	test('取得の途中でスコープを捨てると、結果は捨てられ、タイマーも残らない', async () => {
		const d = deferred<R>();
		const onResult = vi.fn();
		const scope = effectScope();
		const a = scope.run(() => useConcrntApproval<R>({ start: async () => req(), poll: () => d.promise, onResult, onError: vi.fn() }))!;
		await a.begin();
		await vi.advanceTimersByTimeAsync(0);
		scope.stop();
		expect(a.phase.value).toBe('idle');
		expect(vi.getTimerCount()).toBe(0);
		d.resolve({ status: 'signed-in', who: 'x' });
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).not.toHaveBeenCalled();
	});

	test('開始の途中で stop すると、あとで返った要求は使わず、取得も始めない', async () => {
		const d = deferred<ConcrntApprovalRequest>();
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll, () => d.promise);
		const p = a.begin();
		a.stop();
		d.resolve(req());
		await p;
		await vi.advanceTimersByTimeAsync(5000);
		expect(a.phase.value).toBe('idle');
		expect(a.request.value).toBeNull();
		expect(poll).not.toHaveBeenCalled();
	});

	test('begin を重ねると、あとの begin の要求だけを使う', async () => {
		const d1 = deferred<ConcrntApprovalRequest>();
		const d2 = deferred<ConcrntApprovalRequest>();
		const starts = [d1.promise, d2.promise];
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll, () => starts.shift()!);
		const p1 = a.begin();
		const p2 = a.begin();
		d2.resolve(req({ pollToken: 'poll-2' }));
		await p2;
		d1.resolve(req({ pollToken: 'poll-1' }));
		await p1;
		await vi.advanceTimersByTimeAsync(0);
		expect(a.request.value?.pollToken).toBe('poll-2');
		expect(poll).toHaveBeenCalledTimes(1);
		expect(poll).toHaveBeenCalledWith('poll-2');
		a.stop();
	});
});

describe('端末の時計がずれているとき', () => {
	test('期限の計算：残りが 0 以下か 300 秒より長ければ、受け取った時刻から 300 秒', () => {
		expect(effectiveDeadlineMs(NOW / 1000 + 300, NOW)).toBe(NOW + 300_000);
		expect(effectiveDeadlineMs(NOW / 1000 + 120, NOW)).toBe(NOW + 120_000);
		expect(effectiveDeadlineMs(NOW / 1000 - 300, NOW)).toBe(NOW + 300_000);
		expect(effectiveDeadlineMs(NOW / 1000 + 900, NOW)).toBe(NOW + 300_000);
		expect(effectiveDeadlineMs(Number.NaN, NOW)).toBe(NOW + 300_000);
		// 申請に添える引換券は 60 分
		expect(effectiveDeadlineMs(NOW / 1000 + 3000, NOW, PROOF_LIFETIME_MS)).toBe(NOW + 3_000_000);
		expect(effectiveDeadlineMs(NOW / 1000 + 4500, NOW, PROOF_LIFETIME_MS)).toBe(NOW + 3_600_000);
		expect(effectiveDeadlineMs(NOW / 1000 - 60, NOW, PROOF_LIFETIME_MS)).toBe(NOW + 3_600_000);
	});

	test.each([
		['10 分進んでいる（期限が過去に見える）', NOW / 1000 - 600 + 300],
		['10 分遅れている（期限が 15 分先に見える）', NOW / 1000 + 600 + 300],
	])('時計が%s端末でも、待つのは 300 秒', async (_name, exp) => {
		const poll = vi.fn(async () => ({ status: 'pending' }) as R);
		const { a } = setup(poll, async () => req({ exp }));
		await a.begin();
		expect(a.phase.value).toBe('waiting');
		expect(a.remaining.value).toBe(300);
		await vi.advanceTimersByTimeAsync(299_000);
		expect(a.phase.value).toBe('waiting');
		await vi.advanceTimersByTimeAsync(3000);
		expect(a.phase.value).toBe('expired');
	});
});
