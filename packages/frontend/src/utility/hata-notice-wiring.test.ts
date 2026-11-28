/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

// ⚠️new URL(..., import.meta.url) は Vite が書き換えるので使わない（CLAUDE.md）。process.cwd() 基準
const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

// 旗鯖fork(2026-11-26): お知らせ2つのつなぎ目（画面に組み込まないと確かめられない所）
describe('お知らせのつなぎ目', () => {
	test('PWA のおすすめは、ログインしている人の起動のときだけ始める', () => {
		const boot = read('boot/main-boot.ts');
		const start = boot.indexOf('startHataPwaSuggest();');
		expect(start).toBeGreaterThan(0);
		// 「if ($i) {」の塊の中（寄付の窓・ソースコードの窓の後ろ）
		const block = boot.lastIndexOf('if ($i) {', start);
		expect(block).toBeGreaterThan(0);
		expect(boot.slice(block, start)).toContain('MkSourceCodeAvailablePopup');
	});

	test('書き出しのお知らせは、Hatask のホームが見えていてチュートリアルが無いときだけ。「書き出す」は設定の書き出しの欄', () => {
		const page = read('pages/hatask.vue');
		const line = page.split('\n').find(text => text.startsWith('const exportReminderReady = computed('));
		expect(line).toBeDefined();
		for (const condition of ['dataLoaded.value', 'activeTab.value === \'home\'', '(!props.embedded || props.paneActive)', '!showTutorial.value', '!showTutTheme.value', '!hataskGuideOpen.value']) {
			expect(line).toContain(condition);
		}
		expect(page).toContain("openExport: () => openHataskSettings(undefined, 'dataSafety')");
		expect(read('pages/HataskSettings.vue')).toContain('data-hatagoes-setting="dataSafety"');
	});
});
