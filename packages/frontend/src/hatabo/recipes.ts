/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';
import type { HataskRecipe, HataskCookingRecord } from '@/utility/hatask-recipe.js';
import { HATASK_RECIPE_CATEGORIES, HATASK_COOKING_MEAL_SLOTS, recipeCategoryLabel, recipeVisibility, scaleRecipeAmount } from '@/utility/hatask-recipe.js';
import { i18n } from '@/i18n.js';
import { ask, copy, day, detail, digest, duplicates, inRange, mutation, named, normalized, result } from './core.js';
import { menuNames } from './hatask-intents.js';
import { readInstruction } from './ja/intents.js';
import { changed, invalidated, listing, missingDateTime, report } from './records.js';
import type { Intent, Resolution, Resolver } from './types.js';

const label = i18n.ts._hata._hatask._recipe;
const links = [{ label: 'Hatask · ' + label.title, path: '/hatask?tab=recipe' }];

async function consented() {
	try {
		const settings = await misskeyApi('i/registry/get', { scope: ['client', 'hatask'], key: 'settings' }) as { recipeConsentShown?: boolean } | null;
		return settings?.recipeConsentShown === true;
	} catch (e) {
		if ((e as { code?: string }).code === 'NO_SUCH_KEY') return false;
		throw e;
	}
}

function servings(count: number) {
	return String(count) + label.servingUnit;
}

function ingredients(items: HataskRecipe['ingredients'], scale = 1) {
	return items.map(item => [item.name, scale === 1 ? item.amount : scaleRecipeAmount(item.amount, scale)].filter(Boolean).join(' ')).join('\n');
}

function directions(items: HataskRecipe['steps']) {
	return items.map((step, index) => (index + 1) + '. ' + step.text).join('\n');
}

function show(row: HataskRecipe, count?: number) {
	const target = row.scalable && count ? count : row.servings;
	const caption = !row.scalable && count && count !== row.servings
		? i18n.tsx._hata._hatask._recipe.scalingDisabledInfo({ count: String(row.servings) }) : '';
	return result([row.title, caption].filter(Boolean).join('\n'), {
		summary: label.title + ' · ' + row.title,
		table: detail([
			[label.summary, row.summary], [label.category, recipeCategoryLabel(row.category)],
			[label.servingsAndAmount, servings(target)], [label.estimatedTime, row.minutes == null ? null : row.minutes + label.minuteUnit],
			[label.ingredients, ingredients(row.ingredients, target / row.servings)], [label.steps, directions(row.steps)], [label.tags, row.tags.join(' ')],
			[label.visibility, row.isDraft ? label.draft : recipeVisibility(row.visibility).label],
		]), links,
	});
}

async function currentRecipe(row: HataskRecipe) {
	const before = await misskeyApi('hatask/recipes/show', { recipeId: row.id });
	if (!before.isMine || before.updatedAt !== row.updatedAt) throw invalidated();
}

function deleteRecipe(row: HataskRecipe) {
	const views = report(label.title, 'delete', row.title, [
		[label.visibility, row.isDraft ? label.draft : recipeVisibility(row.visibility).label, null],
		[label.ingredients, ingredients(row.ingredients), null], [label.steps, directions(row.steps), null],
	], links);
	return mutation('recipe.delete', { id: row.id, version: row.updatedAt }, views.preview, async () => {
		await currentRecipe(row);
		await misskeyApi('hatask/recipes/delete', { recipeId: row.id });
		changed();
		return { id: row.id, answer: views.answer };
	}, { danger: true });
}

