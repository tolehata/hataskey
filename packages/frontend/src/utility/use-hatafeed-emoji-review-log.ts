/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-24): 絵文字の審査一覧の状態（キャンバス HataFeedEmojiAdmin* の hfLogVals）。結果・種類・審査した人・期間・言葉で絞り込む。

import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { EmojiReviewLogKind, EmojiReviewLogPeriod, EmojiReviewLogResponse, EmojiReviewLogRow, EmojiReviewResult } from '@/utility/hatafeed-emoji-review.js';
import { formatEmojiDayHeading } from '@/utility/hatafeed-emoji-format.js';
import { emojiReviewSince } from '@/utility/hatafeed-emoji-review.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const PAGE = 30;

export function useHataFeedEmojiReviewLog() {
	const result = ref<EmojiReviewResult | 'all'>('all');
	const kind = ref<EmojiReviewLogKind | 'all'>('all');
	const reviewerId = ref<string>('all');
	const period = ref<EmojiReviewLogPeriod>('month');
	const query = ref('');
	const rows = ref<EmojiReviewLogRow[]>([]);
	const counts = ref<Record<EmojiReviewResult, number>>({ approved: 0, held: 0, rejected: 0 });
	const reviewers = ref<Misskey.entities.UserLite[]>([]);
	const selectedId = ref<string | null>(null);
	const loading = ref(false);
	const ready = ref(false);
	const failed = ref(false);
	let generation = 0;

	const total = computed(() => result.value === 'all' ? counts.value.approved + counts.value.held + counts.value.rejected : counts.value[result.value]);
	const hasMore = computed(() => rows.value.length < total.value && rows.value.length > 0);
	const selected = computed<EmojiReviewLogRow | null>(() => rows.value.find(row => row.id === selectedId.value) ?? rows.value[0] ?? null);
	/** 日付の見出しを付けた並び */
	const groups = computed<{ row: EmojiReviewLogRow; heading: string | null }[]>(() => rows.value.map((row, index) => {
		const heading = formatEmojiDayHeading(row.at);
		return { row, heading: index === 0 || formatEmojiDayHeading(rows.value[index - 1].at) !== heading ? heading : null };
	}));

	function countOf(id: EmojiReviewResult | 'all'): number { return id === 'all' ? counts.value.approved + counts.value.held + counts.value.rejected : counts.value[id]; }

	async function load(more = false): Promise<void> {
		const current = ++generation;
		loading.value = true;
		failed.value = false;
		const since = emojiReviewSince(period.value);
		try {
			const response = await misskeyApi('hata/feedback/emoji-reviews' as never, {
				...(result.value === 'all' ? {} : { result: result.value }),
				...(kind.value === 'all' ? {} : { kind: kind.value }),
				...(reviewerId.value === 'all' ? {} : { reviewerId: reviewerId.value }),
				...(since ? { since: since.toISOString() } : {}),
				...(query.value.trim() ? { query: query.value.trim() } : {}),
				offset: more ? rows.value.length : 0, limit: PAGE,
			} as never) as unknown as EmojiReviewLogResponse;
			if (current !== generation) return;
			const seen = new Set(more ? rows.value.map(row => row.id) : []);
			rows.value = [...(more ? rows.value : []), ...response.reviews.filter(row => !seen.has(row.id))];
			counts.value = response.counts;
			reviewers.value = response.reviewers;
			ready.value = true;
		} catch {
			if (current === generation) failed.value = true;
		} finally {
			if (current === generation) loading.value = false;
		}
	}

	watch([result, kind, reviewerId, period, query], () => { void load(); });
	onBeforeUnmount(() => { generation++; });

	return reactive({ result, kind, reviewerId, period, query, rows, groups, counts, reviewers, selectedId, selected, loading, ready, failed, total, hasMore, countOf, load });
}

export type HataFeedEmojiReviewLogState = ReturnType<typeof useHataFeedEmojiReviewLog>;
