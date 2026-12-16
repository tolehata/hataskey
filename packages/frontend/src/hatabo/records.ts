/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Answer, Cell, Intent, Link, Resolution, Result } from './types.js';
import { ask, copy, detail, difference, result, validDay, validTime } from './core.js';
import { i18n } from '@/i18n.js';

const format = i18n.tsx._hata._hatabo;
export const operation = (verb: string) => ({
	create: copy.create, edit: copy.edit, delete: copy.remove, restore: copy.restore, complete: copy.complete,
	reopen: copy.reopen, configure: copy.edit, progress: copy.edit, comment: copy.comment, agree: copy.updateAgreement, withdraw: copy.withdraw, renote: i18n.ts.renote,
	undo: copy.undo,
} as Record<string, string>)[verb] ?? copy.edit;

export function report(name: string, verb: string, title: string, fields: [string, Cell | null | undefined, Cell | null | undefined][], links?: Link[]) {
	const verbName = operation(verb);
	const action = { name, action: verbName, title: title || name };
	const changes = difference(fields);
	const table = verb === 'create' || verb === 'delete' || !changes.rows.length ? detail(fields.map(([key, before, after]) => [key, verb === 'delete' ? before : after])) : changes;
	const preview: Answer = { text: verb === 'undo' ? format.undoPreview(action) : format.preview(action), table, links };
	const answer: Answer = { text: verb === 'undo' ? format.undoApplied(action) : format.applied(action), table, links };
	return { preview, answer };
}

export function listing(name: string, columns: string[], rows: Cell[][], links?: Link[], context?: Intent): Result {
	const text = rows.length ? format.found({ name, count: String(rows.length) }) : copy.noMatch;
	return result(text, { links, table: rows.length ? { columns, rows: rows.slice(0, 20) } : undefined }, context);
}

export function missingDateTime(d: Intent): Resolution | undefined {
	if (d.invalidDate || d.date && !validDay(d.date)) return ask(copy.whichDate, 'date', undefined, 'date');
	if (d.invalidTime || d.time && !validTime(d.time)) return ask(copy.whichTime, 'time', undefined, 'time');
	if (d.invalidEnd || d.end && !validTime(d.end)) return ask(copy.whichEnd, 'end', undefined, 'time');
	return undefined;
}

export function invalidated() {
	return Object.assign(new Error('Stale item'), { code: 'HATABO_STALE' });
}
export function changed() {
	window.dispatchEvent(new Event('hatabo-hatask-changed'));
}
