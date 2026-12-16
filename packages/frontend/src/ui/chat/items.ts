/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ChatItem, Section } from './layout-model.js';
import { editWorkspace, label, updateItem } from './workspace.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._hata._uiC;

export async function renameItem(section: Section, item: ChatItem) {
	const { canceled, result } = await os.inputText({
		title: i18n.ts.rename, default: label(item, section), minLength: 1, maxLength: 80,
	});
	if (!canceled && result.trim()) await updateItem(section, item.id, { name: result.trim() }).catch(() => {});
}

export async function removeItem(section: Section, item: ChatItem) {
	const { canceled } = await os.confirm({
		type: 'warning', title: copy.removeConfirmation, text: copy.removeHint, okText: i18n.ts.delete,
	});
	if (!canceled) await editWorkspace(next => {
		next[section] = next[section].filter(t => t.id !== item.id);
	}).catch(() => {});
}

export async function addTimeline() {
	const selected = await os.select({
		title: copy.addTimeline, items: [
			{ value: 'list', label: i18n.ts.lists },
			{ value: 'antenna', label: i18n.ts.antennas },
			{ value: 'channel', label: i18n.ts.channel },
		],
	});
	const kind = selected.result;
	if (!kind) return;
	try {
		const rows = kind === 'list' ? await misskeyApi('users/lists/list', {}) :
			kind === 'antenna' ? await misskeyApi('antennas/list', {}) : await misskeyApi('channels/followed', { limit: 100 });
		if (rows.length === 0) {
			await os.alert({ type: 'info', text: i18n.ts.nothing });
			return;
		}
		const picked = await os.select({ title: copy.addTimeline, items: rows.map(t => ({ value: t.id, label: t.name })) });
		const found = rows.find(t => t.id === picked.result);
		if (!found) return;
		await editWorkspace(layout => {
			const id = kind + ':' + found.id;
			const existing = layout.timelines.find(t => t.id === id);
			if (existing) existing.visible = true;
			else layout.timelines.push({ id, name: found.name.slice(0, 80), visible: true, pinned: false });
		});
	} catch {
		await os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	}
}
