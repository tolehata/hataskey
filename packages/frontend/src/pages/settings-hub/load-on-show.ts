/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onMounted } from 'vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/**
 * 板を出したときに、保存されている値を読む。設定の画面が KeepAlive に残っていて、戻ってきたときも読み直す
 * （ほかの画面で変わった値に、古い写しを重ねて書かないように）。読めなければ知らせる
 */
export function loadOnShow(load: () => Promise<void>): void {
	const run = () => {
		load().catch(error => {
			console.error(error);
			os.toast(i18n.ts._hata._settingsHub._notify._load.failed);
		});
	};
	// KeepAlive の中では、はじめて出したときも activated が来る。そのときは onMounted で読んでいる
	let first = true;
	onMounted(run);
	onActivated(() => {
		if (first) {
			first = false;
			return;
		}
		run();
	});
}
