/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

	it('余白と罫線の大きさを上限で抑え、ふつうの大きさはそのまま出す', async () => {
		await vi.waitFor(() => expect(renderMath('x', false)).not.toBeNull(), { timeout: 4000 });
		const huge = renderMath('\\rule{99999em}{99999em}', false);
		expect(huge).not.toContain('99999');
		expect(huge).toContain('height="25em"');
		expect(renderMath('\\rule{3em}{2em}', false)).toContain('height="2em"');
	});

	it('独立した行の数式にも同じ上限を渡す', async () => {
		await vi.waitFor(() => expect(renderMath('x', false)).not.toBeNull(), { timeout: 4000 });
		// happy-dom の MathML の要素は style を持たず、独立した行の数式は描けないので、temml に渡す設定で確かめる
		const temml = (await import('temml/dist/temml.mjs')).default;
		const render = vi.spyOn(temml, 'render').mockImplementation(() => {});
		renderMath('x', true);
		expect(render.mock.calls[0][2]).toEqual({ displayMode: true, maxSize: [25, 25] });
		render.mockRestore();
	});

	it('埋め込みの数式にも同じ上限を渡す', () => {
		const source = readFileSync(resolve(process.cwd(), '../frontend-embed/src/components/EmMfm.ts'), 'utf8');
		const renders = [...source.matchAll(/temml\.render\(.*\);/g)].map(([call]) => call);
		expect(renders).toHaveLength(2);
		for (const call of renders) expect(call).toContain('maxSize: MATH_MAX_SIZE');
		expect(source).toContain('style: MATH_INLINE_STYLE, innerHTML');
		expect(source).toContain('style: MATH_BLOCK_STYLE, innerHTML');
	});
});