function saveRecipe(d: Intent, prior?: HataskRecipe) {
	const verb = prior ? 'edit' : 'create';
	const title = (d.title ?? prior?.title)?.trim();
	if (!title) return ask(copy.whichTitle, 'title');
	if (title.length > 128 || (d.description?.length ?? 0) > 512 || (d.tag?.length ?? 0) > 32) return result(copy.invalidValue);
	if (d.field && !d.input) return ask(d.field === 'ingredients' ? copy.ingredientInput : copy.stepInput, 'input', undefined, 'textarea');
	if (prior && !d.title && !d.description && !d.tag && !d.count && !d.category && !d.field && d.minutes == null && d.status !== 'draft') return ask(copy.whichChange, 'title');
	const parts = d.input?.split(/\r?\n|、/u).map(part => part.trim()).filter(Boolean) ?? [];
	const list = d.field !== 'ingredients' || d.how === 'append' ? [...(prior?.ingredients ?? [])] : [];
	const steps = d.field !== 'steps' || d.how === 'append' ? [...(prior?.steps ?? [])] : [];
	if (d.field === 'ingredients') {
		for (const part of parts) {
			const [name, ...amount] = part.split(/[\s:：]+/u);
			list.push({ name, amount: amount.join(' ') });
		}
	}
	if (d.field === 'steps') for (const text of parts) steps.push({ text, timerSeconds: null, timerLabel: '' });
	if (list.length > 60 || steps.length > 40 || list.some(i => !i.name || i.name.length > 64 || i.amount.length > 32) || steps.some(step => step.text.length > 1000)) return result(copy.invalidValue);
	// update は全項目置換。指定のない写真、タイマー、参照元と公開先を既存レシピから引き継ぐ。
	const data = {
		title, summary: d.description ?? prior?.summary ?? '',
		category: HATASK_RECIPE_CATEGORIES.find(c => c.id === d.category)?.id ?? prior?.category ?? 'main',
		servings: d.count ?? prior?.servings ?? 2, minutes: d.minutes ?? prior?.minutes ?? null, scalable: prior?.scalable ?? true,
		ingredients: list, steps, referenceLinks: prior?.referenceLinks ?? [],
		tags: [...new Set([...(prior?.tags ?? []), ...(d.tag ? [d.tag] : [])])],
		fileId: prior?.photo?.id, visibility: prior?.visibility ?? 'private', visibleUserIds: prior?.visibleUserIds ?? [],
		isDraft: d.status === 'draft' || (prior?.isDraft ?? true),
	};
	const views = report(label.title, verb, title, [
		[label.recipeName, prior?.title, title], [label.summary, prior?.summary, data.summary],
		[label.category, prior && recipeCategoryLabel(prior.category), recipeCategoryLabel(data.category)],
		[label.baseServings, prior && servings(prior.servings), servings(data.servings)], [label.estimatedTime, prior?.minutes, data.minutes],
		[label.ingredients, prior && ingredients(prior.ingredients), ingredients(list)], [label.steps, prior && directions(prior.steps), directions(steps)],
		[label.tags, prior?.tags.join(' '), data.tags.join(' ')],
		[label.visibility, prior && (prior.isDraft ? label.draft : recipeVisibility(prior.visibility).label), data.isDraft ? label.draft : recipeVisibility(data.visibility).label],
	], links);
	return mutation('recipe.' + verb, { ...data, recipeId: prior?.id }, views.preview, async () => {
		if (prior) await currentRecipe(prior);
		const saved = prior ? await misskeyApi('hatask/recipes/update', { ...data, recipeId: prior.id }) : await misskeyApi('hatask/recipes/create', data);
		changed();
		return { id: saved.id, version: await digest(saved.updatedAt), answer: views.answer,
			undo: !prior ? async () => deleteRecipe(saved) : undefined };
	}, { confirm: true });
}

