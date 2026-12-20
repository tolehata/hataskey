/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { test } from 'vitest';
import { eventsAt } from '../../logic/hataria-events.js';
import { sampleSky } from '../../logic/time-of-day.js';
import { TIER_PRESETS } from '../../logic/quality.js';
import { createOrbitalCity } from './city.js';
import { fadingDetail } from './facades.js';

test('街路の小物と遠景が入れ替わる区間は表示を補完し、街区の元の材質を変えない', () => {
	const mat = new THREE.MeshBasicNodeMaterial();
	const near = new THREE.Mesh(new THREE.BoxGeometry(), mat);
	const far = new THREE.Mesh(near.geometry, mat);
	const showNear = fadingDetail(near);
	const showFar = fadingDetail(far, { distant: true });
	for (const distance of [0, 41, 44, 48.5, 51, 56, 70, 45]) {
		showNear(distance, 41, 56);
		showFar(distance, 41, 56);
		assert.equal(near.visible, distance < 56);
		assert.equal(far.visible, distance > 41);
		assert.equal(near.material.opacity + far.material.opacity, 1);
		assert.ok(near.material.maskNode && far.material.maskNode);
		if (distance === 48.5) assert.equal(near.material.opacity, 0.5);
	}
	assert.equal(mat.opacity, 1);
	assert.equal(mat.maskNode, null);
	near.geometry.dispose();
	near.material.dispose();
	far.material.dispose();
	mat.dispose();
});

const ctx = { hour: 21, sky: sampleSky(21, 6), weather: { kind: 'clear' }, timeSec: 10 };

function middleOfPass() {
	for (let t = 0; t < 7200000; t += 10000) {
		const liner = eventsAt(t, { ...ctx.sky, capsuleDay: 0 }).find(e => e.kind === 'liner');
		if (liner) return (liner.startMs + liner.endMs) / 2;
	}
	throw new Error('no crossing found');
}

// 休止中の街区や、カメラの後ろへ回った街区を描画負荷に含めない。
// 個々のインスタンスは GPU に送られる count で数え、確保した容量とは分ける。
function visibleMeshes(scene: THREE.Scene, camera: THREE.PerspectiveCamera, seated = false) {
	scene.updateMatrixWorld(true);
	camera.updateMatrixWorld(true);
	const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
	const frustum = new THREE.Frustum().setFromProjectionMatrix(projection, camera.coordinateSystem);
	const meshes: THREE.Mesh[] = [];
	let instances = 0;
	scene.traverseVisible(object => {
		if (!(object instanceof THREE.Mesh) || object.geometry.drawRange.count === 0 || !object.layers.test(camera.layers)) return;
		if (object.frustumCulled && !frustum.intersectsObject(object)) return;
		if (object instanceof THREE.InstancedMesh) {
			if (object.count === 0) return;
			assert.ok(object.count <= object.instanceMatrix.count);
			instances += object.count;
		}
		meshes.push(object);
	});
	assert.ok(meshes.length > 0 && meshes.length <= (seated ? 32 : 44), `visible meshes: ${meshes.length}`);
	assert.ok(instances > 0 && instances <= (seated ? 80 : 832), `visible instances: ${instances}`);
	return meshes;
}

// 夜市の歩道と車線をそれぞれ調べる。格納済みの空のバッファや上空の船は数えない。
function marketPositions(meshes: THREE.Mesh[]) {
	const crowd = meshes.find(m => m.name === 'HATARIA / pedestrians');
	assert.ok(crowd);
	const { index, attributes, drawRange } = crowd.geometry;
	assert.ok(index && drawRange.count <= index.count);
	const people: number[] = [];
	for (let i = 0; i < drawRange.count; i++) {
		const vertex = index.getX(i);
		const x = attributes.position.getX(vertex);
		const y = attributes.position.getY(vertex);
		const side = Math.abs(attributes.position.getZ(vertex) + 115);
		if (x > 15 && x < 136 && y >= -70.01 && y < -68 && side > 2.6 && side < 5) people.push(x);
		if (people.length === 12) break;
	}
	const cars: number[] = [];
	const matrix = new THREE.Matrix4();
	const p = new THREE.Vector3();
	for (const mesh of meshes) {
		if (!(mesh instanceof THREE.InstancedMesh) || !mesh.name.startsWith('HATARIA / electric car ')) continue;
		for (let i = 0; i < mesh.count; i++) {
			mesh.getMatrixAt(i, matrix);
			p.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
			if (p.x > 15 && p.x < 136 && Math.abs(p.y + 70) < 0.01 && Math.abs(p.z + 115) < 2.4) cars.push(p.x);
		}
	}
	assert.ok(people.length > 0 && cars.length > 0);
	return { people, cars };
}

