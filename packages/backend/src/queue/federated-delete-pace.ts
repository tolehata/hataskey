/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Config } from '@/config.js';
import type { DeliverQueue } from '@/core/QueueModule.js';

// 投稿をまとめて削除する処理（全削除・ノート自動削除）が、ほかの人の配送と相手のサーバーを圧迫しないための決まり

/** 連合に出る投稿を消す間隔 */
export const FEDERATED_DELETE_INTERVAL = 1000;
/** 配送の待ちが多いときに、次に見に来るまでの長さの上限 */
const MAX_REST = 30 * 1000;

/**
 * 配送の待ちが多いときに休む長さ（ミリ秒）。休まなくてよければ 0。
 *
 * 境目は、配送の worker が 1 秒に送り出す上限（deliverJobPerSec）の 1 秒分。待ちがこれ以下なら、
 * 前に消した投稿の連絡はほぼ送り終えていて、次の 1 件を足しても、ほかの人の配送が待つのは
 * 「1 秒 + 投稿 1 件分」までで済む。境目を大きくすると、その分だけほかの人の配送が常に遅れる。
 * 再送待ち（delayed）は、止まっているサーバーがあると何日も残るので数えない。
 */
export async function getDeliverRestTime(config: Config, deliverQueue: DeliverQueue): Promise<number> {
	const perSec = config.deliverJobPerSec ?? 128;
	const waiting = await deliverQueue.getJobCountByTypes('waiting', 'prioritized');
	if (waiting <= perSec) return 0;
	// 上限の速さで送り切れるころに見に来る
	return Math.min(Math.ceil(waiting / perSec) * 1000, MAX_REST);
}
