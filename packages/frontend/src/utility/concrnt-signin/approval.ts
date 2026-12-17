/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue';
import type { Ref, ShallowRef } from 'vue';
import { effectiveDeadlineMs } from './lifetime.js';

// 旗鯖fork: コンカレントのアプリでの承認を待つ状態。ログインの窓・着地のページ・申請・設定で共有する。
// pollToken・URI は、ログにも画面の文にも出さない。
export type ConcrntApprovalRequest = {
	postUri: string;
	displayCode: string;
	/** UNIX 秒 */
	exp: number;
	pollToken: string;
	fragmentUri?: string;
	browserToken?: string;
};
export type ApprovalPhase = 'idle' | 'starting' | 'start-failed' | 'waiting' | 'expired' | 'settled';

const POLL_MS = 2000;
/** 1 回の取得を待つ上限。止まったスマホの画面や、返ってこない通信で、画面が止まったままにならないようにする。 */
export const POLL_TIMEOUT_MS = 15_000;

/** API が返したエラー（`id` を持つ）か。通信の失敗は含まない。 */
function isApiError(e: unknown): boolean {
	return e != null && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string';
}

/** 取得のエラーのうち、承認とは関係なく、しばらくすると直りうるもの（サーバーの内部エラーと、回数の制限） */
const TEMPORARY_ERRORS = ['5d37dbcb-891e-41ca-a3d6-e690c97775ac', '22d05606-fbcf-421a-a2db-b32610dcfd1b', 'd5826d14-3982-4d2e-8011-b9e9f02499ef'];

/** 待つのをやめるエラーか。承認した結果はサーバーに残っているので、一時的な失敗では、通信の失敗と同じく期限まで取りに行く */
function isFinalError(e: unknown): boolean {
	return isApiError(e) && !TEMPORARY_ERRORS.includes((e as { id: string }).id);
}

type Poll = { sentAt: number; timer: number | null };

export function useConcrntApproval<R extends { status: string }>(o: {
	start: () => Promise<ConcrntApprovalRequest>;
	poll: (pollToken: string) => Promise<R>;
	onResult: (result: Exclude<R, { status: 'pending' }>) => void;
	onError: (error: unknown) => void;
}): { phase: Ref<ApprovalPhase>; request: ShallowRef<ConcrntApprovalRequest | null>; remaining: Ref<number>; begin: () => Promise<void>; stop: () => void } {
	const phase = ref<ApprovalPhase>('idle');
	const request = shallowRef<ConcrntApprovalRequest | null>(null);
	const remaining = ref(0);

	// begin・stop のたびに進める。古い応答は、これが変わっていれば捨てる。
	let generation = 0;
	let deadline = 0;
	let pollTimer: number | null = null;
	let clockTimer: number | null = null;
	// 返事を待っている取得。普通の取得は 1 つだけ（重ねて送らない）。戻ったとき・期限が来たときだけ、古いのを手放して送り直す。
	let current: Poll | null = null;
	let listening = false;

	const updateRemaining = () => { remaining.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); };

	function dropCurrent(): void {
		if (current?.timer != null) window.clearTimeout(current.timer);
		current = null;
	}

	function clearTimers(): void {
		if (pollTimer != null) window.clearTimeout(pollTimer);
		if (clockTimer != null) window.clearInterval(clockTimer);
		pollTimer = null;
		clockTimer = null;
		dropCurrent();
		if (listening) window.document.removeEventListener('visibilitychange', onVisibility);
		listening = false;
	}

	function finish(next: ApprovalPhase): void {
		clearTimers();
		phase.value = next;
	}

	function schedule(): void {
		if (pollTimer != null) window.clearTimeout(pollTimer);
		pollTimer = window.setTimeout(() => {
			pollTimer = null;
			// 隠れている間は休む。戻ったとき（onVisibility）に取りに行く。
			if (!window.document.hidden && current == null) send();
		}, POLL_MS);
	}

	// 隠れていた間に古い取得が止まっていることがあるので、戻ったら手放して、新しく取りに行く。
	function onVisibility(): void {
		if (window.document.hidden || phase.value !== 'waiting') return;
		send();
	}

	/** 取得を 1 回送る。返事を待っている古い取得があれば手放す（遅れて届いた本当の結果だけは使う）。 */
	function send(): void {
		const req = request.value;
		if (req == null || phase.value !== 'waiting') return;
		if (pollTimer != null) { window.clearTimeout(pollTimer); pollTimer = null; }
		dropCurrent();
		const gen = generation;
		const entry: Poll = { sentAt: Date.now(), timer: null };
		current = entry;
		entry.timer = window.setTimeout(() => {
			entry.timer = null;
			if (gen !== generation || current !== entry) return;
			// 返ってこない。手放して、通信の失敗と同じに扱う。
			current = null;
			afterNotYet(entry);
		}, POLL_TIMEOUT_MS);
		let p: Promise<R>;
		try {
			p = o.poll(req.pollToken);
		} catch (e) {
			p = Promise.reject(e);
		}
		p.then(
			r => settle(gen, entry, { r }),
			(e: unknown) => settle(gen, entry, { e }),
		);
	}

	function settle(gen: number, entry: Poll, out: { r: R } | { e: unknown }): void {
		if (gen !== generation || phase.value !== 'waiting') return;
		// 手放した取得でも、本当の結果なら使う（承認は無駄にしない）。pending や失敗は捨てる。
		if ('r' in out && out.r.status !== 'pending') {
			finish('settled');
			o.onResult(out.r as Exclude<R, { status: 'pending' }>);
			return;
		}
		if (current !== entry) return;
		if (entry.timer != null) window.clearTimeout(entry.timer);
		current = null;
		if ('e' in out && isFinalError(out.e)) {
			finish('settled');
			o.onError(out.e);
			return;
		}
		afterNotYet(entry);
	}

	// まだ承認されていない、または通信などの一時的な失敗。期限のあとに送った取得だけが最後の 1 回になる。
	function afterNotYet(entry: Poll): void {
		if (entry.sentAt >= deadline) {
			updateRemaining();
			finish('expired');
			return;
		}
		if (Date.now() >= deadline) {
			// 期限の前に送った取得だった。隠れていれば戻ったとき（onVisibility）に、見えていればすぐ、もう 1 回取りに行く。
			if (!window.document.hidden) send();
			return;
		}
		schedule();
	}

	function stop(): void {
		generation++;
		clearTimers();
		request.value = null;
		remaining.value = 0;
		phase.value = 'idle';
	}

	async function begin(): Promise<void> {
		stop();
		const gen = generation;
		phase.value = 'starting';
		let req: ConcrntApprovalRequest;
		try {
			req = await o.start();
		} catch (e) {
			if (gen !== generation) return;
			phase.value = 'start-failed';
			if (isApiError(e)) o.onError(e);
			return;
		}
		if (gen !== generation) return;
		request.value = req;
		deadline = effectiveDeadlineMs(req.exp, Date.now());
		updateRemaining();
		phase.value = 'waiting';
		window.document.addEventListener('visibilitychange', onVisibility);
		listening = true;
		clockTimer = window.setInterval(() => {
			updateRemaining();
			// 期限が来たら、次の取得を待たずに最後の 1 回を取りに行く（期限の前に送った取得は数えない）。
			if (Date.now() >= deadline && !window.document.hidden && (current == null || current.sentAt < deadline)) send();
		}, 1000);
		if (!window.document.hidden) send();
	}

	if (getCurrentScope() != null) onScopeDispose(stop);

	return { phase, request, remaining, begin, stop };
}
