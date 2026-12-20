/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { makeChair } from './chair.js';
import { deskShadows } from './desk-shadows.js';
import { createFire } from './fire.js';
import { shelfVisibility } from './shelf-visibility.js';
import { createStringLights } from './string-lights.js';
import { surfaceField } from './surface-field.js';

describe('UI V lounge geometry', () => {
	test('fire changes the active triangle range without rebuilding its layered flame', () => {
		const scene = new THREE.Scene();
		const fire = createFire(scene, { shadows: false, particles: 1 });
		const flames = scene.getObjectByName('campfire / flames') as THREE.Mesh;
		const { geometry } = flames;
		const initial = geometry.drawRange.count;
		expect(initial).toBeGreaterThan(0);
		fire.setQuality({ shadows: false, particles: 0.35 });
		expect(geometry.drawRange.count).toBeLessThan(initial);
		expect(geometry.drawRange.count).toBeGreaterThan(0);
		fire.setQuality({ shadows: false, particles: 1 });
		expect(flames.geometry).toBe(geometry);
		expect(geometry.drawRange.count).toBe(initial);
		expect(geometry.drawRange.start + initial).toBeLessThanOrEqual(geometry.index!.count);
	});

	test('spark bursts are culled until a log pops and after the last spark expires', () => {
		const scene = new THREE.Scene();
		const fire = createFire(scene, { shadows: false, particles: 1 });
		const sparks = scene.getObjectByName('campfire / burst') as THREE.Sprite & { count: number };
		const ctx = { timeSec: 1, sky: { fireGlow: 1, capsuleDay: 0 } };
		expect(sparks.visible).toBe(false);
		fire.pop(1);
		expect(sparks.visible).toBe(true);
		expect(sparks.count).toBe(36);
		fire.update(1000, ctx);
		fire.pop(1);
		expect(sparks.count).toBe(72);
		fire.update(1000, ctx);
		expect(sparks.count).toBe(36);
		expect(sparks.visible).toBe(true);
		fire.update(850, ctx);
		expect(sparks.visible).toBe(false);
	});

	test('a moving strand uses one indexed mesh for the wire, sockets and glass', () => {
		const scene = new THREE.Scene();
		const garland = createStringLights(scene, { bloom: true });
		const parts: THREE.Mesh[] = [];
		scene.traverse(o => { if (o instanceof THREE.Mesh) parts.push(o); });
		expect(parts).toHaveLength(3);
		const warmth = parts.map(o => o.geometry.getAttribute('aBulb').array.slice());
		garland.update(850, { sky: { capsuleDay: 0 }, weather: { wind: { strength: 1 } } });
		for (const [index, o] of parts.entries()) {
			const attr = o.geometry.getAttribute('aBulb');
			expect(o.geometry.index).not.toBeNull();
			expect(attr.count).toBe(o.geometry.getAttribute('position').count);
			expect(attr.array).toEqual(warmth[index]);
		}
	});

	test('visible bays keep their matching covers and desk books when facing the other way', () => {
		const books = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
		const matrix = new THREE.Matrix4();
		const tint = new THREE.InstancedBufferAttribute(new Float32Array([1, 2, 3]), 1);
		const camera = new THREE.PerspectiveCamera(55, 1.6, 0.1, 200);
		const sections = [-3, 3].map((z, i) => {
			books.setMatrixAt(i + 1, matrix.makeTranslation(0, 0, z));
			const bounds = new THREE.Box3(new THREE.Vector3(-1, -1, z - 0.5), new THREE.Vector3(1, 1, z + 0.5));
			return { start: i + 1, end: i + 2, bounds };
		});
		const update = shelfVisibility(books, [tint], sections);
		expect(books.instanceMatrix.usage).toBe(THREE.StaticDrawUsage);
		expect(tint.usage).toBe(THREE.StaticDrawUsage);
		for (const z of [-3, 3, -3]) {
			camera.lookAt(0, 0, z);
			update(camera);
			books.getMatrixAt(1, matrix);
			expect(books.count).toBe(2);
			expect(matrix.elements[14]).toBe(z);
			expect(tint.getX(0)).toBe(1);
			expect(tint.getX(1)).toBe(z < 0 ? 2 : 3);
			const version = tint.version;
			update(camera);
			expect(tint.version).toBe(version);
		}
	});

	test('seat, back and piping share draws and grow together', () => {
		const chair = makeChair();
		let meshes = 0;
		chair.body.traverse(o => {
			if (!(o instanceof THREE.Mesh)) return;
			meshes++;
			expect(o.geometry.index).not.toBeNull();
			expect(o.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
		});
		expect(meshes).toBe(2);
		const other = makeChair({ pillow: 1 });
		const cloth = (body: THREE.Group) => {
			const seat = body.children.find(o => o instanceof THREE.Mesh && o.geometry.attributes.aFabric) as THREE.Mesh;
			return seat.geometry.getAttribute('aFabric') as THREE.BufferAttribute;
		};
		const attr = cloth(chair.body);
		const saved = attr.array.slice();
		chair.setSeated(1);
		expect(attr.array).not.toEqual(saved);
		expect(cloth(other.body).version).toBe(0);
		chair.setSeated(0);
		expect(attr.array).toEqual(saved);
		chair.setGrow(0);
		expect(chair.group.visible).toBe(false);
		chair.setGrow(1);
		expect(chair.group.visible).toBe(true);
		expect(chair.body.scale.y).toBeCloseTo(1);
		expect(chair.body.matrixAutoUpdate).toBe(true);
	});

	test('grain is shared while the desk contact map preserves local x and z orientation', () => {
		expect(surfaceField()).toBe(surfaceField());
		const stack = { books: [{ x: 1, z: -1, dep: 0.1, w: 0.26, yaw: Math.PI / 4 }] };
		const map = deskShadows([{ x: -1, z: -2 }], [stack],
			{ x: 0, z0: 0.2, z1: 1 }, { tableHalfL: 2, tableFar: [-1, -3] });
		const { data, width, height } = map.image;
		const at = (x: number, z: number) => data[Math.floor((z + 3) * height / 4) * width + Math.floor((x + 2) * width / 4)];
		expect(at(-1, -2)).toBeLessThan(at(-0.9, -2));
		expect(at(1, -1)).toBeLessThan(180);
		expect(at(1.075, -0.925)).toBeLessThan(at(1.075, -1.075));
		expect(at(0.4, 0.37)).toBeLessThan(at(0.4, 0.43));
		expect(at(-1, -1)).toBe(255);
		expect(at(1, -2)).toBe(255);
		map.dispose();
	});
});
