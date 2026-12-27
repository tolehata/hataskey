/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// URL プレビューの取得と要約を、web のイベントループの外で行うスレッド。起動と打ち切りは UrlPreviewWorkerPool がする
import { parentPort, workerData } from 'node:worker_threads';
import { summaly } from '@misskey-dev/summaly';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import { previewRequestAgent, withPreviewRequestBudget } from '@/misc/preview-request-budget.js';
import type { SummalyResult } from '@misskey-dev/summaly';
import type { Config } from '@/config.js';

export type UrlPreviewWorkerConfig = Pick<Config, 'allowedPrivateNetworks' | 'deliverJobConcurrency' | 'outgoingAddress' | 'proxy' | 'proxyBypassHosts' | 'userAgent'>;

export type UrlPreviewJob = {
	url: string;
	lang: string;
	userAgent: string;
	followRedirects: boolean;
	contentLengthRequired: boolean;
	timeout: number;
	maxBytes: number;
};

export type UrlPreviewWorkerMessage = 'ready' | { ok: true; summary: SummalyResult } | { ok: false; message: string };

const port = parentPort!;
const send = (message: UrlPreviewWorkerMessage) => port.postMessage(message);

// agent を渡さないと素の Node の HTTP になり、プライベート IP への接続を遮断できない。
// プロキシを使うかどうかに関わらず、必ず HttpRequestService の agent を通す
const httpRequestService = new HttpRequestService(workerData as UrlPreviewWorkerConfig as Config);
const agent = {
	http: previewRequestAgent(httpRequestService.httpAgent),
	https: previewRequestAgent(httpRequestService.httpsAgent),
};

port.on('message', (job: UrlPreviewJob) => {
	withPreviewRequestBudget({
		maxBytes: job.maxBytes, timeout: job.timeout, signal: new AbortController().signal,
	}, () => summaly(job.url, {
		followRedirects: job.followRedirects,
		lang: job.lang,
		agent,
		userAgent: job.userAgent,
		operationTimeout: job.timeout,
		contentLengthLimit: job.maxBytes,
		contentLengthRequired: job.contentLengthRequired,
	})).then(
		summary => send({ ok: true, summary }),
	).catch(
		(error: unknown) => send({ ok: false, message: error instanceof Error ? error.message : String(error) }),
	);
});

send('ready');
