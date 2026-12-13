/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import { getNoteMenu } from './get-note-menu.js';
import { registerNoteActionConfirmation } from './note-action-confirmation.js';
import type { NoteActionConfirmation } from './note-action-confirmation.js';
import type { MenuItem } from '@/types/menu.js';

// 旗鯖fork: ノートを削除するとき、コンカレントの写しも削除するかを選べる。写しだけを削除する項目。
const mocks = vi.hoisted(() => ({
	account: { id: 'me', policies: { canEditNote: false }, isAdmin: false, isModerator: false },
	api: vi.fn(), confirm: vi.fn(), alert: vi.fn(), post: vi.fn(), toast: vi.fn(),
	emit: vi.fn(), achievement: vi.fn(),
	ask: vi.fn(), after: vi.fn(), only: vi.fn(), find: vi.fn(),
}));

vi.mock('@/i.js', () => ({ $i: mocks.account }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _autoRenote: { set: 'Automatic renotes', manage: 'Manage automatic renotes' },
	delete: 'Delete', deleteAndEdit: 'Delete and edit', noteDeleteConfirm: 'Delete?',
	deleteAndEditConfirm: 'Delete and edit?', error: 'Error',
	_hata: { _navbarNotice: { noteDeleted: 'Deleted' }, _favoriteFolders: {}, _copyVisibility: { title: '公開範囲のコピー' }, _concrnt: { _copyDelete: { menu: 'Delete Concrnt post only' } } },
} } }));
vi.mock('@/os.js', () => ({ confirm: mocks.confirm, alert: mocks.alert, post: mocks.post, toast: mocks.toast }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: mocks.emit } }));
vi.mock('./achievements.js', () => ({ claimAchievement: mocks.achievement }));
vi.mock('@/utility/navigator.js', () => ({ isSupportShare: () => false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { devMode: false } } }));
vi.mock('@/plugin.js', () => ({ getPluginHandlers: () => [] }));
vi.mock('@/components/MkRippleEffect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/utility/get-user-menu.js', () => ({ getUserMenu: () => [] }));
vi.mock('@/utility/favorite-folders.js', () => ({ openFavoriteFolderPicker: vi.fn(), removeFavoriteNote: vi.fn() }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/cache.js', () => ({ clipsCache: { fetch: vi.fn() }, favoritedChannelsCache: { fetch: vi.fn(async () => []) } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/utility/concrnt/copy-delete.js', () => ({
	askConcrntCopyDelete: mocks.ask, afterNoteDeleted: mocks.after, deleteConcrntCopyOnly: mocks.only, findConcrntCopy: mocks.find,
}));

const releases: (() => void)[] = [];

function fixture(id: string, over: Record<string, unknown> = {}) {
	return {
		id, userId: 'me', user: { id: 'me', username: 'me', host: null },
		createdAt: new Date().toISOString(), visibility: 'public', text: 'text', localOnly: false,
		renote: null, reply: null, channel: null, renoteId: null, replyId: null, files: [], fileIds: [], poll: null, cw: null,
		...over,
	} as unknown as Misskey.entities.Note;
}

function build(note: Misskey.entities.Note) {
	return getNoteMenu({ note, viewTextSource: ref(false), noNyaize: ref(false) }).menu;
}

function findAction(menu: MenuItem[], label: string) {
	const item = menu.find(item => !(item instanceof Promise) && 'text' in item && item.text === label);
	if (!item || item instanceof Promise || !('action' in item)) throw new Error(`Menu action not found: ${label}`);
	return () => item.action(new MouseEvent('click'));
}

function actions(note: Misskey.entities.Note) {
	const menu = build(note);
	return { del: findAction(menu, 'Delete'), delEdit: findAction(menu, 'Delete and edit') };
}

async function resolved(menu: MenuItem[]) {
	return (await Promise.all(menu.map(item => item instanceof Promise ? item : Promise.resolve(item)))).filter(item => item != null);
}

async function copyOnlyItem(note: Misskey.entities.Note) {
	const items = await resolved(build(note));
	return items.find(item => 'text' in item && item.text === 'Delete Concrnt post only');
}

const deleteCalls = () => mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'notes/delete');

beforeEach(() => {
	vi.clearAllMocks();
	mocks.account.id = 'me';
	mocks.api.mockImplementation((endpoint: string) => Promise.resolve(endpoint === 'notes/state' ? { isFavorited: false, isMutedThread: false } : undefined));
	mocks.confirm.mockResolvedValue({ canceled: false });
	mocks.alert.mockResolvedValue(undefined);
	mocks.ask.mockResolvedValue('none');
	mocks.after.mockResolvedValue(undefined);
	mocks.only.mockResolvedValue(undefined);
	mocks.find.mockResolvedValue(null);
});

afterEach(() => { releases.splice(0).forEach(release => release()); });