async function recipe(d: Intent) {
	if (d.verb === 'create' && !d.title) return ask(copy.whichTitle, 'title');
	if (d.targetId) {
		const row = await misskeyApi('hatask/recipes/show', { recipeId: d.targetId });
		if (d.list || d.verb === 'list') return show(row, d.count);
		if (!row.isMine) return result(copy.notAllowed);
		return d.verb === 'delete' ? deleteRecipe(row) : saveRecipe(d, row);
	}
	const data = await misskeyApi('hatask/recipes/list', {
		scope: d.target === 'shared' ? 'shared' : 'mine', query: d.verb === 'create' ? undefined : d.match?.slice(0, 100),
		category: d.list ? HATASK_RECIPE_CATEGORIES.find(c => c.id === d.category)?.id : undefined,
		sort: d.by === 'title' || d.by === 'cooked' ? d.by : 'recent', limit: 100,
	});
	const rows = data.items.filter(row => !d.list || d.status !== 'draft' || row.isDraft);
	if (d.list) {
		if (rows.length === 1 && d.match) return show(rows[0], d.count);
		if (!d.match || rows.length === 0) return listing(label.title, [label.recipeName, label.category, label.baseServings, label.visibility],
			rows.map(row => [row.title, recipeCategoryLabel(row.category), row.servings, row.isDraft ? label.draft : recipeVisibility(row.visibility).label]), links);
	}
	const candidates = rows.map(row => ({ id: row.id, name: row.title, label: [row.title, '@' + row.user.username, servings(row.servings)].join(' · ') }));
	if (d.verb === 'create') return duplicates(candidates, d) ?? saveRecipe(d);
	const recipeId = named(candidates, d);
	if (typeof recipeId !== 'string') return recipeId;
	const row = rows.find(r => r.id === recipeId)!;
	if (d.list) return show(row, d.count);
	if (!row.isMine) return result(copy.notAllowed);
	return d.verb === 'delete' ? deleteRecipe(row) : saveRecipe(d, row);
}

function deleteCooking(row: HataskCookingRecord) {
	const views = report(copy.cooking, 'delete', row.title, [
		[label.cookedAt, new Date(row.cookedAt).toLocaleString(), null], [label.memo, row.memo, null],
		['Hatady', row.hatadyLogId ? copy.linkedCooking : undefined, null],
	], links);
	return mutation('cooking.delete', { recordId: row.id }, views.preview, async () => {
		await misskeyApi('hatask/recipes/cooked/delete', { recordId: row.id });
		changed();
		return { id: row.id, answer: views.answer };
	}, { danger: true });
}

const cooking: Resolver = async (d, ctx) => {
	if (d.list || d.verb === 'delete') {
		const items = await misskeyApi('hatask/recipes/cooked/list', { query: d.match, limit: 100 });
		const rows = items.filter(r => inRange(day(new Date(r.cookedAt)), d));
		if (d.list) return listing(copy.cooking, [label.recipeName, label.cookedAt, label.servingsAndAmount, label.ingredientCost, label.memo],
			rows.map(r => [r.title, new Date(r.cookedAt).toLocaleString(), servings(r.servings), r.cost ?? '—', r.memo]), links);
		const id = named(rows.map(r => ({ id: r.id, name: r.title, label: r.title + ' · ' + new Date(r.cookedAt).toLocaleString() })), d);
		return typeof id === 'string' ? deleteCooking(rows.find(r => r.id === id)!) : id;
	}
	if (!d.title) return ask(copy.whichTitle, 'title');
	const missing = missingDateTime(d);
	if (missing) return missing;
	const date = d.date || day(ctx.now);
	const at = new Date(date + 'T' + (d.time || ctx.now.toTimeString().slice(0, 5)) + ':00');
	if (!Number.isFinite(+at) || (d.amount ?? 0) > 10000000 || d.title.length > 128) return result(copy.invalidValue);
	let recipeId: string | undefined;
	if (d.target === 'recipe') {
		const { items } = await misskeyApi('hatask/recipes/list', { query: d.title, limit: 100, scope: 'mine' });
		const id = named(items.map(r => ({ name: r.title, id: r.id })), { ...d, match: d.title });
		if (typeof id !== 'string') return id;
		recipeId = id;
	}
	const mealSlot = HATASK_COOKING_MEAL_SLOTS.find(slot => slot.id === d.slot);
	const data = { title: d.title, recipeId, cookedAt: +at, durationSeconds: d.minutes == null ? undefined : d.minutes * 60,
		servings: d.count || 1, mealSlot: mealSlot?.id, memo: d.memo, cost: d.amount, visibility: 'private' as const, recordToHatady: !!d.on };
	const views = report(copy.cooking, 'create', d.title, [
		[label.cookedAt, null, at.toLocaleString()], [label.servingsAndAmount, null, servings(data.servings)], [label.duration, null, d.minutes == null ? null : d.minutes + label.minuteUnit],
		[label.meal, null, mealSlot?.label], [label.ingredientCost, null, d.amount], [label.memo, null, d.memo], [label.visibility, null, label.visibilityPrivate], ['Hatady', null, d.on ? copy.on : copy.off],
	], links);
	return mutation('cooking.create', data, views.preview, async () => {
		const saved = await misskeyApi('hatask/recipes/cooked/create', data);
		changed();
		return { id: saved.id, answer: d.on && !saved.hatadyLogId ? { ...views.answer, text: views.answer.text + '\n' + copy.notLinked } : views.answer,
			undo: async () => deleteCooking(saved) };
	}, { confirm: true });
};

