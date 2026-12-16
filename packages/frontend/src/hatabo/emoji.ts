/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { customEmojis, fetchCustomEmojis } from '@/custom-emojis.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { canManageEmoji, canOpenHataFeed, portalNameError } from '@/utility/hatafeed-emoji-portal.js';
import { isEmojiName } from '@/utility/use-hatafeed-emoji-request.js';
import { emojiRequestDisplayStatus, emojiStatusLabel } from '@/utility/hatafeed.js';
import type { HataFeedEmojiChangeRequest, HataFeedEmojiRequest } from '@/utility/hatafeed.js';
import { ask, contains, copy, detail, digest, mutation, named, normalized, result } from './core.js';
import type { Link, Resolver } from './types.js';
import { invalidated, listing, report } from './records.js';

const requestLinks: Link[] = [{ label: copy.emojiRequest, path: '/hatafeed?tab=emoji' }];
const requestLink = (name = '') => ({ label: canManageEmoji() ? copy.emojiAdd : copy.emojiWizard, path: '/hatafeed?tab=emoji&newEmoji=' + encodeURIComponent(name || '-') });
const label = (t: HataFeedEmojiRequest) => emojiStatusLabel[emojiRequestDisplayStatus(t)] || emojiStatusLabel[t.status] || t.status;

export const requests: Resolver = async (d, ctx) => {
	if (d.field === 'quota') {
		const quota = await misskeyApi('hata/feedback/emoji-quota', {}, undefined, ctx.signal);
		return result(copy.emojiRequest, { links: requestLinks, table: detail([
			[copy.emojiLeft, quota.remaining + ' / ' + quota.limit],
			[copy.emojiReset, quota.resetAt && new Date(quota.resetAt).toLocaleString()],
		]) });
	}
	if (d.field === 'categories') {
		const categories = await misskeyApi('hata/feedback/emoji-categories', {}, undefined, ctx.signal);
		return listing(copy.emojiCategories, [copy.category], categories.filter(c => contains(c, d.match)).map(c => [c]), requestLinks);
	}
	if (d.field === 'changes') {
		const changes = await misskeyApi('hata/feedback/emoji-change-requests', { mine: true, limit: 100 }, undefined, ctx.signal) as unknown as HataFeedEmojiChangeRequest[];
		const own = changes.filter(t => t.requestedBy?.id === $i?.id && contains(t.name, d.match?.replace(/^:|:$/gu, '')));
		const action = i18n.ts._hata._hatafeed._emojiChangeCommon;
		return listing(copy.emojiChanges, [copy.name, copy.recordType, copy.status, copy.date], own.map(t => [
			t.name, t.kind === 'withdraw' ? action.withdraw : action.imageUpdate, emojiStatusLabel[t.status], new Date(t.createdAt).toLocaleDateString(),
		]), [...own.slice(0, 5).map(t => ({ label: ':' + t.name + ':', path: '/hatafeed?tab=emoji&emojiChangeRequestId=' + t.id })), ...requestLinks]);
	}
	if (!d.list && d.verb !== 'list' && d.verb !== 'delete') {
		const name = d.title?.trim().replace(/^:|:$/gu, '') || '';
		if (name && (canManageEmoji() ? portalNameError(name, false) : !isEmojiName(name))) return ask(copy.emojiName, 'title');
		if (canManageEmoji()) return result(copy.finishEmoji, { links: [requestLink(name)] });
		const quota = await misskeyApi('hata/feedback/emoji-quota', {}, undefined, ctx.signal);
		const links = [requestLink(name), ...requestLinks];
		const table = detail([
			[copy.name, name || '—'], [copy.emojiLeft, quota.limit > 0 ? quota.remaining + ' / ' + quota.limit : '—'],
			[copy.emojiReset, quota.resetAt && new Date(quota.resetAt).toLocaleString()],
		]);
		return result(copy.emojiContinue, { table, links });
	}
	const rows = (await misskeyApi('hata/feedback/emoji-requests', { mine: true, query: d.match || undefined, limit: 100 }, undefined, ctx.signal) as HataFeedEmojiRequest[])
		.filter(t => t.requestedBy?.id === $i?.id);
	if (d.list || d.verb === 'list') {
		return listing(copy.emojiRequest, [copy.name, copy.status, copy.date], rows.map(t => [t.name, label(t), new Date(t.createdAt).toLocaleDateString()]),
			[...rows.slice(0, 5).map(t => ({ label: ':' + t.name + ':', path: '/hatafeed?tab=emoji&emojiRequestId=' + t.id })), ...requestLinks]);
	}
	const id = named(rows.map(t => ({ id: t.id, name: t.name, label: t.name + ' · ' + label(t) })), d);
	if (typeof id !== 'string') return id;
	const row = rows.find(t => t.id === id)!;
	if (!['pending', 'held'].includes(row.status)) return result(copy.openInApp, { links: requestLinks });
	const views = report(copy.emojiRequest, 'withdraw', row.name, [[copy.name, row.name, row.name], [copy.status, label(row), emojiStatusLabel.cancelled]], requestLinks);
	return mutation('request.withdraw', { id }, views.preview, async () => {
		const current = (await misskeyApi('hata/feedback/emoji-requests', { mine: true, id, limit: 1 }) as HataFeedEmojiRequest[])[0];
		if (current?.id !== id || current.requestedBy?.id !== $i?.id || current.status !== row.status) throw invalidated();
		await misskeyApi('hata/feedback/emoji-requests/cancel', { requestId: id });
		return { id, answer: views.answer };
	}, { confirm: true, danger: true, confirmLabel: copy.withdraw });
};

