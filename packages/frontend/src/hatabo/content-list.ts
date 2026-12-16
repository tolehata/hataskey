/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'cherrypick-js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { browse, collectRows } from './browse.js';
import type { BrowseItem, BrowseRows } from './browse.js';
import { contains, copy, result } from './core.js';
import type { Resolver } from './types.js';

const names = i18n.ts;
const sections = {
	channel: [names.channel, '/channels', '/channels/new'],
	list: [names.lists, '/my/lists', ''],
	antenna: [names.antennas, '/my/antennas', '/my/antennas/create'],
	clip: [names.clips, '/my/clips', ''],
	gallery: [names.gallery, '/gallery', '/gallery/new'],
	page: [names.pages, '/pages', '/pages/new'],
	play: ['Play', '/play', '/play/new'],
};

export const contentList: Resolver = async (d, ctx) => {
	if (!$i || !d.app || !Object.hasOwn(sections, d.app)) return result(copy.unsupported);
	const app = d.app as keyof typeof sections;
	const [label, path, create] = sections[app];
	const directory = { label, path };
	if (d.action === 'new') {
		if (!create) return result(copy.openInApp, { links: [directory] });
		return result(copy.finishInForm, { links: [{ label: label + ' · ' + names.createNew, path: create }], autoOpen: d.on });
	}
	const edit = d.action === 'edit';
	if (edit && d.field !== 'mine') return result(copy.notAllowed);
	if (d.page != null && (!Number.isInteger(d.page) || d.page < 1 || d.page > 1000)) return result(copy.invalidValue);
	const { signal } = ctx;
	const liked = d.field === 'likes';
	const scope = liked ? app === 'channel' || app === 'clip' ? names.favorites : names.like :
		d.field === 'followed' ? names.following : d.field === 'search' ? names.search : copy.mine;
	const title = [label, scope, edit ? names.edit : null].filter(Boolean).join(' · ');
	const item = (id: string, name: string, url: string, detail: string) => {
		if (!name || !contains(name, d.query) || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
		return { id, title: name, path: url, detail };
	};
	const onlyMatches = (rows: (BrowseItem | undefined)[]) => ({ items: rows.filter((r): r is BrowseItem => !!r) });
	const stamp = (row: { updatedAt?: string | null; createdAt: string }) => (row.updatedAt ?? row.createdAt).slice(0, 10);
	ctx.phase(copy.searching, true);
	let data: BrowseRows;
	switch (app) {
		case 'channel': {
			const channel = (r: entities.Channel) => item(r.id, r.name, '/channels/' + r.id + (edit ? '/edit' : ''),
				[r.isPrivate ? names.private : names.public, names.notesCount + ' ' + r.notesCount, r.lastNotedAt?.slice(0, 10)].filter(Boolean).join(' · '));
			if (liked) data = onlyMatches((await misskeyApi('channels/my-favorites', {}, undefined, signal)).map(channel));
			else if (d.field === 'followed') data = await collectRows(d, (limit, untilId) => misskeyApi('channels/followed', { limit, untilId }, undefined, signal), channel);
			else if (d.field === 'search' && d.query) data = await collectRows(d, (limit, untilId) => misskeyApi('channels/search', { limit, untilId, query: d.query!, type: 'nameOnly' }, undefined, signal), channel);
			else data = await collectRows(d, (limit, untilId) => misskeyApi('channels/owned', { limit, untilId }, undefined, signal), channel);
			break;
		}
		case 'list':
			data = onlyMatches((await misskeyApi('users/lists/list', {}, undefined, signal)).map(r => item(r.id, r.name, path + '/' + r.id,
				[r.isPublic ? names.public : names.private, r.userIds ? names.members + ' ' + r.userIds.length : stamp(r)].join(' · '))));
			break;
		case 'antenna':
			data = onlyMatches((await misskeyApi('antennas/list', {}, undefined, signal)).map(r => item(r.id, r.name, path + '/' + r.id,
				[stamp(r), r.hasUnreadNote && names.unread].filter(Boolean).join(' · '))));
			break;
		case 'clip': {
			const clip = (r: entities.Clip) => item(r.id, r.name, '/clips/' + r.id,
				[r.isPublic ? names.public : names.private, r.notesCount == null ? stamp(r) : names.notesCount + ' ' + r.notesCount].join(' · '));
			data = liked ? onlyMatches((await misskeyApi('clips/my-favorites', {}, undefined, signal)).map(clip))
				: await collectRows(d, (limit, untilId) => misskeyApi('clips/list', { limit, untilId }, undefined, signal), clip);
			break;
		}
		case 'page': {
			const page = (r: entities.Page) => item(r.id, r.title, edit ? '/pages/edit/' + r.id :
				'/@' + encodeURIComponent(r.user.username) + '/pages/' + encodeURIComponent(r.name), names.updatedAt + ' ' + stamp(r));
			data = liked
				? await collectRows(d, (limit, untilId) => misskeyApi('i/page-likes', { limit, untilId }, undefined, signal), r => page(r.page))
				: await collectRows(d, (limit, untilId) => misskeyApi('i/pages', { limit, untilId }, undefined, signal), page);
			break;
		}
		case 'play': {
			const play = (r: entities.Flash) => item(r.id, r.title, path + '/' + r.id + (edit ? '/edit' : ''), names.updatedAt + ' ' + stamp(r));
			data = liked
				? await collectRows(d, (limit, untilId) => misskeyApi('flash/my-likes', { limit, untilId }, undefined, signal), r => play(r.flash))
				: await collectRows(d, (limit, untilId) => misskeyApi('flash/my', { limit, untilId }, undefined, signal), play);
			break;
		}
		case 'gallery': {
			const post = (r: entities.GalleryPost) => item(r.id, r.title, path + '/' + r.id + (edit ? '/edit' : ''), names.updatedAt + ' ' + stamp(r));
			data = liked
				? await collectRows(d, (limit, untilId) => misskeyApi('i/gallery/likes', { limit, untilId }, undefined, signal), r => post(r.post))
				: await collectRows(d, (limit, untilId) => misskeyApi('i/gallery/posts', { limit, untilId }, undefined, signal), post);
			break;
		}
	}
	return browse(d, title, data, directory);
};
