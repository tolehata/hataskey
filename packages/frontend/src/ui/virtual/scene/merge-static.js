/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 動かない部品を、素材と影の設定が同じものごとに 1 つのメッシュへまとめる（描画の単位を減らす。影の描画にも効く）。
// 位置は root から見た座標に焼くので、positionWorld で模様を決める素材の見た目は変わらない。
// まとめないもの: keep に入れたもの（とその子孫）、renderOrder が 0 でないもの（描く順番が要る物）、
// InstancedMesh・Sprite・複数の素材を持つもの・鏡に映したような（行列の向きが裏返る）もの。

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * @param {THREE.Object3D} root
 * @param {{ keep?: Set<THREE.Object3D> }} [opts]
 * @returns {{ before: number, after: number }} root の中のメッシュの数（まとめる前・後）
 */
export function mergeStatic(root, { keep = new Set() } = {}) {
	const countMeshes = () => { let n = 0; root.traverse(o => { if (o.isMesh || o.isSprite) n++; }); return n; };
	const before = countMeshes();
	root.updateMatrixWorld(true);
	const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

	// 素材と影の設定ごとに集める。keep の部品の中には入らない
	const buckets = new Map();
	const statics = [];
	const walk = o => {
		if (keep.has(o)) return;
		statics.push(o);
		if (canMerge(o)) {
			const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}`;
			if (!buckets.has(key)) buckets.set(key, []);
			buckets.get(key).push(o);
		}
		for (const c of o.children) walk(c);
	};
	for (const c of root.children) walk(c);

	const m = new THREE.Matrix4();
	for (const meshes of buckets.values()) {
		if (meshes.length < 2) continue;
		const geos = meshes.map(o => {
			const g = o.geometry.clone();
			g.applyMatrix4(m.multiplyMatrices(toRoot, o.matrixWorld));
			return g;
		});
		const merged = mergeSame(geos);
		for (const g of geos) g.dispose();
		if (!merged) continue;
		const first = meshes[0];
		const mesh = new THREE.Mesh(merged, first.material);
		mesh.name = `merged:${first.material.name || first.material.type}`;
		mesh.castShadow = first.castShadow;
		mesh.receiveShadow = first.receiveShadow;
		root.add(mesh);
		statics.push(mesh);
		for (const o of meshes) {
			o.removeFromParent();
			o.geometry.dispose();
		}
	}

	// 動かない物は、毎コマの位置の計算をしない（keep の部品は今までどおり動かせる）
	for (const o of statics) {
		o.updateMatrix();
		o.matrixAutoUpdate = false;
	}
	root.updateMatrixWorld(true);
	return { before, after: countMeshes() };
}

function canMerge(o) {
	return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && o.renderOrder === 0
		// 素材が 1 つなら、形の中の区切り（BoxGeometry の 6 面など）は描き方に関係ないので消してまとめる
		&& !Array.isArray(o.material)
		&& Object.keys(o.geometry.morphAttributes).length === 0
		&& o.matrixWorld.determinant() > 0;
}

/** 頂点の情報の種類を揃えてからまとめる（揃えられなければ null） */
function mergeSame(geos) {
	const names = Object.keys(geos[0].attributes).filter(n => geos.every(g => g.attributes[n]));
	if (!names.includes('position') || !names.includes('normal')) return null;
	const indexed = geos.every(g => g.index);
	const prepared = geos.map(g => {
		const h = indexed || !g.index ? g : g.toNonIndexed();
		for (const n of Object.keys(h.attributes)) if (!names.includes(n)) h.deleteAttribute(n);
		h.clearGroups();
		return h;
	});
	return mergeGeometries(prepared, false);
}
