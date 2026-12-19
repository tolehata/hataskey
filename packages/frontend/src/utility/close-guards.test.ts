/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { createCloseGuards } from './close-guards.js';

describe('createCloseGuards', () => {
	test('聞く物が無ければ閉じてよい', async () => {
		expect(await createCloseGuards().beforeClose()).toBe(true);
	});

	test('どれかが断れば閉じず、その先には聞かない', async () => {
		const guards = createCloseGuards();
		const first = vi.fn(async () => false);
		const second = vi.fn(() => true);
		guards.add(first);
		guards.add(second);
		expect(await guards.beforeClose()).toBe(false);
		expect(first).toHaveBeenCalledOnce();
		expect(second).not.toHaveBeenCalled();
	});

	test('外した物には聞かない', async () => {
		const guards = createCloseGuards();
		const guard = vi.fn(() => false);
		const remove = guards.add(guard);
		remove();
		expect(await guards.beforeClose()).toBe(true);
		expect(guard).not.toHaveBeenCalled();
	});

	test('移すときは、中の画面に控えさせてから、聞かずに閉じる', async () => {
		const guards = createCloseGuards();
		const guard = vi.fn(() => false);
		const handOff = vi.fn();
		guards.add(guard, handOff);
		guards.handOff();
		expect(handOff).toHaveBeenCalledOnce();
		expect(await guards.beforeClose()).toBe(true);
		expect(guard).not.toHaveBeenCalled();
	});

	test('ページで表示・ポップアウト・新しいタブは、開く前に控えさせる', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/MkPageWindow.vue'), 'utf8');
		expect(source).toMatch(/closeGuards\.handOff\(\);\s*mainRouter\.pushByPath/);
		expect(source).toMatch(/closeGuards\.handOff\(\);\s*_popout\(/);
		expect(source).toMatch(/closeGuards\.handOff\(\);\s*window\.open\(/);
	});

	test('ページの窓は、閉じる前に中の画面へ聞く', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/MkPageWindow.vue'), 'utf8');
		expect(source).toContain(':beforeClose="closeGuards.beforeClose"');
		expect(source).toContain('provide(DI.pageWindowCloseGuard, closeGuards.add)');
	});
});
