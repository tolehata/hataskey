/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Answer, Cell, Choice, Intent, Mutation, Question, Request, Resolution, Result, TalkState } from './types.js';
import { cancelsBatch, commandIntent, interruptWord, similarity } from './ja/commands.js';
import { planRequests } from './ja/requests.js';
import { smallTalkReply } from './ja/smalltalk.js';
import { matchRequestEdits } from './ja/resend.js';
import { calendarDay } from './ja/intents.js';
import { i18n } from '@/i18n.js';

export const copy = i18n.ts._hata._hatabo;
export const parse = planRequests as (raw: string, previous?: Intent | null, now?: Date, state?: TalkState) => Request[];
export function control(raw: string, state?: TalkState): string {
	return cancelsBatch(raw) ? 'batchStop' : interruptWord(raw, state);
}
export const talk = smallTalkReply as (d: Intent, state: TalkState) => { text: string; choices: string[]; next: TalkState };
export const matchEdits = matchRequestEdits as (prior: Request[], current: Request[]) => { pairs: Map<Request, Request>; left: Set<Request> };
export const day = calendarDay as (date: Date) => string;
export { commandIntent, similarity };

export function result(text: string, props: Omit<Answer, 'text'> = {}, context?: Intent): Result {
	return { type: 'result', answer: { text, ...props }, context };
}
export function ask(text: string, field?: keyof Intent, choices?: Choice[], inputType: Question['inputType'] = 'text', props: Omit<Answer, 'text'> = {}): Question {
	return { type: 'question', answer: { text, ...props }, field, choices, inputType };
}
export function mutation(kind: string, payload: unknown, answer: Answer, apply: Mutation['apply'], options: Pick<Mutation, 'confirm' | 'danger' | 'confirmLabel'> = {}): Mutation {
	return { type: 'mutation', kind, payload, answer, apply, ...options };
}
export function detail(pairs: [string, Cell | null | undefined][]) {
	return { columns: [copy.field, copy.value], rows: pairs.filter((pair): pair is [string, Cell] => pair[1] != null && pair[1] !== '') };
}
export function difference(pairs: [string, Cell | null | undefined, Cell | null | undefined][]) {
	return {
		columns: [copy.field, copy.before, copy.after],
		rows: pairs.filter(([, a, b]) => (a ?? '') !== (b ?? '')).map(row => row.map(c => c ?? '—')),
	};
}
export function normalized(text: string) {
	return text.normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/gu, ' ');
}

export function contains(source: string, query?: string) {
	return !query || normalized(source).includes(normalized(query));
}

export function inRange(value: string, d: Intent) {
	const date = value.slice(0, 10);
	return (!d.from || date >= d.from) && (!d.to || date <= d.to) && (!d.filterDate || date === d.filterDate);
}

export function named(items: { id: string; name: string; label?: string }[], d: Intent, none = copy.noMatch): string | Resolution {
	const query = normalized(d.match || '');
	const exact = items.filter(t => normalized(t.name) === query);
	const pool = d.targetId ? items.filter(t => t.id === d.targetId) : exact.length ? exact : items.filter(t => contains(t.name, query));
	// 部分一致は候補の提示だけに使い、利用者が選ぶまで変更しない。
	if (pool.length === 1 && (d.targetId || exact.length === 1)) return pool[0].id;
	if (!pool.length) return result(none);
	return ask(copy.chooseTarget, undefined, pool.slice(0, 12).map(t => ({ label: t.label || t.name, patch: { targetId: t.id } })));
}

export function duplicates(items: { id: string; name: string; label?: string }[], d: Intent): Question | undefined {
	if (d.separate || !d.title || d.targetId || d.verb && d.verb !== 'create') return;
	const close = items.map(t => ({ ...t, score: similarity(t.name, d.title) }))
		.filter(t => t.score >= 0.68).sort((a, b) => b.score - a.score).slice(0, 5);
	if (!close.length) return;
	return ask(copy.similar, undefined, [
		...close.map(t => ({ label: t.label || t.name, patch: { targetId: t.id, verb: 'list', list: true } })),
		{ label: copy.createAnother, patch: { separate: true } },
	]);
}

export function validDay(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validTime(value: string): boolean {
	return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function patchForAnswer(question: Question, input: string): Partial<Intent> | undefined {
	const text = input.trim();
	const explicit = question.choices?.find(t => t.label === text);
	if (explicit) return explicit.patch;
	if (!question.field || !text) return;
	if (question.inputType === 'date') return validDay(text) ? { [question.field]: text, invalidDate: false } : undefined;
	if (question.inputType === 'time') return validTime(text) ? { [question.field]: text, invalidTime: false, invalidEnd: false } : undefined;
	if (question.inputType === 'number') return /^\d{1,7}$/.test(text) ? { [question.field]: Number(text) } : undefined;
	return { [question.field]: text };
}

function stable(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(stable);
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
	return value;
}

export async function digest(value: unknown) {
	const data = new TextEncoder().encode(JSON.stringify(stable(value)));
	// 読み込み元にかかわらず、変更の重複判定には同じ SHA-256 を使う。
	const hash = crypto.subtle?.digest
		? new Uint8Array(await crypto.subtle.digest('SHA-256', data))
		: (await import('@noble/hashes/sha2.js')).sha256(data);
	return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}

export function answerText(answer: Answer): string {
	const table = answer.table;
	return [
		answer.text, ...(table ? [table.columns.join('\t'), ...table.rows.map(row => row.join('\t'))] : []),
		...(answer.order?.items ?? []).map(item => item.label),
		...(answer.notices ?? []).map(n => [new Date(n.at).toLocaleString(), n.label, n.actor, n.reaction, n.cw ?? n.body].filter(Boolean).join(' · ')),
		...(answer.notes ?? []).flatMap(n => n.text ? [n.text] : n.note && !n.note.cw && !n.note.isHidden ? [n.note.text || ''] : []),
	].filter(Boolean).join('\n');
}
