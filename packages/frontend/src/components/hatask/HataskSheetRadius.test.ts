/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// 2026-11-21 利用者の指摘: --case-radius はカプセル用で、新しいデザイン（look）では 999px。
// 背の高いシートにそのまま当てると楕円に崩れる（スマホの ToDo の「…」で開く「Todoを整理」）
describe('Hatask tall sheets do not use the capsule radius as-is', () => {
	test('the mobile ToDo organizer caps the case radius at 28px', () => {
		const planner = read('src/components/hatask/HataskTodoPlanner.vue');
		const rule = planner.slice(planner.indexOf(".mobileOrganizerOverlay[data-hatask-theme]:not([data-hatask-theme='akatsuki']) .mobileOrganizer {"));
		expect(rule.slice(0, rule.indexOf('}'))).toContain('border-radius: min(var(--case-radius), 28px);');
		expect(rule.slice(0, rule.indexOf('}'))).not.toContain('border-radius: var(--case-radius);');
	});

	test('the old layout caps the radius of its tall lists and sheets, and keeps the capsule bars round', () => {
		const themes = read('src/components/hatask/hatask-themes.scss');
		expect(themes).toContain(":is(.hak-focus-options, .hak-search-results, .hak-fab-sheet) { border-radius: min(var(--case-radius), 28px); }");
		expect(themes).toContain(':is(.hak-desktop-case, .hak-mobile-case, .hak-bottom-case, .hak-focus-options, .hak-search-results, .hak-fab-sheet) { border-radius: var(--case-radius);');
	});
});
