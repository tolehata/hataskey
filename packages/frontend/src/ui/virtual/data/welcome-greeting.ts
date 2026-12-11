/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 起動の歓迎（おかえりなさい。本体の起動が MkToast の welcome で出すもの）を、UI V の出し方で出す時機。
// 歓迎は起動の画面（扉）が出ている間に届くので、すぐには出さずに預かる。扉が開いて景色が見えて（ready）から
// GREETING_DELAY_MS 置いて、1 度だけ出す（扉が開ききる前の動きと重ねない）。待つ間に景色が隠れたら（起動に失敗した・警告の窓が出た）、
// また見えてから数え直す。出し方（右上の島の札か、島に出せなければ操作の知らせ）は呼ぶ側が決める。
import { watch } from 'vue';
import type { Ref } from 'vue';

/** 景色が見えてから歓迎を出すまで（ms） */
export const GREETING_DELAY_MS = 700;

export function useWelcomeGreeting(o: { ready: Ref<boolean>; show: (message: string) => void }) {
	let pending: string | null = null;
	let timer: number | null = null;
	let disposed = false;

	function cancel() {
		if (timer == null) return;
		window.clearTimeout(timer);
		timer = null;
	}

	function arm() {
		if (disposed || pending == null || !o.ready.value || timer != null) return;
		timer = window.setTimeout(() => {
			timer = null;
			if (disposed || pending == null || !o.ready.value) return;
			const message = pending;
			pending = null;
			o.show(message);
		}, GREETING_DELAY_MS);
	}

	const stop = watch(o.ready, on => {
		if (on) arm();
		else cancel();
	});

	return {
		/** 歓迎の文を預かる（あとから届いたものが勝つ） */
		receive(message: string) {
			pending = message;
			arm();
		},
		dispose() {
			disposed = true;
			pending = null;
			cancel();
			stop();
		},
	};
}
