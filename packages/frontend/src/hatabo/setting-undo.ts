/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { copy, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import type { Effect, Link } from './types.js';

type Field = [string, string, string];

// 取り消しの提案時と承認後の両方で、本人と書き込んだ値が変わっていないことを確認する。
export function settingUndo(id: string, title: string, fields: Field[], current: () => boolean, restore: () => Promise<void>, links?: Link[]): Effect['undo'] {
	const owner = $i?.id;
	const valid = () => !!owner && owner === $i?.id && current();
	return async () => {
		if (!valid()) return result(copy.stale);
		const views = report(i18n.ts.settings, 'undo', title, fields.map(([label, before, after]) => [label, after, before]), links);
		return mutation('setting.undo', { id, fields }, views.preview, async () => {
			if (!valid()) throw invalidated();
			await restore();
			return { id, answer: views.answer };
		}, { confirm: true });
	};
}
