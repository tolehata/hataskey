/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import bytes from '@/filters/bytes.js';
import { copy, detail, result } from './core.js';
import type { Resolver } from './types.js';

// 数値だけを返す集計 API に限定し、ファイル・フォルダー・プレビューを取得しない。
export const driveUsage: Resolver = async (d, ctx) => {
	const owner = $i?.id;
	if (!owner || d.kind !== 'driveUsage') return result(copy.unsupported);
	const { capacity, usage } = await misskeyApi('drive', {}, undefined, ctx.signal);
	if ($i?.id !== owner) return result(copy.notAllowed);
	return result(i18n.ts.driveUsage, { table: detail([
		[i18n.ts.capacity, bytes(capacity, 2)], [i18n.ts.used, bytes(usage, 2)], [copy.freeSpace, bytes(Math.max(0, capacity - usage), 2)],
	]) });
};
