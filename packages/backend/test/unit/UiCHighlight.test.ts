/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { publishedUiCHighlight, uiCHighlight, uiCHighlightTargets } from '@/core/ui-c-highlight.js';
import { meta as adminRead } from '@/server/api/endpoints/admin/meta.js';
import UpdateMeta, { meta as adminWrite } from '@/server/api/endpoints/admin/update-meta.js';
import { meta as read } from '@/server/api/endpoints/hata/ui-c/get.js';

const me = { id: 'admin' } as never;
const period = { startsAt: '2026-12-18T00:00:00.000Z', endsAt: '2026-12-22T00:00:00.000Z' };
describe('UI C の機能ハイライト', () => {
	test('管理者だけが設定し、UI C 利用者のレイアウト取得で設定を読む', () => {
		expect(adminRead).toMatchObject({ secure: true, requireCredential: true, requireAdmin: true });
		expect(adminWrite).toMatchObject({ secure: true, requireCredential: true, requireAdmin: true });
		expect(read).toMatchObject({ requireCredential: true, requiredRolePolicy: 'canUseUiC' });
		expect(uiCHighlight(null)).toEqual({ target: 'hatask.recap', text: '' });
		expect(new Set(uiCHighlightTargets).size).toBe(uiCHighlightTargets.length);
	});

	test('開始前は本文を配らず、開始時刻から終了時刻の直前までだけ表示する', () => {
		const config = uiCHighlight({ target: 'hatabo', text: '紹介', ...period });
		const start = Date.parse(period.startsAt);
		const end = Date.parse(period.endsAt);
		expect(publishedUiCHighlight(config, start - 1)).toEqual({ target: 'off', text: '', startsAt: period.startsAt });
		expect(publishedUiCHighlight(config, start)).toEqual(config);
		expect(publishedUiCHighlight(config, end - 1)).toEqual(config);
		expect(publishedUiCHighlight(config, end)).toEqual({ target: 'off', text: '' });
		expect(uiCHighlight(null, period)).toEqual({ ...period, target: 'hatask.recap', text: '' });
		const legacy = { target: 'drive', text: '以前の案内' } as const;
		expect(uiCHighlight(legacy, period)).toEqual(legacy);
		expect(publishedUiCHighlight(uiCHighlight(legacy), start).target).toBe('off');
	});

	test('管理設定の変更を記録し、ほかの項目に影響しない。任意の URL・長すぎる文は拒否する', async () => {
		const update = vi.fn();
		const log = vi.fn();
		const resolve = vi.fn();
		const endpoint = new UpdateMeta({ resolve } as never, { update, fetch: async () => ({}) } as never, { log } as never);
		await endpoint.exec({ uiCHighlight: { target: 'hatask.garden', text: ' 桜が咲きました。\n見てみよう！ ', ...period, startsAt: '2026-12-18T09:00:00+09:00' } }, me, null, null);
		expect(update).toHaveBeenLastCalledWith({ uiCHighlight: { target: 'hatask.garden', text: '桜が咲きました。\n見てみよう！', ...period } });
		expect(log).toHaveBeenCalledWith(me, 'updateServerSettings', expect.anything());
		await endpoint.exec({ pinnedUsers: [] }, me, null, null);
		expect(update.mock.calls.at(-1)?.[0]).not.toHaveProperty('uiCHighlight');
		await endpoint.exec({ uiCHighlight: { target: 'off', text: '' } }, me, null, null);
		expect(update).toHaveBeenLastCalledWith({ uiCHighlight: { target: 'off', text: '' } });
		for (const data of [{ target: 'https://example.test', text: '自由なリンク' }, { target: 'hatabo', text: 'あ'.repeat(181) }]) {
			await expect(endpoint.exec({ uiCHighlight: data }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		}
		for (const dates of [{}, { startsAt: period.startsAt }, { endsAt: period.endsAt }, { ...period, endsAt: period.startsAt },
			{ ...period, startsAt: '2026-02-29T00:00:00Z' }, { ...period, endsAt: '2026-12-01T00:00:00Z' }]) {
			await expect(endpoint.exec({ uiCHighlight: { target: 'drive', text: '', ...dates } }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_UI_C_HIGHLIGHT_PERIOD' });
		}
		expect(update).toHaveBeenCalledTimes(3);
		expect(resolve).not.toHaveBeenCalled();
	});
});
