/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// カメラの置き方。横長と縦長で位置と画角を変え、その間はなめらかに補う。
// 見る向き（yaw）はページ送りの側でなめらかに動かすので、ここでは即座に合わせる。
// 階（フロアの設計 5.6）：1F はバルコニーの椅子、2F は書斎の自分の机に座った目。階を移るのは扉が閉じている間なので、すぐに切り替える。

import * as THREE from 'three/webgpu';
import { STUDY_ORIGIN, STUDY_ROOM } from '../logic/study-seats.js';

// 反射・事前描画で変わる視点だけを退避する。Object3D.copy は userData を JSON で複製し、
// 参照の同一性を壊したり循環参照で例外になったりする。子オブジェクトにも触れない。
export function copyView(to, from) {
	to.position.copy(from.position);
	to.quaternion.copy(from.quaternion);
	to.scale.copy(from.scale);
	to.up.copy(from.up);
	to.layers.mask = from.layers.mask;
	to.coordinateSystem = from.coordinateSystem;
	to.projectionMatrix.copy(from.projectionMatrix);
	to.projectionMatrixInverse.copy(from.projectionMatrixInverse);
	to.matrix.copy(from.matrix);
	to.matrixWorld.copy(from.matrixWorld);
	to.matrixWorldInverse.copy(from.matrixWorldInverse);
	to.near = from.near;
	to.far = from.far;
	to.aspect = from.aspect;
	to.fov = from.fov;
	to.zoom = from.zoom;
	to.filmGauge = from.filmGauge;
	to.filmOffset = from.filmOffset;
	to.view = from.view;
	return to;
}

const LAND = { fov: 50, pos: new THREE.Vector3(0, 1.55, 4.0), target: new THREE.Vector3(0, 1.05, -6) };
// 縦長は天井が大きく入りすぎないよう、少し下を向いて画角を狭める（モックで決めた値）
const PORT = { fov: 62, pos: new THREE.Vector3(0, 1.6, 4.4), target: new THREE.Vector3(0, 0.75, -6) };
// 2F：自分の机の目から、窓を正面に見る。横長は 4° ほど、縦長は 8° ほど下を向く（縦長は机の上の物と窓の下の端まで入れる）
const EYE2 = new THREE.Vector3(STUDY_ORIGIN.x, STUDY_ORIGIN.y + STUDY_ROOM.eye.y, STUDY_ORIGIN.z + STUDY_ROOM.eye.z);
const LAND2 = { fov: 50, pos: EYE2, target: new THREE.Vector3(0, EYE2.y - Math.tan(4 * Math.PI / 180) * (EYE2.z + 6), -6) };
const PORT2 = { fov: 62, pos: EYE2, target: new THREE.Vector3(0, EYE2.y - Math.tan(8 * Math.PI / 180) * (EYE2.z + 6), -6) };
const VIEWS = { 1: [LAND, PORT], 2: [LAND2, PORT2] };

function smoothstep(e0, e1, x) {
	const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
}

// 他階の準備中は、扉を付けた共有カメラを同期区間だけ到着時の向きにして使う。
// compileAsync の完了は元の視点に戻した後で待つ。子の扉は複製しない。
export function withArrivalView(camera, floor, prepare) {
	const saved = copyView(new THREE.PerspectiveCamera(), camera);
	try {
		const rig = createCameraRig(camera);
		if (floor === 2) rig.setFloor(2);
		return prepare();
	} finally {
		copyView(camera, saved);
		camera.updateMatrixWorld(true);
	}
}

export function createCameraRig(camera) {
	let aspect = camera.aspect;
	let portrait = smoothstep(1.3, 0.6, aspect);
	let portraitTarget = portrait;
	let yaw = 0;
	let floor = 1;
	const dir = new THREE.Vector3();
	const look = new THREE.Vector3();
	const pos = new THREE.Vector3();
	const target = new THREE.Vector3();

	function apply() {
		const [land, port] = VIEWS[floor];
		pos.lerpVectors(land.pos, port.pos, portrait);
		camera.position.copy(pos);
		camera.fov = THREE.MathUtils.lerp(land.fov, port.fov, portrait);
		camera.aspect = aspect;
		target.lerpVectors(land.target, port.target, portrait);
		dir.subVectors(target, pos);
		dir.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
		look.addVectors(pos, dir);
		camera.lookAt(look);
		camera.updateProjectionMatrix();
	}

	apply();

	return {
		setAspect(a) {
			aspect = a;
			portraitTarget = smoothstep(1.3, 0.6, a);
			apply();
		},
		setYaw(rad) {
			yaw = rad;
		},
		/** 階を切り替える（1 か 2）。すぐに置き直す */
		setFloor(n) {
			floor = n === 2 ? 2 : 1;
			apply();
		},
		get floor() {
			return floor;
		},
		/** 縦長の度合い（0=横長、1=縦長）。ほかの部品が置き方を変えるのに使う。 */
		get portrait() {
			return portrait;
		},
		update(dtMs) {
			// 画面を回したときに、位置と画角を 0.4 秒ほどでなめらかに移す。
			const k = 1 - Math.exp(-dtMs / 130);
			portrait += (portraitTarget - portrait) * k;
			apply();
		},
	};
}