function editor(emoji: entities.EmojiDetailed, initial: entities.EmojiDetailed): Link {
	return {
		label: i18n.ts.edit,
		open: async () => {
			if (!canManageEmoji()) throw invalidated();
			const current = await misskeyApi('emoji', { name: emoji.name });
			if (current.id !== emoji.id || await digest(current) !== await digest(emoji)) throw invalidated();
			const os = await import('@/os.js');
			const { dispose } = await os.popupAsyncWithDialog(import('@/pages/emoji-edit-dialog.vue').then(t => t.default), {
				emoji: initial,
			}, {
				done: () => { void fetchCustomEmojis(true); },
				closed: () => dispose(),
			});
		},
	};
}

export const emojis: Resolver = async (d, ctx) => {
	const query = d.query?.trim().replace(/^:|:$/gu, '');
	if (d.kind === 'findEmoji') {
		ctx.phase(copy.searching, true);
		if (!customEmojis.value.length) await fetchCustomEmojis();
		const matches = customEmojis.value.filter(t => [t.name, t.category, ...t.aliases].some(s => contains(s || '', query)));
		const response = listing(i18n.ts.customEmojis, [copy.name, copy.category, copy.aliases], matches.map(t => [':' + t.name + ':', t.category || '—', t.aliases.join(', ')]));
		response.answer.images = matches.filter(t => !t.isSensitive).slice(0, 8).map(t => ({ name: ':' + t.name + ':', url: t.url }));
		return response;
	}
	const title = d.title?.trim().replace(/^:|:$/gu, '');
	if (!canManageEmoji()) {
		if (canOpenHataFeed() && (!d.verb || d.verb === 'create')) return requests({ ...d, kind: 'request', title }, ctx);
		return result(copy.notAllowed, { links: canOpenHataFeed() ? requestLinks : undefined });
	}
	if (title && portalNameError(title, false)) return ask(copy.emojiName, 'title');
	const links = [{ label: i18n.ts.customEmojis, path: '/custom-emojis-manager' }];
	if (!d.verb || d.verb === 'create') {
		return result(copy.finishEmoji, { links: canOpenHataFeed() ? [requestLink(title)] : links });
	}
	if (!['edit', 'delete'].includes(d.verb)) return result(copy.unsupported);
	const target = d.match?.trim().replace(/^:|:$/gu, '');
	if (!target) return ask(copy.whichEmoji, 'match');
	if (portalNameError(target, false)) return ask(copy.emojiName, 'match');
	const matches = customEmojis.value.filter(t => contains(t.name, target));
	const exact = matches.find(t => normalized(t.name) === normalized(target));
	if (!exact && matches.length) return ask(copy.whichEmoji, 'match', matches.slice(0, 10).map(t => ({ label: ':' + t.name + ':', patch: { match: t.name } })));
	const old = await misskeyApi('emoji', { name: exact?.name || target }, undefined, ctx.signal);
	if (old.host != null || !old.id) return result(copy.noMatch);
	const aliases = d.aliases?.split(/[\s,、]+/u).filter(Boolean);
	const edit = { id: old.id, name: title || old.name, aliases, category: d.category, license: d.license };
	const deleting = d.verb === 'delete';
	if (!deleting) {
		if (title && title !== old.name && customEmojis.value.some(t => t.name === title)) return result(copy.already, { links });
		return result(copy.openInApp, { links: [editor(old, {
			...old, name: edit.name, aliases: aliases ?? old.aliases, category: d.category ?? old.category, license: d.license ?? old.license,
		})] });
	}
	const views = report(i18n.ts.customEmojis, d.verb, ':' + old.name + ':', [
		[copy.name, old.name, edit.name], [copy.category, old.category, edit.category ?? old.category],
		[copy.aliases, old.aliases.join(', '), (edit.aliases || old.aliases).join(', ')], [copy.license, old.license, edit.license ?? old.license],
	], links);
	if (!old.isSensitive) views.preview.images = [{ url: old.url, name: ':' + old.name + ':' }];
	return mutation('add.delete', { id: old.id }, views.preview, async () => {
		const next = await misskeyApi('emoji', { name: old.name });
		if (!canManageEmoji() || next.id !== old.id || await digest(next) !== await digest(old)) throw invalidated();
		await misskeyApi('admin/emoji/delete', { id: old.id });
		await fetchCustomEmojis(true).catch(() => {});
		return { id: old.id, answer: views.answer };
	}, { confirm: true, danger: true });
};