async function shopping(d: Intent, signal: AbortSignal): Promise<Resolution> {
	const input = d.input ? readInstruction(d.input) : undefined;
	if (input && !input.balanced) return result(copy.invalidValue, { links });
	const names = input ? menuNames(input) : d.recipeNames ?? [];
	if (!names.length) return ask(copy.mealNames, 'input', undefined, 'textarea', { links });
	if (names.length > 5 || names.some(t => !t.trim() || t.length > 100) || new Set(names.map(normalized)).size !== names.length ||
		(d.count != null && !Number.isInteger(d.count))) return result(copy.shoppingLimit, { links });
	const selected: HataskRecipe[] = [];
	for (const [i, name] of names.entries()) {
		const id = d.ids?.[i];
		if (id) {
			const saved = await misskeyApi('hatask/recipes/show', { recipeId: id }, undefined, signal);
			if (!saved.isMine || saved.id !== id || normalized(saved.title) !== normalized(name)) return result(copy.stale, { links });
			selected.push(saved);
			continue;
		}
		const data = await misskeyApi('hatask/recipes/list', { scope: 'mine', query: name, sort: 'recent', limit: 100 }, undefined, signal);
		const matches = data.items.filter(row => row.isMine && normalized(row.title) === normalized(name));
		if (!matches.length) return result(name + ' · ' + copy.noMatch, { links, summary: copy.noMatch });
		if (matches.length > 1) {
			return ask(copy.chooseTarget, undefined, matches.slice(0, 12).map((t, pos) => ({
				label: [t.title, servings(t.servings), t.updatedAt.slice(0, 10), '#' + (pos + 1)].join(' · '),
				patch: { ids: [...selected.map(r => r.id), t.id] },
			})), 'text', { links });
		}
		selected.push(matches[0]);
	}
	const grouped = new Map<string, { name: string; amounts: string[]; titles: string[] }>();
	const recipesUsed: string[] = [];
	for (const row of selected) {
		const target = row.scalable && d.count ? d.count : row.servings;
		if (!row.ingredients.some(t => t.name.trim())) return result(row.title + ' · ' + copy.noIngredients, { links, summary: copy.noIngredients });
		recipesUsed.push(row.title + ' · ' + servings(target) + (d.count && d.count !== target ? ' (' + copy.fixedAmount + ')' : ''));
		for (const item of row.ingredients) {
			const key = normalized(item.name);
			if (!key) continue;
			const entry = grouped.get(key) ?? { name: item.name, amounts: [], titles: [] };
			entry.amounts.push(item.amount ? scaleRecipeAmount(item.amount, target / row.servings) : '—');
			entry.titles.push(row.title);
			grouped.set(key, entry);
		}
	}
	return result([copy.shopping, ...recipesUsed].join('\n'), {
		summary: copy.shopping, links,
		table: { columns: [label.ingredientName, copy.quantity, label.title], rows: [...grouped.values()].map(t => [t.name, t.amounts.join(' + '), t.titles.join(' / ')]) },
	}, { ...d, input: undefined, recipeNames: names, ids: selected.map(t => t.id) });
}

export const recipes: Resolver = async (d, ctx) => {
	if (d.verb === 'open') return result(copy.openInApp, { links });
	if (d.count != null && (d.count < 1 || d.count > 50) || (d.minutes ?? 0) > 1440) return result(copy.invalidValue);
	if (!await consented()) return result(copy.recipeConsent, { links });
	if (d.field === 'shopping') return shopping(d, ctx.signal);
	return d.kind === 'cooking' ? cooking(d, ctx) : recipe(d);
};
