/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 到着するまでカメラは移さない。短い往復のため、降りた直後だけ描画を止めた庭園を一つ保持する。 */
export function createRooftop<T extends { dispose(): void; pause?(): void; resume?(): void }>(
	load: (signal: AbortSignal) => Promise<T>,
	compile?: (garden: T, signal: AbortSignal) => Promise<void>,
) {
	let garden: T | null = null;
	let pending: AbortController | null = null;
	let entered = false;
	let expiry: number | null = null;

	function cancelExpiry() {
		if (expiry !== null) window.clearTimeout(expiry);
		expiry = null;
	}

	function leave() {
		cancelExpiry();
		pending?.abort();
		pending = null;
		entered = false;
		const old = garden;
		garden = null;
		old?.dispose();
	}

	return {
		get ready() { return garden !== null && pending === null && expiry === null; },
		get active() { return entered ? garden : null; },
		// 同時要求は createFloorLoader がまとめる。扉が閉じる途中で解放されないよう、予約時点で延長する。
		async prepare() {
			cancelExpiry();
			if (garden) return;
			const request = new AbortController();
			pending = request;
			try {
				const built = await load(request.signal);
				if (request.signal.aborted) {
					built.dispose();
					return;
				}
				// 描画の準備中に画面を閉じた場合も、レンダラーより先に庭園を解放する。
				// コンパイルが終わるまで ready にはせず、カメラも受け取らない。
				garden = built;
				if (compile) await compile(built, request.signal);
			} catch (err) {
				if (pending === request) leave();
				throw err;
			} finally {
				if (pending === request) pending = null;
			}
		},
		enter() {
			if (!garden || pending || entered || expiry !== null) return;
			garden.resume?.();
			entered = true;
		},
		park(keepMs: number) {
			if (expiry !== null) return;
			if (!entered || !garden || !(keepMs > 0)) {
				leave();
				return;
			}
			entered = false;
			garden.pause?.();
			expiry = window.setTimeout(leave, keepMs);
		},
		releaseIdle() {
			if (expiry !== null) leave();
		},
		leave,
	};
}