describe('deleting a note that has a Concrnt copy', () => {
	it('without a copy or a waiting post the existing confirmation is unchanged', async () => {
		await actions(fixture('n1')).del();
		expect(mocks.ask).toHaveBeenCalledWith('n1', 'delete');
		expect(mocks.confirm).toHaveBeenCalledWith({ type: 'warning', text: 'Delete?' });
		expect(deleteCalls()).toHaveLength(1);
		expect(mocks.after).not.toHaveBeenCalled();
	});

	it.each([
		['a CW note', { cw: 'cw' }], ['a followers-only note', { visibility: 'followers' }], ['a reply', { replyId: 'r' }],
	])('does not ask (no API call) for %s, which can never have a copy', async (_label, over) => {
		await actions(fixture('n1', over)).del();
		expect(mocks.ask).not.toHaveBeenCalled();
		expect(mocks.confirm).toHaveBeenCalledTimes(1);
	});

	it('cancel in the copy question neither confirms again nor deletes', async () => {
		mocks.ask.mockResolvedValue('cancel');
		await actions(fixture('n1')).del();
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(deleteCalls()).toHaveLength(0);
		expect(mocks.after).not.toHaveBeenCalled();
	});

	it.each(['both', 'hataskey'] as const)('%s deletes the note first, and only afterwards updates the copy', async choice => {
		mocks.ask.mockResolvedValue(choice);
		const order: string[] = [];
		mocks.api.mockImplementation((endpoint: string) => { order.push(endpoint); return Promise.resolve(endpoint === 'notes/state' ? {} : undefined); });
		mocks.after.mockImplementation(async () => { order.push('after'); });
		await actions(fixture('n1')).del();
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(order.indexOf('notes/delete')).toBeGreaterThanOrEqual(0);
		expect(order.indexOf('after')).toBeGreaterThan(order.indexOf('notes/delete'));
		expect(mocks.after).toHaveBeenCalledExactlyOnceWith('n1', choice);
	});

	it('a failed notes/delete leaves the copy alone and tells the user', async () => {
		mocks.ask.mockResolvedValue('both');
		mocks.api.mockImplementation((endpoint: string) => endpoint === 'notes/delete' ? Promise.reject(new Error('delete failed')) : Promise.resolve({}));
		await actions(fixture('n1')).del();
		expect(mocks.after).not.toHaveBeenCalled();
		expect(mocks.alert).toHaveBeenCalledWith({ type: 'error', text: 'delete failed' });
	});

	it('delete and edit asks the same question with its own kind', async () => {
		mocks.ask.mockResolvedValue('both');
		await actions(fixture('n1')).delEdit();
		expect(mocks.ask).toHaveBeenCalledWith('n1', 'deleteAndEdit');
		expect(mocks.after).toHaveBeenCalledExactlyOnceWith('n1', 'both');
		expect(mocks.post).toHaveBeenCalledTimes(1);
	});

	it('does not ask about the copy of a note that is not mine (moderator deleting)', async () => {
		mocks.account.isModerator = true;
		try {
			const note = fixture('n1', { userId: 'someone', user: { id: 'someone', username: 's', host: null } });
			await findAction(build(note), 'Delete')();
			expect(mocks.ask).not.toHaveBeenCalled();
		} finally { mocks.account.isModerator = false; }
	});

	it('keeps the other UI\'s confirmation hook: the copy question comes first, then the hook runs the delete with the choice', async () => {
		mocks.ask.mockResolvedValue('both');
		let request: NoteActionConfirmation | undefined;
		releases.push(registerNoteActionConfirmation(next => { request = next; return true; }));
		await actions(fixture('n1')).del();
		expect(request).toMatchObject({ kind: 'delete' });
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(deleteCalls()).toHaveLength(0);
		expect(mocks.after).not.toHaveBeenCalled();
		await request!.run();
		await request!.run();
		expect(deleteCalls()).toHaveLength(1);
		expect(mocks.after).toHaveBeenCalledExactlyOnceWith('n1', 'both');
	});

	it('cancelling the copy question never reaches the hook', async () => {
		mocks.ask.mockResolvedValue('cancel');
		const hook = vi.fn(() => true);
		releases.push(registerNoteActionConfirmation(hook));
		await actions(fixture('n1')).del();
		expect(hook).not.toHaveBeenCalled();
	});
});

describe('the "delete only the Concrnt post" item', () => {
	it('appears for my own note that has a copy, and runs the copy-only deletion', async () => {
		mocks.find.mockResolvedValue({ state: 'sent' });
		const item = await copyOnlyItem(fixture('n1'));
		expect(item).toMatchObject({ icon: 'ti ti-trash-x', danger: true });
		(item as { action: (ev: MouseEvent) => void }).action(new MouseEvent('click'));
		expect(mocks.only).toHaveBeenCalledWith('n1');
	});

	it('is absent without a copy, and also when the copy is already being deleted', async () => {
		expect(await copyOnlyItem(fixture('n1'))).toBeUndefined();
		mocks.find.mockResolvedValue({ state: 'delete-requested' });
		expect(await copyOnlyItem(fixture('n1'))).toBeUndefined();
	});

	it('is absent for someone else\'s note and asks no one', async () => {
		mocks.find.mockResolvedValue({ state: 'sent' });
		const note = fixture('n1', { userId: 'someone', user: { id: 'someone', username: 's', host: null } });
		expect(await copyOnlyItem(note)).toBeUndefined();
		expect(mocks.find).not.toHaveBeenCalled();
	});

	it.each([
		['a CW note', { cw: 'cw' }], ['a followers-only note', { visibility: 'followers' }], ['a local-only note', { localOnly: true }],
		['a reply', { replyId: 'r' }], ['a renote', { renoteId: 'r' }], ['a channel note', { channel: { id: 'c' } }],
	])('is absent without an API call for %s, which can never have been crossposted', async (_label, over) => {
		mocks.find.mockResolvedValue({ state: 'sent' });
		expect(await copyOnlyItem(fixture('n1', over))).toBeUndefined();
		expect(mocks.find).not.toHaveBeenCalled();
	});
});
