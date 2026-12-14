/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

// 旗鯖fork: 削除の確認（写しの有無・待ち）・削除のあとの対応の更新・写しだけの削除。
const mocks = vi.hoisted(() => ({
	api: vi.fn(), toast: vi.fn(), confirm: vi.fn(), popup: vi.fn(),
	cancel: vi.fn(), kick: vi.fn(), account: { id: 'me' },
	state: null as unknown as { status: string; connection: { ccid: string } | null; operations: unknown[] },
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (endpoint: string, data: unknown) => mocks.api(endpoint, data) }));
vi.mock('@/os.js', () => ({ toast: mocks.toast, confirm: mocks.confirm, popup: mocks.popup }));
vi.mock('./runtime.js', async () => {
	const { reactive } = await import('vue');
	mocks.state = reactive({ status: 'connected', connection: { ccid: 'con1a' }, operations: [] });
	return { concrntState: mocks.state };
});
vi.mock('@/i.js', () => ({ get $i() { return mocks.account; } }));
vi.mock('./crosspost-queue.js', () => ({ cancelConcrntCrosspost: mocks.cancel, kickConcrntQueue: mocks.kick }));
vi.mock('@/components/concrnt/ConcrntCopyDeleteDialog.vue', () => ({ default: { name: 'Dialog' } }));

const { askConcrntCopyDelete, afterNoteDeleted, deleteConcrntCopyOnly, findConcrntCopy, forgetConcrntCopy } = await import('./copy-delete.js');
const { i18n } = await import('@/i18n.js');
const copy = i18n.ts._hata._concrnt._copyDelete;

const sentCopy = (over: Record<string, unknown> = {}) => ({ id: 'c1', noteId: 'n1', ccid: 'con1a', domain: 'd', profile: 'main', messageUri: 'cckv://x', mediaUris: [], state: 'sent', noteDeleted: false, ...over });

/** ダイアログの選びを返すように popup を差し替える。 */
function answer(choice: 'both' | 'hataskey' | 'cancel') {
	mocks.popup.mockImplementation((_component: unknown, _props: unknown, events: { done: (c: string) => void; closed: () => void }) => {
		queueMicrotask(() => { events.done(choice); events.closed(); });
		return { dispose: vi.fn() };
	});
}

