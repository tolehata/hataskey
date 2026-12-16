/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { requestId } from '@/utility/hata-request-id.js';
import { changeJournalRows, HATASK_MEAL_TEMPLATE_KEY, isJournalEntry, isMealTemplate, journalLocalDateTime } from '@/utility/hatask-journal.js';
import type { HataskJournalEntry, HataskMealTemplate } from '@/utility/hatask-journal.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { ask, contains, copy, digest, duplicates, inRange, mutation, named, result } from './core.js';
import type { Intent, Resolver } from './types.js';
import { changed, invalidated, listing, missingDateTime, report } from './records.js';

const scope = ['client', 'hatask'];
const key = 'meals';
const links = [{ label: 'Hatask · ' + copy.meal, path: '/hatask?tab=meal' }];
const slots: Record<string, string> = { breakfast: copy.breakfast, lunch: copy.lunch, dinner: copy.dinner, snack: copy.snack };
const levels: Record<string, string> = { ate: copy.ate, none: copy.none, little: copy.little };

function mealSlot(input?: string) {
	return Object.keys(slots).find(s => s === input || slots[s] === input) ??
		(/朝/.test(input || '') ? 'breakfast' : /昼/.test(input || '') ? 'lunch' : /夜|夕/.test(input || '') ? 'dinner' : /間食/.test(input || '') ? 'snack' : undefined);
}

async function readJournal(collection: string, signal?: AbortSignal) {
	try {
		const row = await misskeyApi('i/registry/get-detail', { scope, key: collection }, undefined, signal);
		if (!Array.isArray(row.value) || !row.updatedAt) throw new TypeError('Invalid journal');
		return { raw: row.value as unknown[], revision: row.updatedAt };
	} catch (error) {
		if ((error as { code?: string }).code !== 'NO_SUCH_KEY') throw error;
		return { raw: [] as unknown[], revision: null };
	}
}

export async function readMeals(signal?: AbortSignal) {
	return await readJournal(key, signal);
}

async function templates(signal?: AbortSignal) {
	return (await readJournal(HATASK_MEAL_TEMPLATE_KEY, signal)).raw.filter(isMealTemplate);
}

async function chooseTemplate(d: Intent, signal: AbortSignal) {
	const list = (await templates(signal)).filter(t => !d.slot || t.slot === d.slot);
	if (d.list) return listing(i18n.ts._hata._hatask._journal.mealTemplates, [copy.name, copy.meal, copy.status, copy.value],
		list.filter(t => contains(t.name, d.reference)).map(t => [t.name, slots[t.slot], levels[t.level], t.note || '—']), links);
	const candidates = list.filter(t => d.parentId ? t.id === d.parentId : contains(t.name, d.reference));
	const exact = candidates.filter(t => t.name === d.reference);
	const matching = exact.length ? exact : candidates;
	if (!matching.length) return result(copy.noMatch, { links });
	if (matching.length === 1 && (d.parentId || exact.length || (!d.reference && d.slot))) return matching[0];
	return ask(copy.chooseTarget, undefined, matching.slice(0, 12).map(t => ({
		label: [t.name, slots[t.slot], levels[t.level], t.note].filter(Boolean).join(' · '), patch: { parentId: t.id },
	})), 'text', { links });
}

async function save(value: unknown[], revision: string | null) {
	await misskeyApi('i/registry/set', { scope, key, value, expectedJournalRevision: revision });
	changed();
}

