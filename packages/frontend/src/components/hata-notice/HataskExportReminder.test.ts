/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { App } from 'vue';
import HataskExportReminder from '@/components/hata-notice/HataskExportReminder.vue';
import { HATA_NOTICE_MOTION } from '@/utility/hata-notice.js';
import { HATASK_EXPORT_ITEMS } from '@/utility/hatask-export-reminder.js';

vi.mock('@/os.js', () => ({ claimZIndex: () => 3000000 }));

const mounted: Array<{ app: App<Element>; container: HTMLDivElement }> = [];
afterEach(() => {
	for (const { app, container } of mounted.splice(0)) { app.unmount(); container.remove(); }
	vi.useRealTimers();
});

const NOW = new Date(2026, 10, 26, 12).getTime();

function mount(lastExportAt: string | null, layout: 'dialog' | 'sheet' = 'dialog') {
	const choose = vi.fn();
	const closed = vi.fn();
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(HataskExportReminder, { layout, theme: 'day', lastExportAt, now: NOW, items: HATASK_EXPORT_ITEMS, onChoose: choose, onClosed: closed }) });
	app.mount(container);
	mounted.push({ app, container });
	return { container, choose, closed };
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
	const found = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === text);
	if (!found) throw new Error(`Missing button: ${text}`);
	return found;
}

// 旗鯖fork(2026-11-26 キャンバス HataskExportReminderPC / Mobile・版 191)
describe('Hatask の書き出しのお知らせ', () => {
	test('最後の書き出しの日と日数、書き出す記録の種類', () => {
		const { container } = mount(new Date(2026, 9, 12, 9).toISOString());
		expect(container.querySelector('h2')?.textContent).toBe('データを書き出しておきませんか？');
		expect(container.textContent).toContain('最後に書き出してから 45日 たちました。');
		expect(container.querySelector('[data-export-last]')?.textContent).toBe('2026年10月12日（45日前）');
		expect(container.querySelector('[data-export-last]')?.hasAttribute('data-never')).toBe(false);
		expect([...container.querySelectorAll('dd span')].map(item => item.textContent)).toEqual([...HATASK_EXPORT_ITEMS]);
	});

	// 旗鯖fork(2026-11-26 利用者のキャンバスの手直し): PC は次のお知らせの一文を記録の一覧のすぐ下・ボタンの上に。スマホは出さない
	test('PC は「7日後・30日後」の一文をボタンの上に出し、スマホのシートでは出さない', () => {
		const { container } = mount(new Date(2026, 9, 12, 9).toISOString());
		const note = container.querySelector('[data-export-note]')!;
		expect(note.textContent).toBe('「あとで」は7日後に、書き出すと30日後にもう一度お知らせします');
		expect(note.previousElementSibling?.tagName).toBe('DL');
		expect(note.nextElementSibling?.contains(button(container, 'あとで'))).toBe(true);
		const { container: sheet } = mount(new Date(2026, 9, 12, 9).toISOString(), 'sheet');
		expect(sheet.querySelector('[data-export-note]')).toBeNull();
		expect(sheet.textContent).not.toContain('7日後に、書き出すと30日後');
	});

	test('まだ一度も書き出していない人', () => {
		const { container } = mount(null, 'sheet');
		expect(container.textContent).toContain('Hatask の記録をまだ一度も書き出していません。');
		expect(container.querySelector('[data-export-last]')?.textContent).toBe('まだ書き出していません');
		expect(container.querySelector('[data-export-last]')?.hasAttribute('data-never')).toBe(true);
		// スマホはシート（×は無く、つまみがある）
		expect(container.querySelector('button[aria-label="閉じる（あとで）"]')).toBeNull();
	});

	test('「書き出す」「あとで」「定期的なお知らせをやめる」を知らせてから閉じる', () => {
		vi.useFakeTimers();
		for (const [text, choice] of [['書き出す', 'export'], ['あとで', 'later'], ['定期的なお知らせをやめる', 'off']] as const) {
			const { container, choose, closed } = mount(null);
			button(container, text).click();
			expect(choose).toHaveBeenCalledWith(choice);
			vi.advanceTimersByTime(HATA_NOTICE_MOTION.leaveDialogMs);
			expect(closed).toHaveBeenCalledTimes(1);
		}
	});
});
