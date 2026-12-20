/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const RETRY_MS = [5000, 30000];
const TIMEOUT_MS = 8000;

// ping の時刻を往復の中点に対応させる。同期できていない間は共有演出だけを見送る。
export function createHatariaClock(serverTime?: (signal: AbortSignal) => Promise<number>) {
	const page = globalThis.document;
	let pending: AbortController | null = null;
	let offset: number | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function stop() {
		globalThis.clearTimeout(timer);
		pending?.abort();
		pending = null;
		offset = null;
	}

	async function sync(attempt: number) {
		if (!serverTime || page?.hidden) return;
		const request = new AbortController();
		pending = request;
		const start = performance.now();

		// 屋上を開いたまま通信が戻ったときのために、短い間だけ再試行する。
		// 画面を隠したり階を離れたりした後に、前の応答で再開しない。
		function finish() {
			if (pending !== request) return;
			pending = null;
			globalThis.clearTimeout(timer);
			if (offset == null && !page?.hidden && attempt < RETRY_MS.length) {
				timer = globalThis.setTimeout(() => void sync(attempt + 1), RETRY_MS[attempt]);
			}
		}

		timer = globalThis.setTimeout(() => {
			request.abort();
			finish();
		}, TIMEOUT_MS);
		try {
			const pong = await serverTime(request.signal);
			const end = performance.now();
			if (request.signal.aborted || !Number.isFinite(pong)) return;
			offset = pong - (start + end) / 2;
		} catch {
			// 古い要求の失敗で復帰後の同期結果を上書きしない。
		} finally {
			finish();
		}
	}

	function refresh() {
		stop();
		void sync(0);
	}

	if (serverTime) {
		page?.addEventListener('visibilitychange', refresh);
		refresh();
	}
	return {
		now(): number | null {
			return offset == null ? null : performance.now() + offset;
		},
		dispose() {
			page?.removeEventListener('visibilitychange', refresh);
			stop();
		},
	};
}
