/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { createElevatorDoors, NEEDLE_DEG } from './elevator-doors.js';

test('閉じた扉の奥の層は描かず、開き始めから表示し、動作中は層数を変えない', () => {
	const gradient = () => ({ addColorStop() {} });
	const context = new Proxy({}, {
		get: (_, key) => key === 'createLinearGradient' || key === 'createRadialGradient' ? gradient : () => {},
	}) as CanvasRenderingContext2D;
	const drawing = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(62, 393 / 852, 0.05, 8000);
	try {
		const doors = createElevatorDoors(scene, camera, { glassBlur: true });
		const closed = { layers: [1, 1, 1, 1], lintel: 1, needle: 3, lamp: 3 };
		const front = doors.debug.built;
		const gates = () => {
			let count = 0;
			camera.traverseVisible(obj => { if (obj instanceof THREE.InstancedMesh) count++; });
			return count;
		};
		doors.apply(closed, 100);
		expect(doors.layers).toBe(4);
		expect(gates()).toBe(0);
		expect(front.needle.rotation.z).toBeCloseTo(-NEEDLE_DEG * Math.PI / 180);
		expect(doors.debug.uniforms.uLit[2].value).toBeGreaterThan(0);
		doors.prewarm(() => {
			expect(gates()).toBe(4);
			camera.traverseVisible(obj => {
				if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshPhysicalNodeMaterial) {
					expect(obj.material.transmission).toBe(0);
				}
			});
		});
		expect(gates()).toBe(0);
		const closedMeshes = new Set<THREE.Mesh>();
		camera.traverseVisible(obj => { if (obj instanceof THREE.Mesh) closedMeshes.add(obj); });
		expect(closedMeshes.size).toBeGreaterThan(0);
		expect(() => doors.prewarm(() => {
			expect(gates()).toBe(4);
			camera.traverseVisible(obj => {
				if (obj instanceof THREE.Mesh) expect(closedMeshes.has(obj)).toBe(false);
			});
			throw new Error('cancelled');
		}, true)).toThrow('cancelled');
		camera.traverseVisible(obj => { if (obj instanceof THREE.Mesh) closedMeshes.delete(obj); });
		expect(closedMeshes.size).toBe(0);
		expect(gates()).toBe(0);
		// 負荷が高く、停止のコマを飛ばして開き始めても、扉の隙間に通過灯を残さない。
		doors.apply({ ...closed, phase: 'riding', from: 1, to: 3 }, 100);
		expect(doors.debug.uniforms.uRide.value).toBeGreaterThan(0);
		const garden = new THREE.Group();
		const hidden = new THREE.Group();
		hidden.visible = false;
		scene.add(garden, hidden);
		expect(() => doors.drawCabin(() => {
			expect(garden.visible).toBe(false);
			expect(camera.visible).toBe(true);
			throw new Error('interrupted');
		})).toThrow('interrupted');
		expect(garden.visible).toBe(true);
		expect(hidden.visible).toBe(false);
		doors.apply({ ...closed, phase: 'opening', from: 1, to: 3, layers: [1, 1, 1, 0.95] }, 16);
		doors.drawCabin(() => expect(garden.visible).toBe(true));
		expect(doors.debug.uniforms.uRide.value).toBe(0);
		expect(gates()).toBe(4);
		doors.setQuality({ glassBlur: false });
		doors.setAspect(16 / 9);
		expect(doors.debug.built).toBe(front);
		doors.apply({ layers: [], lintel: 0 }, 16);
		expect(doors.debug.built.layers).toBe(2);
		expect(doors.debug.built.dialR).toBeLessThan(front.dialR);
		doors.apply({ ...closed, layers: [1, 0.88] }, 16);
		expect(gates()).toBe(2);
		doors.dispose();
		expect(camera.getObjectByName('elevator-doors')).toBeUndefined();
	} finally {
		drawing.mockRestore();
	}
});
