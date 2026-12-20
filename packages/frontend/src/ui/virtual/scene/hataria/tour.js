/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { shotAt } from '../../logic/hataria-events.ts';
import { LAP_MS, tourAt } from '../../logic/hataria-tour.ts';

const { smoothstep, degToRad } = THREE.MathUtils;

// 船体下の航路だけは船の経過時刻に沿う。視線の先を先行させ、画面を横切る船を追う。
const flyby = new THREE.CatmullRomCurve3([
	[0, 76, 15], [-40, 54, -113], [-106, 92, -250], [-80, 115, -313],
	[-10, 97, -325], [28, 81, -359], [112, 74, -344], [38, 179, -95],
	[-3, 207, 128], [0, 143, 117], [27, 128, 110],
].map(point => new THREE.Vector3(...point)));

function specialView(camera, shot, liner, sun) {
	const t = shot.elapsed / shot.duration;
	const p = camera.position;
	switch (shot.kind) {
		case 'liner':
			flyby.getPoint(t, p);
			camera.lookAt(THREE.MathUtils.clamp(liner.x, -191, 245), 118 - 93 * smoothstep(t, 0.72, 1), -382);
			break;
		case 'fleet':
			p.set(47 - t * 105, 155, -118 - t * 510);
			camera.lookAt(312 * (t - 0.5) + 110, 150, -489);
			break;
		case 'sun':
			p.set(116 - t * 209, 68 + t * 39, 94);
			camera.lookAt(p.x + sun.x * 480, p.y + sun.y * 480 - 37, p.z + sun.z * 480);
			break;
		case 'lights':
			p.set(-158 + t * 321, 258 + t * 68, 156);
			camera.lookAt(0, -3, -182);
			break;
		case 'meteors':
		case 'aurora':
		case 'storm':
			p.set(-68 + t * 116, 96, 139);
			camera.lookAt(106, 212, -370);
			break;
	}
}

export function createTour(parent) {
	const position = new THREE.Vector3();
	const rotation = new THREE.Quaternion();
	const euler = new THREE.Euler(0, 0, 0, 'YXZ');
	// 特別な構図への切替中だけ霧の幕で遮る。カメラの子にはしない（2Fと共用）。
	const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
		new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, fog: false }));
	veil.renderOrder = 10000;
	veil.frustumCulled = false;
	parent.add(veil);
	return (camera, viewMs, events, liner, sun, fog) => {
		veil.visible = false;
		if (viewMs == null) return 'garden';
		const tour = tourAt(viewMs);
		const amount = smoothstep(Math.min(tour.offset, LAP_MS - tour.offset), 0, 5900);
		position.fromArray(tour.position);
		const lift = smoothstep(tour.offset,181000,191000)*(1-smoothstep(tour.offset,198000,216000));
		rotation.setFromEuler(euler.set(degToRad(tour.pitch+20*lift), -degToRad(tour.yaw), 0));
		camera.position.lerp(position, amount);
		camera.quaternion.slerp(rotation, amount);

		// 300秒時計は止めない。周をまたいだときも同じ現象を同じ時点から見る。
		const shot = shotAt(events);
		if (shot) {
			const edge = Math.min(viewMs * 0.001, shot.elapsed, shot.duration - shot.elapsed);
			if (edge >= 0.69) specialView(camera, shot, liner, sun);
			if (edge < 1.38) {
				veil.visible = true;
				veil.position.set(0, 0, -0.1).applyQuaternion(camera.quaternion).add(camera.position);
				veil.quaternion.copy(camera.quaternion);
				veil.scale.set(Math.max(1, camera.aspect), 1, 1);
				veil.material.color.copy(fog);
				veil.material.opacity = 1 - smoothstep(Math.abs(edge - 0.69), 0, 0.69);
			}
		}
		camera.updateMatrixWorld(true);
		return tour.district;
	};
}
