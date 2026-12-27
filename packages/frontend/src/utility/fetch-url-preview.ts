/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { versatileLang } from '@@/js/intl-const.js';
import type { summaly } from '@misskey-dev/summaly';

export type SummalyResult = Awaited<ReturnType<typeof summaly>>;

/** 同時に頼む数。サーバーは 1 人あたり 2 件までしか受け付けない（backend の URL_PREVIEW_BUDGET.actorConcurrency と同じ値） */
export const URL_PREVIEW_CONCURRENCY = 2;
/** 混雑で断られたときに、頼み直す分も含めた回数 */
const MAX_TRIES = 3;
const DEFAULT_RETRY_AFTER_MS = 5_000;
const MAX_RETRY_AFTER_MS = 30_000;
/** 返事が来ないものが、後ろの順番をふさぎ続けないようにする（サーバーの側は 10 秒で打ち切る） */
const REQUEST_TIMEOUT_MS = 30_000;

type Job = { url: string; tries: number; resolve: (info: SummalyResult | null) => void };

const waiting: Job[] = [];
let running = 0;
let paused = false;

function pause(res: Response): void {
	if (paused) return;
	paused = true;
	const seconds = Number(res.headers.get('Retry-After'));
	const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : DEFAULT_RETRY_AFTER_MS;
	window.setTimeout(() => {
		paused = false;
		next();
	}, wait);
}

async function run(job: Job): Promise<void> {
	job.tries++;
	try {
		const res = await window.fetch(`/url?url=${encodeURIComponent(job.url)}&lang=${versatileLang}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
		if (res.ok) {
			job.resolve(await res.json());
			return;
		}
		// ほかのタブや端末も同時に頼んでいるときなど。後ろの分も含めて、少し待ってから頼み直す
		if ((res.status === 429 || res.status === 503) && job.tries < MAX_TRIES) {
			waiting.unshift(job);
			pause(res);
			return;
		}
		if (_DEV_) console.warn(`[HTTP${res.status}] Failed to fetch url preview`);
	} catch (err) {
		if (_DEV_) console.warn('Failed to fetch url preview', err);
	}
	job.resolve(null);
}

function next(): void {
	while (!paused && running < URL_PREVIEW_CONCURRENCY) {
		const job = waiting.shift();
		if (job == null) return;
		running++;
		void run(job).finally(() => {
			running--;
			next();
		});
	}
}

/**
 * リンクのプレビューを、画面全体で 2 件ずつ順番に取得する。取得できなければ null。
 * cancel を呼ぶと、まだ頼んでいなければ頼まない（表示が消えたとき用）
 */
export function fetchUrlPreview(url: string): { result: Promise<SummalyResult | null>; cancel: () => void } {
	let job!: Job;
	const result = new Promise<SummalyResult | null>(resolve => {
		job = { url, tries: 0, resolve };
	});
	waiting.push(job);
	next();
	return {
		result,
		cancel: () => {
			const index = waiting.indexOf(job);
			if (index === -1) return;
			waiting.splice(index, 1);
			job.resolve(null);
		},
	};
}
