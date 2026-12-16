/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import {
	createFavoriteFolder, deleteFavoriteFolder, favoriteFolderColorName, favoriteFolderColors, favoriteFolderCreationError,
	favoriteFolderMoveError, favoriteFolderPath, favoriteFoldersState, isFavoriteAccountCurrent, refreshFavoriteFolders,
	sortedFavoriteFolders, updateFavoriteFolder,
} from '@/utility/favorite-folders.js';
import { ask, contains, copy, digest, mutation, named, result } from './core.js';
import { invalidated, listing, report } from './records.js';
import type { Resolver } from './types.js';

const labels = i18n.ts._hata._favoriteFolders;
const links = [{ label: i18n.ts.favorites, path: '/my/favorites' }];

export const favoriteFolders: Resolver = async (d, ctx) => {
	const account = { id: $i?.id ?? null, token: $i?.token };
	const state = favoriteFoldersState;

	async function refresh() {
		if (!isFavoriteAccountCurrent(account)) throw invalidated();
		await refreshFavoriteFolders();
		if (state.loading || !state.loaded || !isFavoriteAccountCurrent(account)) throw invalidated();
	}

	await refresh();
	ctx.signal.throwIfAborted();
	const folders = sortedFavoriteFolders();
	if (d.list) {
		const rows = folders.filter(t => contains(favoriteFolderPath(t.id), d.query))
			.map(t => [favoriteFolderPath(t.id), favoriteFolderColorName(t.color), t.count]);
		if (!d.query) rows.push([labels.unfiled, '—', state.unfiledCount]);
		return listing(labels.tabs, [labels.folderName, labels.folderColor, copy.countLabel], rows, links);
	}
	if (!['create', 'edit', 'delete'].includes(d.verb || '')) return result(copy.unsupported);
	const creating = d.verb === 'create';
	const deleting = d.verb === 'delete';
	const id = creating ? undefined : named(folders.map(t => ({ ...t, label: favoriteFolderPath(t.id) })), d);
	if (id && typeof id !== 'string') return id;
	const old = folders.find(t => t.id === id);
	if (!creating && !old) return result(copy.noMatch);
	let parentId = old?.parentId ?? null;
	if (d.field === 'root') parentId = null;
	if (d.field === 'parent') {
		const roots = folders.filter(t => t.id !== id && t.parentId === null);
		const parent = roots.find(t => d.parentId ? t.id === d.parentId : t.name === d.parentTitle);
		if (!parent) {
			if (!roots.length || d.parentId) return result(labels.selectedFolderMissing, { links });
			return ask(labels.chooseDestination, undefined, roots.map(t => ({
				label: t.name, patch: { targetId: old?.id, parentId: t.id },
			})));
		}
		parentId = parent.id;
	}
	const problem = creating ? favoriteFolderCreationError(parentId) :
		old && old.parentId !== parentId ? favoriteFolderMoveError(old.id, parentId) : null;
	if (problem) return result(problem, { links });
	if ((creating || d.field === 'rename') && !d.title?.trim()) return ask(labels.folderName, 'title');
	if (d.awaiting && !d.color) return ask(labels.folderColor, undefined, favoriteFolderColors.map(c => ({
		label: favoriteFolderColorName(c), patch: { targetId: old?.id, color: c },
	})));
	const color = favoriteFolderColors.find(c => c === d.color) ?? old?.color ?? 'rose';
	const name = (d.title ?? old?.name ?? '').trim();
	if (!name || Array.from(name).length > 100) return result(labels.invalidName);
	const siblings = folders.filter(t => t.parentId === parentId && t.id !== id);
	if (!deleting && siblings.some(t => t.name === name)) return result(labels.duplicateName, { links });
	const position = d.position === -1 ? siblings.length : d.position;
	if (position != null && (position < 0 || position > siblings.length)) return result(copy.invalidValue);
	const patch = {
		...(name !== old?.name ? { name } : {}),
		...(color !== old?.color ? { color } : {}),
		...(parentId !== old?.parentId ? { parentId } : {}),
		...(position != null && position !== old?.position ? { position } : {}),
	};
	if (old && !deleting && !Object.keys(patch).length) return result(copy.noChanges, { links });
	const parentName = (parent: string | null) => parent ? favoriteFolderPath(parent) : labels.topLevel;
	const views = report(labels.tabs, d.verb!, name, [
		[labels.folderName, old?.name, name], [labels.folderColor, old && favoriteFolderColorName(old.color), favoriteFolderColorName(color)],
		[labels.changeDestination, old && parentName(old.parentId), parentName(parentId)],
		[copy.folderPosition, position != null && old ? old.position + 1 : undefined, position == null ? undefined : position + 1],
	], links);
	if (deleting && old) {
		const children = folders.filter(t => t.parentId === id);
		views.preview.text = i18n.tsx._hata._favoriteFolders.deleteFolderDescription({
			name: old.name, children: children.length, notes: old.count + children.reduce((sum, t) => sum + t.count, 0),
		});
	}
	// 確認後に親子関係・権限・ノート数が変わったら、古いプレビューでは書き込まない。
	const snapshot = () => digest([state.folderLimit, state.canCreateSubfolders, sortedFavoriteFolders()]);
	const before = await snapshot();
	const payload = creating ? { name, color, parentId } : { id, ...patch };
	return mutation('favoriteFolder.' + d.verb, payload, views.preview, async () => {
		await refresh();
		if (await snapshot() !== before || !isFavoriteAccountCurrent(account)) throw invalidated();
		if (deleting && old) {
			const removed = await deleteFavoriteFolder(old.id);
			views.answer.text += '\n' + i18n.tsx._hata._favoriteFolders.notesMovedToUnfiled({ count: removed.movedCount });
			return { id: old.id, answer: views.answer };
		}
		const saved = old ? await updateFavoriteFolder(old.id, patch) : await createFavoriteFolder({ name, color, parentId });
		return { id: saved.id, version: await digest(saved), answer: views.answer };
	}, { danger: deleting, confirmLabel: deleting ? labels.deleteFolder : undefined });
};
