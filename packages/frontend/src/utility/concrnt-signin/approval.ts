/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue';
import type { Ref, ShallowRef } from 'vue';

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

/** API が返したエラー（`id` を持つ）か。通信の失敗は含まない。 */
function isApiError(e: unknown): boolean {
	return e != null && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string';
}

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
	let pollTimer: ReturnType<typeof window.setTimeout> | null = null;
	let clockTimer: ReturnType<typeof window.setInterval> | null = null;
	let inFlight = false;
	let listening = false;

	const expMs = () => (request.value?.exp ?? 0) * 1000;
	const updateRemaining = () => { remaining.value = Math.max(0, Math.ceil((expMs() - Date.now()) / 1000)); };

	function clearTimers(): void {
		if (pollTimer != null) window.clearTimeout(pollTimer);
		if (clockTimer != null) window.clearInterval(clockTimer);
		pollTimer = null;
		clockTimer = null;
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
			if (!window.document.hidden) void tick();
		}, POLL_MS);
	}

	function onVisibility(): void {
		if (window.document.hidden || phase.value !== 'waiting') return;
		void tick();
	}

	async function tick(): Promise<void> {
		const req = request.value;
		if (req == null || phase.value !== 'waiting' || inFlight) return;
		if (pollTimer != null) { window.clearTimeout(pollTimer); pollTimer = null; }
		const gen = generation;
		inFlight = true;
		let result: R | undefined;
		let failure: { error: unknown } | undefined;
		try {
			result = await o.poll(req.pollToken);
		} catch (e) {
			failure = { error: e };
		}
		if (gen !== generation) return; // 破棄された。inFlight も次の begin が作り直している。
		inFlight = false;
		if (failure != null && isApiError(failure.error)) {
			finish('settled');
			o.onError(failure.error);
			return;
		}
		if (result != null && result.status !== 'pending') {
			finish('settled');
			o.onResult(result as Exclude<R, { status: 'pending' }>);
			return;
		}
		// まだ承認されていない、または通信の失敗。期限を過ぎていたら、この 1 回が最後。
		if (Date.now() >= expMs()) {
			updateRemaining();
			finish('expired');
			return;
		}
		schedule();
	}

	function stop(): void {
		generation++;
		inFlight = false;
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
		updateRemaining();
		phase.value = 'waiting';
		window.document.addEventListener('visibilitychange', onVisibility);
		listening = true;
		clockTimer = window.setInterval(() => {
			updateRemaining();
			// 期限が来たら、次の取得を待たずに最後の 1 回を取りに行く。
			if (Date.now() >= expMs() && !window.document.hidden) void tick();
		}, 1000);
		if (!window.document.hidden) void tick();
	}

	if (getCurrentScope() != null) onScopeDispose(stop);

	return { phase, request, remaining, begin, stop };
}
