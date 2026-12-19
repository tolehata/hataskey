/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { App } from 'vue';

// 書き出しと読み込みの処理は Hatask の設定と同じ関数で、ここでは代役にして、板が正しく呼ぶかを見る
const mocks = vi.hoisted(() => ({
	exportPlanner: vi.fn(),
	importPlanner: vi.fn(),
	exportRecords: vi.fn(),
	importRecords: vi.fn(),
	lastBackup: vi.fn(),
	confirm: vi.fn(),
}));
vi.mock('@/utility/hatask-data-transfer.js', () => ({
	exportHataskPlannerData: mocks.exportPlanner,
	importHataskPlannerData: mocks.importPlanner,
	exportHataskRecordData: mocks.exportRecords,
	importHataskRecordData: mocks.importRecords,
	readHataskPlannerLastBackup: mocks.lastBackup,
}));
vi.mock('@/os.js', () => ({ confirm: mocks.confirm }));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});

const { default: HataskDataPanel } = await import('./HataskDataPanel.vue');
const { i18n } = await import('@/i18n.js');

let app: App | undefined;
let root: HTMLElement;

async function flush(): Promise<void> {
	for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); }
}

const part = (name: 'planner' | 'records') => root.querySelector<HTMLElement>(`[data-hatask-data="${name}"]`)!;
const button = (name: 'planner' | 'records', text: string) => [...part(name).querySelectorAll('button')].find(b => b.textContent?.trim() === text)!;
const status = (name: 'planner' | 'records') => part(name).querySelector('[role="status"]')?.textContent?.trim() ?? '';

async function choose(name: 'planner' | 'records', file: File): Promise<void> {
	const input = part(name).querySelector<HTMLInputElement>('input[type="file"]')!;
	Object.defineProperty(input, 'files', { value: [file], configurable: true });
	input.dispatchEvent(new Event('change'));
	await flush();
}

beforeEach(async () => {
	for (const mock of Object.values(mocks)) mock.mockReset();
	mocks.lastBackup.mockResolvedValue('2026/12/03 9:00');
	root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp(HataskDataPanel);
	app.mount(root);
	await flush();
});
afterEach(() => {
	app?.unmount();
	root.remove();
});

describe('Hatask の書き出しと読み込みの板', () => {
	test('予定と ToDo・記録の 2 つの節に、書き出す・読み込むと最後の控え', () => {
		expect(part('planner').textContent).toContain(i18n.tsx._hata._hatask._planner.lastBackup({ date: '2026/12/03 9:00' }));
		expect(button('planner', i18n.ts._hata._hatask._planner.export)).toBeDefined();
		expect(button('planner', i18n.ts._hata._hatask._planner.import)).toBeDefined();
		expect(button('records', i18n.ts._hata._hatask._records.export)).toBeDefined();
		expect(button('records', i18n.ts._hata._hatask._records.import)).toBeDefined();
	});

	test('書き出すと、同じ関数を呼んで結果の一言を出す。終わるまで押せない', async () => {
		let done!: (text: string) => void;
		mocks.exportRecords.mockReturnValue(new Promise<string>(resolve => { done = resolve; }));
		const exportButton = button('records', i18n.ts._hata._hatask._records.export);
		exportButton.click();
		await flush();
		expect(mocks.exportRecords).toHaveBeenCalledTimes(1);
		expect(exportButton.disabled).toBe(true);
		done('exported');
		await flush();
		expect(status('records')).toBe('exported');
		expect(exportButton.disabled).toBe(false);
	});

	test('import asks before writing', async () => {
		mocks.importPlanner.mockImplementation(async (_file: File, confirm: (text: string) => Promise<boolean>) => await confirm('merge?') ? 'imported' : null);
		mocks.confirm.mockResolvedValueOnce({ canceled: true });
		const file = new File(['{}'], 'planner.json');
		await choose('planner', file);
		expect(mocks.importPlanner).toHaveBeenCalledWith(file, expect.any(Function));
		expect(mocks.confirm).toHaveBeenCalledWith({ type: 'warning', text: 'merge?' });
		expect(status('planner')).toBe('');
		mocks.confirm.mockResolvedValueOnce({ canceled: false });
		await choose('planner', file);
		expect(status('planner')).toBe('imported');
	});
});