function setApi(show: unknown, over: Record<string, () => unknown> = {}) {
	mocks.api.mockImplementation((endpoint: string) => {
		if (endpoint === 'hata/concrnt/copies/show') return Promise.resolve(show);
		return over[endpoint]?.() ?? Promise.resolve(sentCopy());
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	forgetConcrntCopy();
	mocks.state.status = 'connected';
	mocks.state.connection = { ccid: 'con1a' };
	mocks.state.operations = [];
	mocks.cancel.mockResolvedValue(true);
	mocks.kick.mockResolvedValue(undefined);
	mocks.confirm.mockResolvedValue({ canceled: false });
});

describe('askConcrntCopyDelete', () => {
	test('no copy and no waiting post gives none and shows no dialog', async () => {
		setApi(null);
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('none');
		expect(mocks.popup).not.toHaveBeenCalled();
	});

	test('a failed lookup falls back to the plain confirmation', async () => {
		mocks.api.mockRejectedValue(new Error('network'));
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('none');
	});

	test('a copy opens the dialog, and the choice is returned', async () => {
		setApi(sentCopy());
		answer('hataskey');
		expect(await askConcrntCopyDelete('n1', 'deleteAndEdit')).toBe('hataskey');
		expect(mocks.popup.mock.calls[0][1]).toEqual({ kind: 'deleteAndEdit', connected: true, pending: false });
	});

	test('cancel is returned, and a dialog closed without a choice is a cancel', async () => {
		setApi(sentCopy());
		answer('cancel');
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('cancel');
		mocks.popup.mockImplementation((_c: unknown, _p: unknown, events: { closed: () => void }) => { queueMicrotask(() => events.closed()); return { dispose: vi.fn() }; });
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('cancel');
	});

	test('a waiting post on this device opens the dialog too', async () => {
		setApi(null);
		mocks.state.operations = [{ type: 'crosspost', status: 'waiting', crosspost: { noteId: 'n1' } }];
		answer('both');
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('both');
		expect(mocks.popup.mock.calls[0][1]).toMatchObject({ pending: true });
	});

	test('a sent, a cancelled or another note\'s operation is not a waiting post', async () => {
		setApi(null);
		mocks.state.operations = [
			{ type: 'crosspost', status: 'waiting', crosspost: { noteId: 'other' } },
			{ type: 'crosspost', status: 'cancelled', crosspost: { noteId: 'n1' } },
			{ type: 'crosspost', status: 'waiting', crosspost: { noteId: 'n1', messageUri: 'cckv://x' } },
		];
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('none');
	});

	test('a deletion that is already requested needs no question', async () => {
		setApi(sentCopy({ state: 'delete-requested' }));
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('none');
	});

	test('not connected (or connected as another account) tells the dialog so', async () => {
		setApi(sentCopy());
		answer('both');
		mocks.state.status = 'unlinked';
		mocks.state.connection = null;
		await askConcrntCopyDelete('n1', 'delete');
		expect(mocks.popup.mock.calls[0][1]).toMatchObject({ connected: false });
		forgetConcrntCopy();
		mocks.state.status = 'connected';
		mocks.state.connection = { ccid: 'con1other' };
		await askConcrntCopyDelete('n1', 'delete');
		expect(mocks.popup.mock.calls[1][1]).toMatchObject({ connected: false });
	});
});

describe('delete confirmation never trusts the cache', () => {
	test('waiting, then the copy is created, then delete: the copy dialog is shown', async () => {
		setApi(null);
		expect(await findConcrntCopy('n1')).toBeNull(); // メニューが「無い」を控える
		setApi(sentCopy()); // 待っていた同時投稿が送れて、写しができた
		answer('both');
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('both');
	});

	test('a failed lookup on delete falls back to none, and failures are not cached', async () => {
		mocks.api.mockRejectedValueOnce(new Error('network'));
		expect(await askConcrntCopyDelete('n1', 'delete')).toBe('none');
		setApi(sentCopy());
		expect(await findConcrntCopy('n1')).toMatchObject({ state: 'sent' });
	});

	test('the cache is kept per account', async () => {
		setApi(sentCopy());
		await findConcrntCopy('n1');
		mocks.account.id = 'other';
		await findConcrntCopy('n1');
		mocks.account.id = 'me';
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/copies/show')).toHaveLength(2);
	});
});

describe('findConcrntCopy cache', () => {
	test('asks the server once for a note within a short while, and forget clears it', async () => {
		setApi(sentCopy());
		await findConcrntCopy('n1');
		await findConcrntCopy('n1');
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/copies/show')).toHaveLength(1);
		forgetConcrntCopy('n1');
		await findConcrntCopy('n1');
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/copies/show')).toHaveLength(2);
	});
});

describe('afterNoteDeleted', () => {
	test('both cancels a waiting post, requests the copy deletion, and kicks the queue when connected', async () => {
		setApi(null);
		await afterNoteDeleted('n1', 'both');
		expect(mocks.cancel).toHaveBeenCalledWith('n1');
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/request-delete', { noteId: 'n1' });
		expect(mocks.kick).toHaveBeenCalledTimes(1);
	});

	test('both while not connected only records the request and says when it will be deleted', async () => {
		mocks.state.status = 'unlinked';
		mocks.state.connection = null;
		await afterNoteDeleted('n1', 'both');
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/request-delete', { noteId: 'n1' });
		expect(mocks.kick).not.toHaveBeenCalled();
		expect(mocks.toast).toHaveBeenCalledWith(copy.offline);
	});

	test('both with no copy (only a waiting post) ignores NO_SUCH_COPY and does not kick or complain', async () => {
		mocks.api.mockRejectedValue({ code: 'NO_SUCH_COPY' });
		await afterNoteDeleted('n1', 'both');
		expect(mocks.cancel).toHaveBeenCalled();
		expect(mocks.kick).not.toHaveBeenCalled();
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	test('both reports a failed request instead of throwing (the note is already deleted)', async () => {
		mocks.api.mockRejectedValue(new Error('boom'));
		await expect(afterNoteDeleted('n1', 'both')).resolves.toBeUndefined();
		expect(mocks.toast).toHaveBeenCalledWith(copy.requestFailed);
		expect(mocks.kick).not.toHaveBeenCalled();
	});

	test('hataskey only keeps the copy and never cancels, requests or kicks', async () => {
		setApi(null);
		await afterNoteDeleted('n1', 'hataskey');
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/keep', { noteId: 'n1' });
		expect(mocks.api).not.toHaveBeenCalledWith('hata/concrnt/copies/request-delete', expect.anything());
		expect(mocks.cancel).not.toHaveBeenCalled();
		expect(mocks.kick).not.toHaveBeenCalled();
	});
});

describe('deleteConcrntCopyOnly', () => {
	test('cancel in the confirmation does nothing', async () => {
		mocks.confirm.mockResolvedValue({ canceled: true });
		await deleteConcrntCopyOnly('n1');
		expect(mocks.api).not.toHaveBeenCalled();
	});

	test('confirms (it cannot be undone), requests the deletion, and kicks the queue', async () => {
		setApi(null);
		await deleteConcrntCopyOnly('n1');
		expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning', title: copy.menuTitle, text: copy.menuText }));
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/request-delete', { noteId: 'n1' });
		expect(mocks.kick).toHaveBeenCalledTimes(1);
	});

	test('while not connected it only records the request', async () => {
		mocks.state.status = 'unlinked';
		mocks.state.connection = null;
		await deleteConcrntCopyOnly('n1');
		expect(mocks.kick).not.toHaveBeenCalled();
		expect(mocks.toast).toHaveBeenCalledWith(copy.offline);
	});

	test('a failed request is reported', async () => {
		mocks.api.mockRejectedValue(new Error('boom'));
		await deleteConcrntCopyOnly('n1');
		expect(mocks.toast).toHaveBeenCalledWith(copy.requestFailed);
	});
});
