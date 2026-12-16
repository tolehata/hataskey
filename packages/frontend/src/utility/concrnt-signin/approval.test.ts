/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useConcrntApproval } from './approval.js';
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
		expect(poll.mock.calls.length).toBeGreaterThan(before);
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
