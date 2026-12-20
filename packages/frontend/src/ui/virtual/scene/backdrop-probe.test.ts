/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { createBackdropProbe } from './backdrop-probe.js';

test.each([true, false])('起動中に閉じたら明るさの測定を破棄し、遅れた応答を使わない（コンパイル中 %s）', async compiling => {
	const built = Promise.withResolvers<void>();
	const pixels = Promise.withResolvers<Uint8Array>();
	const target = new THREE.RenderTarget(2, 2);
	let active = target;
	const compile = vi.fn((_quad: THREE.QuadMesh) => built.promise);
	const read = vi.fn(() => pixels.promise);
	const renderer = {
		compileAsync: compile,
		getRenderTarget: () => active,
		setRenderTarget(t: THREE.RenderTarget) { active = t; },
		render: vi.fn(),
		readRenderTargetPixelsAsync: read,
	};
	const probe = createBackdropProbe(renderer as unknown as THREE.WebGPURenderer, { measureNode: {} });
	const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
	try {
		probe.update(400, false);
		const release = vi.spyOn(compile.mock.calls[0][0].material, 'dispose');
		if (!compiling) {
			built.resolve();
			await built.promise;
			probe.update(400, false);
			expect(read).not.toHaveBeenCalled();
			probe.update(1);
			expect(active).toBe(target);
			expect(read).toHaveBeenCalledOnce();
		}
		probe.dispose();
		expect(release).toHaveBeenCalledOnce();
		if (compiling) built.reject(new Error('renderer closed'));
		else pixels.reject(new Error('renderer closed'));
		await Promise.resolve();
		probe.dispose();
		probe.update(400);
		expect(compile).toHaveBeenCalledOnce();
		expect(release).toHaveBeenCalledOnce();
		expect(warning).not.toHaveBeenCalled();
		expect(probe.map).toBeNull();
	} finally {
		probe.dispose();
		target.dispose();
		warning.mockRestore();
	}
});
