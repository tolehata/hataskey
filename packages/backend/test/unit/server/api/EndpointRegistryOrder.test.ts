/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';

// サーバーの起動と同じく endpoint-registry の側から読む。読み込みは一周していて、
// 途中で endpoints.ts が値を取り出すと、一覧が無いまま起動に失敗する
test('一覧の側から読み込んでも、endpoints の既定の値は同じ一覧になる', async () => {
	const { endpointRegistry } = await import('@/server/api/endpoint-registry.js');
	const { default: endpoints } = await import('@/server/api/endpoints.js');
	expect(endpoints).toBe(endpointRegistry);
	expect(endpoints.length).toBeGreaterThan(300);
	expect(endpoints.every(ep => typeof ep.handler === 'function')).toBe(true);
});
