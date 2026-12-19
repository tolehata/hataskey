/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 新しい設定画面の「ホームで並べ替える」から、HataGoes のホームを並べ替えの状態で開くための約束。
// 設定の側が頼み、HataGoes（pages/hatagoes.vue）が開いたときに 1 回だけ受け取る

let requested = false;

/** 次に HataGoes が開いたとき、ホームを並べ替えの状態にする */
export function requestHatagoesHomeEdit(): void {
	requested = true;
}

/** 頼まれていたら true を返し、頼みを消す */
export function takeHatagoesHomeEdit(): boolean {
	const was = requested;
	requested = false;
	return was;
}
