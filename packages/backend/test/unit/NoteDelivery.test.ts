// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { NoteUpdateService } from '@/core/NoteUpdateService.js';
import { PollService } from '@/core/PollService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { deliverNoteActivity } from '@/core/activitypub/note-delivery.js';
import type { MiNote } from '@/models/Note.js';

const author = { id: 'author', host: null };
const recipient = { id: 'recipient', host: 'a.example', uri: 'https://a.example/r' };
const other = { id: 'other', host: 'b.example', uri: 'https://b.example/o' };
const local = { id: 'local', host: null };
const audience = { to: [recipient.uri], cc: [other.uri] };

async function exercise(path: string, props: Partial<MiNote>) {
	const note = {
		id: 'n', userId: author.id, userHost: null, localOnly: false, channelId: null, visibility: 'public',
		mentions: [recipient.id, local.id], visibleUserIds: [recipient.id], deliveryTargets: null,
		text: 'test', ...props,
	} as MiNote;
	const dm = {
		addDirectRecipe: vi.fn(), addFollowersRecipe: vi.fn(), addSelectiveFollowersRecipe: vi.fn(), execute: vi.fn(),
	};
	const manager = { createDeliverManager: vi.fn(() => dm) };
	const relay = { deliverToRelays: vi.fn() };
	const users = {
		findOneBy: async () => author,
		findBy: async ({ id }: { id: { value: string[] } }) => [recipient, other, local].filter(u => id.value.includes(u.id)),
	};
	const entities = { isLocalUser: () => true, isRemoteUser: (u: { host: string | null }) => u.host != null };
	const renderer = Object.setPrototypeOf({
		config: { url: 'https://local.example' }, userEntityService: { genLocalUserUri: () => 'https://local.example/author' },
		renderNote: vi.fn(async () => ({ type: 'Note', ...audience })), addContext: (x: unknown) => x,
	}, ApRendererService.prototype);
	const services = {
		activeUsersChart: { write: vi.fn() }, globalEventService: { publishNoteStream: vi.fn() },
		userEntityService: entities, notesRepository: { findOneBy: async () => note }, usersRepository: users,
		searchService: { indexNote: vi.fn(), unindexNote: vi.fn() },
		apRendererService: renderer, apDeliverManagerService: manager, relayService: relay,
		redisClient: { status: 'ready', set: async () => 'OK' },
	};
	const log = vi.spyOn(console, 'log');
	try {
		if (path === 'edit') await Object.setPrototypeOf(services, NoteUpdateService.prototype).postNoteUpdated(note, author, false);
		if (path === 'poll') await Object.setPrototypeOf(services, PollService.prototype).deliverQuestionUpdate(note);
		if (path === 'create') await deliverNoteActivity(note, author, { users, entities, manager, relay, renderer } as never, { type: 'Create', actor: 'https://local.example/author', object: 'https://local.example/n', ...audience });
		expect(log).not.toHaveBeenCalled();
	} finally { log.mockRestore(); }
	if (!note.localOnly && !note.channelId) {
		expect(manager.createDeliverManager).toHaveBeenCalledWith(author, expect.objectContaining({
			type: path === 'create' ? 'Create' : 'Update', ...audience,
		}));
		expect(dm.execute).toHaveBeenCalledOnce();
	}
	return { dm, relay, manager, renderer };
}

describe.each(['create', 'edit', 'poll'])('%s audience', path => {
	it.each(['public', 'home', 'followers', 'specified'] as const)('%s does not widen the audience', async visibility => {
		const { dm, relay } = await exercise(path, { visibility, renoteUserId: other.id });
		expect(dm.addFollowersRecipe).toHaveBeenCalledTimes(visibility === 'specified' ? 0 : 1);
		expect(relay.deliverToRelays).toHaveBeenCalledTimes(visibility === 'public' ? 1 : 0);
		expect(dm.addDirectRecipe.mock.calls.flat()).toEqual(['public', 'home'].includes(visibility) ? [recipient, other] : [recipient]);
	});

	it('does not add unlisted mentions or a reply target to a specified note', async () => {
		const { dm } = await exercise(path, { visibility: 'specified', mentions: [other.id], replyUserId: other.id });
		expect(dm.addDirectRecipe.mock.calls.flat()).toEqual([recipient]);
	});

	it.each(['include', 'exclude'] as const)('limits direct, relay and follower delivery for %s', async mode => {
		const deliveryTargets = { mode, hosts: [mode === 'include' ? recipient.host : other.host] };
		const { dm, relay } = await exercise(path, { deliveryTargets, mentions: [recipient.id, other.id] });
		expect(dm.addSelectiveFollowersRecipe).toHaveBeenCalledWith(deliveryTargets);
		expect(dm.addFollowersRecipe).not.toHaveBeenCalled();
		expect(dm.addDirectRecipe.mock.calls.flat()).toEqual([recipient]);
		expect(relay.deliverToRelays).not.toHaveBeenCalled();
	});

	it.each([{ localOnly: true }, { channelId: 'channel' }])('does not federate %j', async props => {
		const { manager, relay, renderer } = await exercise(path, props);
		expect(manager.createDeliverManager).not.toHaveBeenCalled();
		expect(relay.deliverToRelays).not.toHaveBeenCalled();
		expect(renderer.renderNote).not.toHaveBeenCalled();
	});
});
