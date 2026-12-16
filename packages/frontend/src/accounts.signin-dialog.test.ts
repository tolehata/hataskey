/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { getAccountWithSigninDialog } from './accounts.js';

const popup = vi.hoisted(() => vi.fn((..._args: unknown[]) => ({ dispose: vi.fn() })));
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/os.js', () => ({ popup, waiting: vi.fn(), popupMenu: vi.fn(), success: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/show-suspended-dialog.js', () => ({ showSuspendedDialog: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { setItem: vi.fn() } }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: vi.fn(), reloadChannel: { postMessage: vi.fn() } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { accounts: [] }, commit: vi.fn() } }));
vi.mock('@/store.js', () => ({ store: { s: { accountTokens: {}, accountInfos: {} }, set: vi.fn() } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/signout.js', () => ({ signout: vi.fn() }));
vi.mock('@/utility/concrnt/runtime.js', () => ({ purgeConcrnt: vi.fn() }));

// 旗鯖fork: コンカレントのアプリから別のタブに戻ったときも、「アカウントを追加」は切り替えずに加えるだけにする。
test('「アカウントを追加」のログインの窓は concrntMode: add で開く', () => {
	void getAccountWithSigninDialog();
	expect(popup).toHaveBeenCalledOnce();
	expect(popup.mock.calls[0][1]).toEqual({ concrntMode: 'add' });
});
