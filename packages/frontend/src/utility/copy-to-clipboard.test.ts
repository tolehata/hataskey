/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from 'js-yaml';
import { beforeEach, expect, test, vi } from 'vitest';
import { copyToClipboard } from './copy-to-clipboard.js';

const { toast, write, locale } = vi.hoisted(() => ({ toast: vi.fn(), write: vi.fn(), locale: { ts: {} as object } }));
vi.mock('@/os.js', () => ({ toast }));
vi.mock('@/i18n.js', () => ({ i18n: locale }));
vi.mock('./write-clipboard-text.js', () => ({ writeClipboardText: write }));

beforeEach(() => { vi.clearAllMocks(); });

// 文言の鍵が無く、コピーに失敗しても何も書かれていないお知らせが出ていた。
test.each(['ja-JP', 'en-US', 'zh-CN', 'zh-TW'])('%s でコピーの失敗を文で知らせる', async lang => {
	locale.ts = load(readFileSync(resolve(process.cwd(), '../../locales/' + lang + '.yml'), 'utf8')) as object;
	write.mockRejectedValue(new Error('denied'));
	copyToClipboard('text');
	await vi.waitFor(() => expect(toast).toHaveBeenCalledOnce());
	expect(toast.mock.calls[0][0]).toEqual(expect.stringMatching(/\S/));
});
