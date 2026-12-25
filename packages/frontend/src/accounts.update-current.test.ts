/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import { updateCurrentAccount } from './accounts.js';

const { me, storeSet, setItem } = vi.hoisted(() => ({
	me: {} as Record<string, unknown>,
	storeSet: vi.fn(),
	setItem: vi.fn(),
}));
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/os.js', () => ({ popup: vi.fn(), waiting: vi.fn(), popupMenu: vi.fn(), success: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/show-suspended-dialog.js', () => ({ showSuspendedDialog: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { setItem } }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: vi.fn(), reloadChannel: { postMessage: vi.fn() } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { accounts: [] }, commit: vi.fn() } }));
vi.mock('@/store.js', () => ({ store: { s: { accountTokens: {}, accountInfos: {} }, set: storeSet } }));
vi.mock('@/i.js', () => ({ $i: me }));
vi.mock('@/signout.js', () => ({ signout: vi.fn() }));
vi.mock('@/utility/concrnt/runtime.js', () => ({ purgeConcrnt: vi.fn() }));

beforeEach(() => {
	vi.clearAllMocks();
	for (const key of Object.keys(me)) delete me[key];
	Object.assign(me, { id: 'me', token: 'TOKEN', hasUnreadNotification: true, unreadNotificationsCount: 3 });
});

test('値が同じなら、アカウントを保存し直さない', () => {
	updateCurrentAccount({ hasUnreadNotification: true, unreadNotificationsCount: 3 });
	expect(storeSet).not.toHaveBeenCalled();
	expect(setItem).not.toHaveBeenCalled();
});

test('1 つでも違えば、全部を書いて保存する', () => {
	updateCurrentAccount({ hasUnreadNotification: true, unreadNotificationsCount: 4 });
	expect(me).toMatchObject({ hasUnreadNotification: true, unreadNotificationsCount: 4 });
	expect(storeSet).toHaveBeenCalledOnce();
	expect(setItem).toHaveBeenCalledExactlyOnceWith('account', JSON.stringify(me));
});

test('まだ無い値は、undefined でも書く。配列や物は、同じ物のときだけ省く', () => {
	updateCurrentAccount({ description: undefined });
	expect(Object.hasOwn(me, 'description')).toBe(true);
	expect(setItem).toHaveBeenCalledTimes(1);
	const announcements: never[] = [];
	updateCurrentAccount({ unreadAnnouncements: announcements });
	updateCurrentAccount({ unreadAnnouncements: announcements });
	expect(setItem).toHaveBeenCalledTimes(2);
	updateCurrentAccount({ unreadAnnouncements: [] });
	expect(setItem).toHaveBeenCalledTimes(3);
});
