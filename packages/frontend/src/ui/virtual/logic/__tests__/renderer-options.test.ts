/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { rendererOptions, SCENE_SAMPLES } from '../renderer-options.js';

describe('描き手の作り方（canvas の MSAA。2026-12-10）', () => {
	test('WebGPU がない所（http の Safari など。WebGL2 になる）は、canvas を MSAA なしで作り、内側の描き先の MSAA は init のあとで 4 に戻す', () => {
		expect(rendererOptions(false)).toEqual({ antialias: false, samplesAfterInit: 4 });
		expect(SCENE_SAMPLES).toBe(4);
	});

	test('WebGPU がある所は今までどおり（antialias で作り、あとから変えない）', () => {
		expect(rendererOptions(true)).toEqual({ antialias: true, samplesAfterInit: null });
	});

	test.each([false, true])('スマホは WebGPU の有無にかかわらず MSAA の追加バッファーを作らない (%s)', hasGpu => {
		expect(rendererOptions(hasGpu, true)).toEqual({ antialias: false, samplesAfterInit: null });
	});

	test('端末と描画方式で初期値を選び、必要な場合だけ最初の描画前に renderer.samples を戻す', () => {
		const src = readFileSync(resolve(__dirname, '../../world.js'), 'utf8');
		expect(src).toContain('const rendererOpts = rendererOptions(!!navigator.gpu, mobile);');
		expect(src).toContain('new THREE.WebGPURenderer({ canvas, antialias: rendererOpts.antialias, forceWebGL: false })');
		const init = src.indexOf('await renderer.init();');
		const set = src.indexOf('if (rendererOpts.samplesAfterInit != null) renderer.samples = rendererOpts.samplesAfterInit;');
		const firstDraw = src.indexOf('bootGuard.run(');
		expect(init).toBeGreaterThan(-1);
		expect(set).toBeGreaterThan(init);
		// init と戻すあいだに描く所がない
		expect(src.slice(init, set)).not.toMatch(/\.render\(|renderAsync|\.run\(/);
		if (firstDraw > -1) expect(firstDraw).toBeGreaterThan(set);
	});
});
