/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// オンラインの数と一覧（設計 6.6・6.7.5）。モックの作り物（logic/online-count.js）は使わず、本物の API を読む。
// 数は get-online-users-count を 15 秒ごとに読み直す（タブが隠れている間は休み、戻ったらすぐ読む）。最初の数が届くまでは null（画面は「–」を出す）。
// 読めなかった回は、前に読めた数のまま（一度出した数を「–」に戻さない）。

import { ref } from 'vue';
import type * as Misskey from 'misskey-js';
import type { Ref } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';

/** オンラインの一覧の 1 行。place は Task 9 の API の「いる所」 */
export type VOnlineUser = Misskey.entities.HataUiVOnlineUsersResponse['users'][number];

export function useOnlineCount(intervalMs = 15000): { count: Ref<number | null>; stop(): void } {
	const count = ref<number | null>(null);
	let stopped = false;
	/** 読み始めた回の番号と、数を当てた回の番号（遅れて届いた古い返事で、新しい数を戻さない） */
	let started = 0;
	let applied = 0;

	async function read() {
		const seq = ++started;
		try {
			const res = await misskeyApi('get-online-users-count', {});
			if (stopped || seq < applied) return;
			applied = seq;
			count.value = res.count;
		} catch {
			// 読めなかった回は前の数のまま（まだ一度も読めていなければ null のまま）
		}
	}

	void read();
	const readIfVisible = () => { if (!window.document.hidden) void read(); };
	const timer = window.setInterval(readIfVisible, intervalMs);
	window.document.addEventListener('visibilitychange', readIfVisible);

	return {
		count,
		stop() {
			stopped = true;
			window.clearInterval(timer);
			window.document.removeEventListener('visibilitychange', readIfVisible);
		},
	};
}

/** オンラインの一覧（左上の人の一覧の「オンライン」の節）。自分・姿を見せない人などはサーバーが外す */
export async function fetchOnlineUsers(): Promise<VOnlineUser[]> {
	const res = await misskeyApi('hata/ui-v/online-users', {});
	return res.users;
}
