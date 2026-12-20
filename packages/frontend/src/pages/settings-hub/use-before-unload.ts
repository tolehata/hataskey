/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';

/**
 * when() が true の間、ページを閉じる・読み込み直すときにブラウザーの確認を出す（テーマの編集・引き継ぎの途中）。
 * 部品が出ている間だけ働く。設定のページは KeepAlive に残るので、隠れている間も外す
 */
export function useBeforeUnload(when: () => boolean): void {
	const onBeforeUnload = (ev: BeforeUnloadEvent) => {
		if (!when()) return;
		ev.preventDefault();
		// 古いブラウザーは returnValue で確認を出す
		ev.returnValue = '';
	};
	let on = false;
	const add = () => {
		if (on) return;
		on = true;
		window.addEventListener('beforeunload', onBeforeUnload);
	};
	const remove = () => {
		on = false;
		window.removeEventListener('beforeunload', onBeforeUnload);
	};
	onMounted(add);
	onActivated(add);
	onDeactivated(remove);
	onBeforeUnmount(remove);
}
