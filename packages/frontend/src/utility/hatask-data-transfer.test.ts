/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));

const transfer = await import('./hatask-data-transfer.js');

const file = (value: unknown) => new File([JSON.stringify(value)], 'hatask.json', { type: 'application/json' });
const calls = () => api.mock.calls.map(([endpoint]) => endpoint as string);

beforeEach(() => {
	api.mockReset();
});

describe('Hatask の書き出しと読み込み', () => {
	test('export and import go through the same functions as the Hatask screen', () => {
		const source = (path: string) => readFileSync(resolve(import.meta.dirname, path), 'utf8');
		const names = ['exportHataskPlannerData', 'importHataskPlannerData', 'exportHataskRecordData', 'importHataskRecordData', 'readHataskPlannerLastBackup'];
		for (const path of ['../pages/HataskSettings.vue', '../pages/settings-hub/panels/HataskDataPanel.vue']) {
			const text = source(path);
			expect(text, path).toContain('@/utility/hatask-data-transfer.js');
			for (const name of names) expect(text, `${path} ${name}`).toContain(name);
		}
		// 画面の中に、写しの処理を残していない
		const settings = source('../pages/HataskSettings.vue');
		for (const local of ['function mergePlannerCollection', 'function downloadJson', 'hatask/planner/commit-batch', 'hatask/planner/get', 'importHataskRecords(', 'exportHataskRecords(']) {
			expect(settings, local).not.toContain(local);
		}
	});

	test('import asks before writing', async () => {
		const records = { format: 'hatask-records-export', version: 1, exportedAt: '2026-11-26T03:00:00.000Z', data: { moods: [], meals: [], flowers: [] } };
		const confirm = vi.fn(async () => false);
		expect(await transfer.importHataskRecordData(file(records), confirm)).toBeNull();
		expect(confirm).toHaveBeenCalledTimes(1);
		expect(calls()).not.toContain('hatask/records/import');

		const planner = { data: { todos: [], folders: [], events: [], templates: [] } };
		expect(await transfer.importHataskPlannerData(file(planner), confirm)).toBeNull();
		expect(confirm).toHaveBeenCalledTimes(2);
		expect(calls()).toEqual([]);
	});

	test('壊れたファイルは、確かめる前に失敗を返す', async () => {
		const confirm = vi.fn(async () => true);
		expect(await transfer.importHataskRecordData(new File(['{'], 'x.json'), confirm)).toEqual(expect.any(String));
		expect(await transfer.importHataskPlannerData(new File(['{'], 'x.json'), confirm)).toEqual(expect.any(String));
		expect(confirm).not.toHaveBeenCalled();
		expect(calls()).toEqual([]);
	});

	test('最後の書き出しは、いちばん新しい控えの日時。無ければ空', async () => {
		api.mockResolvedValueOnce({ version: 1, collections: {
			todos: { latestBackupAt: '2026-12-01T00:00:00.000Z' },
			folders: { latestBackupAt: '2026-12-03T00:00:00.000Z' },
			events: { latestBackupAt: null },
		} });
		const expected = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-12-03T00:00:00.000Z'));
		expect(await transfer.readHataskPlannerLastBackup()).toBe(expected);
		api.mockRejectedValueOnce(new Error('offline'));
		expect(await transfer.readHataskPlannerLastBackup()).toBe('');
	});
});
