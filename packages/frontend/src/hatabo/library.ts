/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { copy, contains, day, digest, duplicates, mutation, named, result, ask } from './core.js';
import { invalidated, report } from './records.js';
import type { Answer, Cell, Intent, Link, Resolution, ResolveContext } from './types.js';
import { i18n } from '@/i18n.js';
import { formTimestamp, localDateTime } from '@/utility/hatady-form.js';

export type Audience = 'private' | 'followers' | 'public';
export type Item = { id: string };
export type LibraryField = [string, Cell | null | undefined, Cell | null | undefined];
export const recordsLink = [{ label: 'Hatady · ' + copy.records, path: '/hatady?tab=records' }];
export const collectionLink = [{ label: 'Hatady · ' + copy.collection, path: '/hatady?tab=collection' }];
export const subjectLink = [{ label: 'Hatady · ' + copy.subject, path: '/hatady?tab=profile' }];
export const goalLink = [{ label: 'Hatady · ' + copy.goal, path: '/hatady?tab=home' }];

export const verbOf = (d: Intent) => d.list ? 'list' : d.verb ?? 'create';

export const stamp = (value: string) => localDateTime(value).slice(0, 16).replace('T', ' ');
export const yes = (value?: boolean) => value == null ? null : value ? copy.on : copy.off;
export function audience(visibility?: string): Audience | undefined {
	if (visibility === 'public' || visibility === 'followers' || visibility === 'private') return visibility;
	return undefined;
}
export const audienceName = (value?: string) => value === 'public' ? i18n.ts._visibility.public : value === 'followers' ? i18n.ts._visibility.followers : copy.private;

export function timestamp(d: Intent, now: Date, old?: string): string {
	if (!d.date && !d.time) return old || now.toISOString();
	const date = d.date || day(old ? new Date(old) : now);
	return d.time ? new Date(date + 'T' + d.time + ':00').toISOString() : formTimestamp(date, old);
}

export function candidate<T extends Item>(items: T[], d: Intent, title: (t: T) => string, label?: (t: T) => string): T | Resolution | undefined {
	const names = items.map(t => ({ id: t.id, name: title(t), label: label?.(t) }));
	if (verbOf(d) === 'create') return duplicates(names, d);
	const id = named(names, d);
	if (typeof id !== 'string') return id;
	return items.find(t => t.id === id) ?? result(copy.stale);
}

export function matches(d: Intent, t: Item, value: string) {
	return d.targetId ? t.id === d.targetId : contains(value, d.match || d.query);
}

// 同名の項目が複数あり得る。ID 順のページを最後まで読めないときは、取得できたものだけで更新対象を決めない。
export async function pages<T extends Item>(read: (untilId?: string) => Promise<T[]>, signal?: AbortSignal) {
	const rows: T[] = [];
	let untilId: string | undefined;
	for (;;) {
		signal?.throwIfAborted();
		const page = await read(untilId);
		rows.push(...page);
		if (page.length < 100) return rows;
		const next = page.at(-1)?.id;
		if (!next || next === untilId) throw invalidated();
		untilId = next;
	}
}

type Operation<T extends Item> = {
	name: string;
	title: string;
	links: Link[];
	fields: LibraryField[];
	old?: T;
	// 比較するのは編集対象の値だけ。集計値や作者の現在のプロフィールは除外する。
	version: (row: T) => unknown;
	reload: (id: string) => Promise<T | undefined>;
	save: () => Promise<string>;
	remove: (id: string) => Promise<unknown>;
	payload: unknown;
	confirm?: boolean;
	allowUndo?: boolean;
};

export function snapshot<T extends object>(row: T, keys: (keyof T)[]) {
	return keys.map(key => row[key] ?? null);
}

export async function libraryChange<T extends Item>(d: Intent, ctx: ResolveContext, op: Operation<T>): Promise<Resolution> {
	const { title, old, name, fields, links } = op;
	const verb = verbOf(d);
	const deleting = verb === 'delete';
	if (verb !== 'create' && !old) return result(copy.noMatch, { links });
	if (verb === 'restore') return result(copy.permanent, { links });
	const before = old && await digest(op.version(old));
	if (ctx.previous?.version && ctx.previous.version !== before) return result(copy.stale, { links });
	if (!deleting && old && fields.every(([, a, b]) => (a ?? '') === (b ?? ''))) {
		if (d.title || d.description || d.minutes != null || d.status || d.visibility || verb !== 'edit') return result(copy.noChanges, { links });
		return ask(copy.whichChange, d.kind === 'session' ? 'description' : 'title', undefined, 'text', { links });
	}
	const views = report(name, verb, title, fields, links);
	const ensureSame = async (id: string, version?: string) => {
		const row = await op.reload(id);
		if (!row || !version || await digest(op.version(row)) !== version) throw invalidated();
	};
	const payload = { id: old?.id, before, values: deleting ? null : op.payload };
	return mutation(d.kind + '.' + verb, payload, views.preview, async () => {
		if (old) await ensureSame(old.id, before);
		if (deleting && old) {
			await op.remove(old.id);
			return { id: old.id, answer: views.answer };
		}
		const id = await op.save();
		const next = await op.reload(id).catch(() => undefined);
		const version = next && await digest(op.version(next));
		const undo = !old && version && op.allowUndo !== false ? async () => {
			await ensureSame(id, version);
			const reverse = report(name, 'undo', title, [], links);
			const preview: Answer = { ...reverse.preview, table: views.preview.table };
			return mutation(d.kind + '.undo', { id, version }, preview, async () => {
				await ensureSame(id, version);
				await op.remove(id);
				return { id, answer: reverse.answer };
			}, { danger: true });
		} : undefined;
		return { id, version, answer: views.answer, undo };
	}, { danger: deleting, confirm: op.confirm });
}
