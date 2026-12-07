/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 連合なしにする前の確認を、投稿欄の中の小さなガラスの板（VLocalOnlyConfirm.vue）で聞くための口。
// 本物の投稿欄（MkPostForm）の confirmLocalOnly に ask を渡し、板の choose を answer に渡す。
// 下の入力バー（VInputBar.vue）と、ほかのページで浮かべる投稿欄（Task 23b）の両方で使う。
// 「今後表示しない」の保存（neverShowLocalOnlyInfo）は本物の投稿欄が受け持つので、ここでは答えを返すだけ。

import { readonly, ref } from 'vue';
import type { PostFormLocalOnlyConfirm } from '@/types/post-form.js';

/** 板で選べるもの（null はやめる） */
export type LocalOnlyChoice = 'ok' | 'neverShow';

type Answer = Awaited<ReturnType<PostFormLocalOnlyConfirm>>;

export function useLocalOnlyConfirm() {
	/** 板を出しているか */
	const shown = ref(false);
	let pending: ((a: Answer) => void) | null = null;

	/** 答える（開いていなければ何もしない）。null ならやめる */
	function answer(choice: LocalOnlyChoice | null) {
		const resolve = pending;
		pending = null;
		shown.value = false;
		resolve?.(choice ? { canceled: false, result: choice } : { canceled: true, result: undefined });
	}

	/** 板を開いて答えを待つ。開いている間にもう一度聞かれたら、前の問いはやめたことにする（板は 1 枚だけ） */
	const ask: PostFormLocalOnlyConfirm = () => {
		answer(null);
		shown.value = true;
		return new Promise<Answer>(resolve => { pending = resolve; });
	};

	return { shown: readonly(shown), ask, answer };
}
