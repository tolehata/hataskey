/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { effectScope, watchEffect } from 'vue';
import { renderMath } from './render-math.js';

describe('renderMath', () => {
	// temml は互換モードの文書では描かない。happy-dom は互換モードを名乗るので、実際の画面と同じ標準モードにする
	beforeAll(() => { Object.defineProperty(window.document, 'compatMode', { value: 'CSS1Compat', configurable: true }); });

	it('読み込むまでは null を返し、読み終わったら描き直しを起こして MathML を返す', async () => {
		const results: (string | null)[] = [];
		const scope = effectScope();
		scope.run(() => watchEffect(() => { results.push(renderMath('x^2', false)); }));
		expect(results).toEqual([null]);
		await vi.waitFor(() => expect(results.length).toBeGreaterThan(1), { timeout: 4000 });
		expect(results.at(-1)).toContain('<math');
		scope.stop();
	});

	it('式の中の HTML はそのまま出さない', async () => {
		await vi.waitFor(() => expect(renderMath('x', false)).not.toBeNull(), { timeout: 4000 });
		expect(renderMath('\\text{<img src=x onerror=alert(1)>}', false)).not.toContain('<img');
	});
});
