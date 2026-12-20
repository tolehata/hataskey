/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { MobileBloom } from './mobile-bloom.js';

test('にじみは HDR の小さい描画先だけを使い、回転と終了時に使い回し・解放する', () => {
	const glow = new MobileBloom(null, true);
	glow.setSize(1600, 3200);
	const targets: THREE.RenderTarget[] = glow._targets;
	expect(targets.map(t => [t.width, t.height])).toEqual([[235, 470], [59, 118], [235, 470]]);
	const dispose = vi.fn();
	for (const t of targets) {
		expect(t.depthBuffer).toBe(false);
		expect(t.texture.type).toBe(THREE.HalfFloatType);
		t.addEventListener('dispose', dispose);
	}
	glow.setSize(1600, 3200);
	expect(dispose).not.toHaveBeenCalled();
	glow.setSize(3200, 1600);
	expect(targets[0].width).toBe(470);
	expect(dispose).toHaveBeenCalledTimes(3);
	glow.dispose();
	expect(dispose).toHaveBeenCalledTimes(6);
});

test('にじみを作る途中で失敗しても、描画先とクリアの設定を元に戻す', () => {
	const glow = new MobileBloom(null, false);
	const initial = new THREE.RenderTarget(4, 4);
	let target = initial;
	const renderer = {
		autoClear: false,
		getDrawingBufferSize: (v: THREE.Vector2) => v.set(400, 800),
		getClearColor: (c: THREE.Color) => c,
		getClearAlpha: () => 1,
		getActiveCubeFace: () => 0,
		getActiveMipmapLevel: () => 0,
		getPixelRatio: () => 1,
		getMRT: () => null,
		getScissorTest: () => false,
		getRenderObjectFunction: () => null,
		getRenderTarget: () => target,
		setRenderTarget: (t: THREE.RenderTarget) => { target = t; },
		setClearColor: vi.fn(),
		setClearAlpha: vi.fn(),
		setPixelRatio: vi.fn(),
		setMRT: vi.fn(),
		setScissorTest: vi.fn(),
		setRenderObjectFunction: vi.fn(),
		render: vi.fn((): void => { throw new Error('interrupted'); }),
	};
	expect(() => glow.updateBefore({ renderer })).toThrow('interrupted');
	expect(target).toBe(initial);
	expect(renderer.autoClear).toBe(false);
	renderer.render.mockImplementation(() => {});
	glow.updateBefore({ renderer });
	expect(renderer.render).toHaveBeenCalledTimes(4);
	expect(target).toBe(initial);
	glow.dispose();
	initial.dispose();
});
