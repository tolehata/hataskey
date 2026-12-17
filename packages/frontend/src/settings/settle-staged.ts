/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { finishSaving } from './server-stores.js';
import { stagedFailure } from './staged-failure.js';
import { staged } from './staged.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/** 反映を待つ変更があれば、どうするかを聞く。片付いて、離れてよければ true */
export async function settleStaged(apply: () => Promise<boolean>): Promise<boolean> {
	// もう送っている物は「破棄」できないので、結果を見てから聞く
	if (staged.applying.value) await staged.apply();
	if (staged.size.value === 0) return true;
	const copy = i18n.ts._hata._settingsHub._save;
	const { canceled, result } = await os.actions({
		type: 'warning',
		title: copy.leaveTitle,
		text: copy.leaveText,
		actions: [
			{ value: 'apply', text: copy.apply, primary: true },
			{ value: 'discard', text: copy.discard, danger: true },
			{ value: 'cancel', text: i18n.ts.cancel },
		],
	});
	if (canceled || result === 'cancel') return false;
	if (result === 'discard') {
		staged.discard();
		return true;
	}
	return await apply() && staged.size.value === 0;
}

async function applyOrAlert(): Promise<boolean> {
	const ok = await staged.apply();
	if (!ok && staged.error.value != null) void os.alert({ type: 'error', title: i18n.ts._hata._settingsHub._save.failed, text: stagedFailure(staged.error.value) });
	return ok;
}

/**
 * 再読み込み・UI やアカウントの切り替え・ログアウトの前に、ためた変更と保存の途中の変更を片付ける。片付かなければ false。
 * 残っていると、失われるか、ブラウザーが離れてよいかを聞く。apply は、反映して結果を知らせる物
 */
export async function settleBeforeReload(apply: () => Promise<boolean> = applyOrAlert): Promise<boolean> {
	return await settleStaged(apply) && await finishSaving();
}