test('庭園からの通過は定点、同じ約束時刻の巡回からは同一船体を追う。前の霧と描画物を復元する', () => {
	const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 8000);
	const seat = camera.position.set(0, 1.55, 4).clone();
	const scene = new THREE.Scene();
	const previous = new THREE.Fog(0x8991a2, 1, 2);
	scene.fog = previous;
	const city = createOrbitalCity({ scene, camera, quality: TIER_PRESETS.high, reduceMotion: false });

	scene.traverse(object => {
		if (!(object instanceof THREE.Mesh)) return;
		const g = object.geometry;
		if (g.attributes.aDetail != null) {
			assert.ok(g.index);
			assert.equal(g.attributes.aDetail.count, g.attributes.position.count);
			assert.equal(g.attributes.aTint.count, g.attributes.position.count);
		}
		g.computeBoundingSphere();
		assert.ok(Number.isFinite(g.boundingSphere!.radius));
	});
	const serverMs = middleOfPass();
	const seated = city.update(16, ctx, { viewMs: null, serverMs });
	assert.deepEqual(camera.position, seat);
	assert.equal(seated.shade, 1);
	assert.ok(!visibleMeshes(scene, camera, true).some(m => m.name === 'HATARIA / pedestrians'));
	const position = seated.liner!.clone();
	const cruising = city.update(16, ctx, { viewMs: 7058, serverMs });
	assert.deepEqual(position, cruising.liner);
	assert.notDeepEqual(camera.position, seat);
	assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), camera.position);
	for (const viewMs of [90000, 118000, 210000, 367000, 377000, 449000, 749000, 766000]) {
		camera.position.copy(seat);
		city.update(16, ctx, { viewMs, serverMs: null });
		assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
		visibleMeshes(scene, camera);
	}
	const market = (timeSec: number) => {
		const frame = city.update(16, { ...ctx, timeSec }, { viewMs: 105000, serverMs: null });
		assert.equal(frame.district, 'market');
		return marketPositions(visibleMeshes(scene, camera));
	};
	const before = market(10);
	const after = market(10.35);
	assert.notDeepEqual(after.people, before.people);
	assert.notDeepEqual(after.cars, before.cars);
	city.dispose();
	city.dispose();
	assert.equal(scene.children.length, 0);
	assert.equal(scene.fog, previous);
});

test('縦画面の高架や軌道は視界と反射に必要な区間に絞り、振り返ると元の区間が戻る', () => {
	const camera = new THREE.PerspectiveCamera(48, 390 / 844, 0.05, 8000);
	camera.position.set(0, 1.55, 4);
	const scene = new THREE.Scene();
	const city = createOrbitalCity({ scene, camera, quality: TIER_PRESETS.medium, reduceMotion: false, mobile: true });
	try {
		const structures = ['viaduct', 'piers', 'orbital deck', 'garden foundations'].map(name => {
			const mesh = scene.getObjectByName('HATARIA / ' + name);
			assert.ok(mesh instanceof THREE.Mesh);
			return mesh.geometry;
		});
		const read = (yaw: number) => {
			camera.rotation.y = yaw;
			city.update(16, ctx, { viewMs: null, serverMs: null });
			return structures.map(g => {
				const count = g.drawRange.count;
				assert.ok(count >= 0 && count <= g.index.count && count % 3 === 0);
				return g.index.array.slice(0, count);
			});
		};
		const front = read(0);
		assert.ok(front[0].length > 0);
		for (const [i, ids] of front.entries()) assert.ok(ids.length < structures[i].index.count);
		const back = read(Math.PI);
		assert.equal(back[0].length, 0);
		assert.deepEqual(read(0), front);
	} finally {
		city.dispose();
	}
});

test('動きを減らす設定では専用演出にも巡回にも視点を動かさない', () => {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera();
	const city = createOrbitalCity({ scene, camera, quality: TIER_PRESETS.low, reduceMotion: true });
	const frame = city.update(16, ctx, { viewMs: 100000, serverMs: middleOfPass() });
	assert.equal(frame.district, 'garden');
	assert.ok(frame.liner != null);
	assert.deepEqual(camera.position.toArray(), [0, 0, 0]);
	assert.deepEqual(camera.quaternion.toArray(), [0, 0, 0, 1]);
	city.dispose();
});

test('近景・遠景・葉で距離処理を共有し、街区ごとの濃さと葉の形は保つ', () => {
	const geometry = new THREE.BoxGeometry();
	const source = new THREE.MeshBasicNodeMaterial();
	const meshes = Array.from({ length: 5 }, () => new THREE.Mesh(geometry, source));
	const [first, second, far, leaf, farLeaf] = meshes;
	fadingDetail(first)(25, 10, 40);
	fadingDetail(second)(10, 10, 40);
	fadingDetail(far, { distant: true });
	fadingDetail(leaf, { foliage: true });
	fadingDetail(farLeaf, { foliage: true, distant: true });
	assert.ok(first.material.maskNode);
	assert.equal(new Set(meshes.map(m => m.material.maskNode)).size, 1);
	assert.deepEqual(meshes.map(m => m.material.userData.facadeFar), [0, 0, 1, 0, 1]);
	assert.deepEqual(meshes.map(m => m.material.userData.facadeLeaves), [0, 0, 0, 1, 1]);
	assert.deepEqual(source.userData, {});
	assert.equal(first.material.opacity, 0.5);
	assert.equal(second.material.opacity, 1);
	for (const mesh of meshes) mesh.material.dispose();
	source.dispose();
	geometry.dispose();
});
