/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reactive, shallowRef } from 'vue';
import { prefer } from '@/preferences.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 「ドライブとデータ」の行に出す、サーバーに聞かないと分からない値。ページを開いたときに 1 回聞き、取れるまでは null（行には出さない）

export type DriveSummary = {
	usage: number | null;
	capacity: number | null;
	/** 保存先のフォルダーの名前。ルートなら null */
	folder: string | null;
};

export const driveSummary = shallowRef<DriveSummary>({ usage: null, capacity: null, folder: null });

const isNumber = (value: unknown): value is number => typeof value === 'number';

export async function loadDriveSummary(): Promise<void> {
	const folderId = prefer.s.uploadFolder;
	const [info, folder] = await Promise.allSettled([
		misskeyApi('drive'),
		folderId == null ? Promise.resolve(null) : misskeyApi('drive/folders/show', { folderId }),
	]);
	driveSummary.value = {
		usage: info.status === 'fulfilled' && isNumber(info.value?.usage) ? info.value.usage : null,
		capacity: info.status === 'fulfilled' && isNumber(info.value?.capacity) ? info.value.capacity : null,
		folder: folder.status === 'fulfilled' && typeof folder.value?.name === 'string' ? folder.value.name : null,
	};
}

/** 書き出し・読み込みを頼んだ行の key。サーバーの回数の制限に当たらないよう、頼んだ行は、この画面を開いている間は押せなくする（再読み込みで消える） */
export const requestedJobs = reactive(new Set<string>());
