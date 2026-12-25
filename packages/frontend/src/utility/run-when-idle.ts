/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 手が空いたら 1 度だけ動かす。戻り値を呼ぶと取り消す（済んだあとに呼んでもよい） */
export function runWhenIdle(task: () => void, timeout = 5000): () => void {
	// Safari には requestIdleCallback が無いので、初めの描画が落ち着くころまで待つ
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
	if (window.requestIdleCallback == null) {
		const timer = window.setTimeout(task, 1500);
		return () => window.clearTimeout(timer);
	}
	const handle = window.requestIdleCallback(() => task(), { timeout });
	return () => window.cancelIdleCallback(handle);
}
