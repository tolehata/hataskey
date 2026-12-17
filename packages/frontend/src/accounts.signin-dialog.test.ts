/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import { addSignedInAccount, getAccountWithSigninDialog, getAccountWithSignupDialog } from './accounts.js';

const { popup, storeSet, setItem, unisonReload } = vi.hoisted(() => ({
	popup: vi.fn((..._args: unknown[]) => ({ dispose: vi.fn() })),
	storeSet: vi.fn(),
	setItem: vi.fn(),
	unisonReload: vi.fn(),
}));
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/os.js', () => ({ popup, waiting: vi.fn(), popupMenu: vi.fn(), success: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/show-suspended-dialog.js', () => ({ showSuspendedDialog: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { setItem } }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload, reloadChannel: { postMessage: vi.fn() } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { accounts: [] }, commit: vi.fn() } }));
vi.mock('@/store.js', () => ({ store: { s: { accountTokens: {}, accountInfos: {} }, set: storeSet } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/signout.js', () => ({ signout: vi.fn() }));
vi.mock('@/utility/concrnt/runtime.js', () => ({ purgeConcrnt: vi.fn() }));

type Events = Record<string, (v?: unknown) => unknown>;
const proof = { proofToken: 'PROOF-SECRET', proofExpiresAt: 1_800_003_600, ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example', receivedAt: 1_800_000_000_000 };
const events = (n: number) => popup.mock.calls[n][2] as Events;

beforeEach(() => { vi.clearAllMocks(); });

// 旗鯖fork: コンカレントのアプリから別のタブに戻ったときも、「アカウントを追加」は切り替えずに加えるだけにする。
test('「アカウントを追加」のログインの窓は concrntMode: add で開く', () => {
	void getAccountWithSigninDialog();
	expect(popup).toHaveBeenCalledOnce();
	expect(popup.mock.calls[0][1]).toEqual({ concrntMode: 'add' });
});

test.each([['申請', proof, { concrnt: proof }], ['通常の登録', undefined, {}]])('未連携の画面から%sに進んでできたアカウントは、切り替えずに加え、呼び出し元へ返す', async (_, concrnt, expected) => {
	const result = getAccountWithSigninDialog();
	events(0).signupToAdd(concrnt);
	expect(popup).toHaveBeenCalledTimes(2);
	expect(popup.mock.calls[1][1]).toEqual(expected);
	await events(1).done({ id: 'new', username: 'fuyu', token: 'NEW-TOKEN' });
	await expect(result).resolves.toEqual({ id: 'new', token: 'NEW-TOKEN' });
	expect(storeSet.mock.calls.find(c => c[0] === 'accountTokens')?.[1]).toEqual(expect.objectContaining({ [`${window.location.host}/new`]: 'NEW-TOKEN' }));
	expect(setItem).not.toHaveBeenCalled();
	expect(unisonReload).not.toHaveBeenCalled();
});

test('「登録を申請する」が続けて 2 回届いても、登録の窓は 1 つだけ開く', () => {
	void getAccountWithSigninDialog();
	events(0).signupToAdd(proof);
	events(0).signupToAdd(proof);
	expect(popup).toHaveBeenCalledTimes(2);
});

// 着地のページは、切り替えずに加える登録の窓の終わりを知って、次に見せる画面を決める
test('登録の窓で申請を受け付けたこと・窓が閉じたことを、開いた側へ知らせる', async () => {
	const on = { applied: vi.fn(), closed: vi.fn() };
	const result = getAccountWithSignupDialog(proof, on);
	events(0).applied();
	expect([on.applied.mock.calls.length, on.closed.mock.calls.length]).toEqual([1, 0]);
	events(0).cancelled();
	events(0).closed();
	expect([on.applied.mock.calls.length, on.closed.mock.calls.length]).toEqual([1, 1]);
	await expect(result).resolves.toBeNull();
});

// 申請の完了の画面を閉じると cancelled、確認メールを待つときは closed だけが届く
test('申請で終わったとき・確認メールを待つときは、何も加えない', async () => {
	const applied = getAccountWithSigninDialog();
	events(0).signupToAdd(proof);
	events(1).cancelled();
	events(1).closed();
	await expect(applied).resolves.toBeNull();
	void getAccountWithSigninDialog();
	events(2).signupToAdd();
	events(3).closed();
	await Promise.resolve();
	expect(storeSet).not.toHaveBeenCalled();
});

// 着地のページ（/signin/concrnt）でも同じ処理を使う
test('addSignedInAccount は、加えるだけで今のアカウントを変えず、読み込み直さない', async () => {
	vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, json: async () => ({ id: 'user1', username: 'fuyu' }) })));
	await addSignedInAccount({ finished: true, id: 'user1', i: 'ADDED-TOKEN' });
	vi.unstubAllGlobals();
	expect(storeSet.mock.calls.find(c => c[0] === 'accountTokens')?.[1]).toEqual({ [`${window.location.host}/user1`]: 'ADDED-TOKEN' });
	expect(setItem).not.toHaveBeenCalled();
	expect(unisonReload).not.toHaveBeenCalled();
});
