/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DelayedError } from 'bullmq';
import type { TelemetryService } from '@/core/telemetry/TelemetryService.js';

type QueueTelemetryService = Pick<TelemetryService, 'startSpan'>;

/** Queueのprocessorを実行し、失敗処理をSpan内で行います。 */
export async function runQueueJob<T>(
	telemetryService: QueueTelemetryService,
	spanName: string,
	processJob: () => T | Promise<T>,
	onError: (error: Error) => void,
): Promise<T> {
	// 旗鯖fork: ジョブを後の時刻へ回した印（DelayedError）は失敗ではない。Spanも失敗にしないよう、Spanの外でQueueへ返します。
	let delayed: DelayedError | null = null;
	const result = await telemetryService.startSpan(spanName, async (): Promise<T | undefined> => {
		try {
			return await processJob();
		} catch (error) {
			if (error instanceof DelayedError) {
				delayed = error;
				return undefined;
			}
			// 失敗イベントを待たず、processor Spanがactiveな間にログと通知を行います。
			const normalizedError = error instanceof Error ? error : new Error(String(error));
			try {
				onError(normalizedError);
			} catch {
				// 失敗ログの処理が例外を投げても、Queueへは元のエラーを返します。
			}
			throw error;
		}
	});
	if (delayed != null) throw delayed;
	return result as T;
}
