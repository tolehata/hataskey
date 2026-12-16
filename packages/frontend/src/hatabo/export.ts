/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Turn } from './types.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { journalLocalDateTime } from '@/utility/hatask-journal.js';

type Range = { from?: string; to?: string };

export function downloadFile(name: string, body: string, mime = 'application/json') {
	const url = URL.createObjectURL(new Blob([body], { type: mime + ';charset=utf-8' }));
	try {
		const anchor = window.document.createElement('a');
		anchor.download = name;
		anchor.href = url;
		anchor.click();
	} finally {
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}

export async function conversationHistory(range: Range = {}): Promise<Turn[]> {
	const owner = $i?.id;
	if (!owner) throw new Error('Sign in required');
	const entries: Turn[] = [];
	let untilId: string | undefined;
	for (;;) {
		const rows: Turn[] = await misskeyApi('hata/hatabo/history', { untilId, limit: 100 });
		if ($i?.id !== owner) throw new Error('Account changed');
		for (const turn of rows) {
			const date = journalLocalDateTime(new Date(turn.createdAt)).date;
			if ((!range.from || date >= range.from) && (!range.to || date <= range.to)) entries.push(turn);
		}
		const last = rows.at(-1);
		if (rows.length < 100 || !last || range.from && journalLocalDateTime(new Date(last.createdAt)).date < range.from) break;
		if (untilId === last.id) throw new Error('History cursor did not advance');
		untilId = last.id;
	}
	return entries.reverse();
}

export async function saveHistory(format: 'json' | 'txt', range?: Range) {
	const turns = (await conversationHistory(range)).filter(t => t.status !== 'pending');
	if (!turns.length) return false;
	const now = new Date();
	const title = 'HATabo-' + journalLocalDateTime(now).date + '.' + format;
	if (format === 'txt') {
		const body = turns.map(t => [t.createdAt, '> ' + t.message, t.answer].join('\n')).join('\n\n');
		downloadFile(title, body, 'text/plain');
	} else {
		downloadFile(title, JSON.stringify({ version: 1, exportedAt: now.toISOString(), conversations: turns }, null, 2));
	}
	return true;
}

export async function exportHistory() {
	const copy = i18n.ts._hata._hatabo;
	const { canceled, result } = await os.select({ title: copy.export, items: [{ value: 'json', label: 'JSON' }, { value: 'txt', label: 'TXT' }] });
	if (canceled) return;
	try {
		if (!await saveHistory(result === 'txt' ? 'txt' : 'json')) await os.alert({ type: 'info', text: copy.noMatch });
	} catch {
		await os.alert({ type: 'error', text: copy.failed });
	}
}
