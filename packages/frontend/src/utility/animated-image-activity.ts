/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Ref } from 'vue';

/** 最後の操作（または画像が出たとき）から静止させるまでの時間 */
const IDLE_MS = 5000;
/** 少しずつずれて出た画像を、まとめて静止させるための間隔 */
const MIN_STEP_MS = 100;

type Entry = { playing: Ref<boolean>; since: number };

const entries = new Set<Entry>();
let lastActivity = -Infinity;
let hasPaused = false;
let timer: number | undefined;

function schedule(delay: number): void {
	timer = window.setTimeout(pauseIdle, delay);
}

function pauseIdle(): void {
	timer = undefined;
	const now = performance.now();
	let next = Infinity;
	for (const entry of entries) {
		if (!entry.playing.value) continue;
		const rest = Math.max(entry.since, lastActivity) + IDLE_MS - now;
		if (rest <= 0) {
			entry.playing.value = false;
			hasPaused = true;
		} else {
			next = Math.min(next, rest);
		}
	}
	if (next !== Infinity) schedule(Math.max(next, MIN_STEP_MS));
}

// 動いている間の操作は時刻を控えるだけにする。残りの時間は、タイマーが来たときに計算し直す
function onActivity(): void {
	lastActivity = performance.now();
	if (hasPaused) {
		hasPaused = false;
		for (const entry of entries) entry.playing.value = true;
	}
	if (timer === undefined) schedule(IDLE_MS);
}

/**
 * 「操作がないときはアニメーション画像を静止」の切り替え。
 * playing を true にし、5 秒操作がなければ false、次の操作で true に戻す。
 * window のリスナーとタイマーは、画像の数によらず 1 組だけ持つ。返り値で登録を外す。
 */
export function trackAnimatedImageActivity(playing: Ref<boolean>): () => void {
	const entry: Entry = { playing, since: performance.now() };
	playing.value = true;
	if (entries.size === 0) {
		window.addEventListener('mousemove', onActivity);
		window.addEventListener('touchstart', onActivity, { passive: true });
		window.addEventListener('touchend', onActivity);
	}
	entries.add(entry);
	if (timer === undefined) schedule(IDLE_MS);

	return () => {
		if (!entries.delete(entry) || entries.size > 0) return;
		window.removeEventListener('mousemove', onActivity);
		window.removeEventListener('touchstart', onActivity);
		window.removeEventListener('touchend', onActivity);
		window.clearTimeout(timer);
		timer = undefined;
		lastActivity = -Infinity;
		hasPaused = false;
	};
}
