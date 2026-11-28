/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import type * as os from '@/os.js';
import { emojiStatusLabel } from '@/utility/hatafeed.js';
import { misskeyApi } from '@/utility/misskey-api.js';

/**
 * 通知・検索から開いた絵文字の申請のうち、審査の画面でも自分の申請の画面でも開かないものを知らせる。
 * ほかの人の処理済みの申請は、その結果と理由。見つからない申請は、見つからないことを投げる（呼び出し側が知らせる）。
 */
export async function openHataFeedEmojiNotification(refs: { emojiRequestId?: string | null; emojiChangeRequestId?: string | null }, alert: (props: Parameters<typeof os.alert>[0]) => Promise<unknown>): Promise<void> {
	const [request] = refs.emojiRequestId && !refs.emojiChangeRequestId ? await misskeyApi('hata/feedback/emoji-requests', { id: refs.emojiRequestId, limit: 1 }) as unknown as HataFeedEmojiRequest[] : [];
	if (!request) throw Object.assign(new Error('Emoji request not found'), { code: 'NO_SUCH_EMOJI_REQUEST' });
	await alert({ type: 'info', title: `:${request.name}: · ${emojiStatusLabel[request.status]}`, text: request.resolvedComment ?? '' });
}