export const meals: Resolver = async (d, ctx) => {
	const missing = missingDateTime(d);
	if (missing) return missing;
	if (d.verb === 'open') return result(copy.openInApp, { links });
	let preset: HataskMealTemplate | undefined;
	if (d.option === 'mealTemplate' && !(d.list && d.targetId)) {
		const selected = await chooseTemplate(d, ctx.signal);
		if (!isMealTemplate(selected)) return selected;
		preset = selected;
	}
	const journal = await readMeals(ctx.signal);
	const rows = journal.raw.filter((row): row is HataskJournalEntry => isJournalEntry(row, 'meal'));
	const slot = preset?.slot ?? mealSlot(d.slot);
	const today = journalLocalDateTime(ctx.now);
	const verb = d.list ? 'list' : d.verb || 'create';
	if (verb === 'list') {
		const matches = rows.filter(m => (!d.targetId || m.id === d.targetId) && inRange(m.date, d) && (!d.date || m.date === d.date) &&
			(!slot || slot === m.slot) && (!d.level || d.level === m.level) && contains(m.note || '', d.match));
		return listing(copy.meal, [copy.date, copy.time, copy.meal, copy.value], matches.map(m => [m.date, m.time, slots[m.slot!], m.note || levels[m.level]]), links);
	}
	if (!['create', 'delete', 'edit'].includes(verb)) return result(copy.openInApp, { links });
	const names = rows.filter(m => inRange(m.date, d) && (!slot || m.slot === slot || !!d.targetId)).map(m => ({
		id: m.id, name: m.note || levels[m.level], label: [m.date, slots[m.slot!], m.note || levels[m.level]].join(' · '),
	}));
	const id = verb === 'create' ? requestId() : named(names, d);
	if (typeof id !== 'string') return id;
	const old = rows.find(t => t.id === id);
	if (old && ctx.previous?.version && await digest(old) !== ctx.previous.version) return result(copy.stale);
	const selectedSlot = slot || old?.slot;
	if (!selectedSlot) return ask(copy.whenMeal, undefined, Object.entries(slots).map(([value, label]) => ({ label, patch: { slot: value } })));
	const level = preset?.level ?? (d.level ? /抜いた|なかった|none/.test(d.level) ? 'none' : /少し|little/.test(d.level) ? 'little' : 'ate' : old?.level ?? 'ate');
	const note = preset?.note ?? (d.title || old?.note || '');
	if (!preset && !note && level !== 'none' && verb === 'create') return ask(copy.whatMeal, 'title');
	const value: HataskJournalEntry = { ...old, id, date: d.date || old?.date || today.date, time: d.time || old?.time || today.time, note, slot: selectedSlot, level };
	if (preset) value.reasons = level === 'ate' ? [] : [...preset.reasons];
	if (verb === 'create') {
		const duplicate = duplicates(rows.filter(m => m.date === value.date && m.slot === value.slot).map(m => ({ id: m.id, name: m.note || levels[m.level] })), preset ? { ...d, title: note || levels[level] } : d);
		if (duplicate) return duplicate;
	}
	if (verb === 'edit' && old && await digest(old) === await digest(value)) return d.title || preset ? result(copy.noChanges) : ask(copy.whatMeal, 'title');
	const next = changeJournalRows(journal.raw, verb === 'delete' ? { type: 'delete', id } : { type: 'save', value, existingId: old?.id });
	const title = note || levels[level];
	const { preview, answer } = report(copy.meal, verb, title, [
		[copy.meal, old && slots[old.slot!], slots[selectedSlot]], [copy.date, old?.date, value.date],
		[copy.time, old?.time, value.time], [copy.value, old?.note, note], [copy.status, old && levels[old.level], levels[level]],
		[copy.mealReason, old?.reasons?.join('、') || undefined, value.reasons?.join('、') || undefined],
	], links);
	return mutation('meal.' + verb, { id: old?.id, date: value.date, note, level, slot: selectedSlot, time: d.time, reasons: value.reasons }, preview, async () => {
		if (preset) {
			const latest = (await templates()).filter(t => t.id === preset.id);
			if (latest.length !== 1 || await digest(latest[0]) !== await digest(preset)) throw invalidated();
		}
		await save(next, journal.revision);
		const version = await digest(value);
		return {
			id, answer, version,
			undo: async () => {
				const latest = await readMeals();
				if (await digest(latest.raw) !== await digest(next)) return result(copy.stale);
				const reverse = report(copy.meal, 'undo', title, [], links);
				return mutation('meal.undo', { id, version }, reverse.preview, async () => {
					await save(journal.raw, latest.revision);
					return { id, answer: reverse.answer };
				}, { confirm: true });
			},
		};
	}, { danger: verb === 'delete', confirm: verb === 'delete' || !!preset });
};
