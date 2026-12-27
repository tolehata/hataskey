/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { useHataFeedIssue } from './use-hatafeed-issue.js';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), menu: vi.fn() }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: vi.fn() }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopupMenu: () => mocks.menu }));
vi.mock('@/utility/hatagoes-dialogs.js', () => ({ useHataGoesDialogs: () => ({}) }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({}) }));
vi.mock('@/utility/hatagoes-emoji-pickers.js', () => ({ useHataGoesEmojiPickers: () => ({}) }));

const copy = i18n.ts._hata._hatafeed._issue;
let scope: ReturnType<typeof effectScope> | undefined;
afterEach(() => { scope?.stop(); vi.clearAllMocks(); });

async function menu(canManage: boolean, comment: { user: { id: string }; mark: string | null }): Promise<string[]> {
	mocks.api.mockImplementation(async (endpoint: string) => endpoint === 'hata/feedback/issues/show' ? { issue: { id: 'i1' }, canManage } : []);
	scope = effectScope();
	const view = scope.run(() => useHataFeedIssue(ref('i1'), { onChanged: () => {}, onDeleted: () => {} }))!;
	await vi.waitFor(() => expect(view.loading.value).toBe(false));
	view.openCommentMenu({ id: 'c1', text: 'text', ...comment }, { currentTarget: null } as unknown as MouseEvent);
	return (mocks.menu.mock.calls.at(-1)![0] as { text?: string }[]).flatMap(item => item.text ?? []);
}

test('「質問」の印を付ける項目は、イシューを管理できる人にだけ出す', async () => {
	const own = { user: { id: 'me' }, mark: null };
	expect(await menu(true, own)).toContain(copy.markQuestion);
	const items = await menu(false, own);
	expect(items).not.toContain(copy.markQuestion);
	expect(items).toEqual(expect.arrayContaining([copy.markImportant, copy.delete]));
});

test('付いている「質問」の印は、コメントを書いた本人も外せる', async () => {
	expect(await menu(false, { user: { id: 'me' }, mark: 'question' })).toContain(copy.removeQuestionMark);
	expect(await menu(false, { user: { id: 'other' }, mark: 'question' })).not.toContain(copy.removeQuestionMark);
});
