/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, cos, dot, float, max, mix, normalize, positionWorld, pow, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { garment, garmentMap } from './garment.js';

// 人ごとのライトを追加せず、庇ごとの色温度、車道側からの青い反射、路面からの照り返しを同じ描画で扱う。
export function pedestrianMaterial() {
	const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaHash: true });
	const map = garmentMap();
	material.addEventListener('dispose', () => map.dispose());
	const day = uniform(0);
	const night = float(1).sub(day);
	const sample = (name, type) => varying(attribute(name, type)).setInterpolation('perspective', 'centroid');
	const dye = clamp(sample('aDye', 'vec4'), 0, 1);
	const normal = sample('normal', 'vec4');
	const st = sample('aTextile', 'vec2').mul(20).sub(4);
	const kind = dye.w.mul(10).sub(6);
	const { albedo, hair, cloth, skin, eye, glint, hide, brass } = garment(map, st, kind);
	const base = dye.rgb.mul(dye.rgb).mul(albedo);
	const n = normalize(normal.xyz);
	const view = normalize(cameraPosition.sub(positionWorld));
	const facing = clamp(dot(view, n), 0, 1);
	const edge = float(1).sub(facing);
	const p = positionWorld;
	const lane = p.z.add(115);
	const market = float(1).sub(smoothstep(7, 13, abs(lane)));
	const side = mix(-1, 1, smoothstep(-1, 1, lane));
	const lamp = cos(p.x.sub(side.mul(-5.75).add(25.5)).mul(Math.PI/11.5));
	const near = mix(0.32, lamp.mul(0.5).add(0.5), market);
	const key = normalize(vec3(0.32, 0.69, side.mul(0.71)));
	const sun = max(0, dot(n, key));
	const half = normalize(view.add(key));
	const highlight = max(0, dot(half, n));
	const sky = mix(vec3(0.287, 0.373, 0.48), vec3(0.711, 0.85, 0.969), day);
	const diffuse = sky.mul(n.y.mul(0.32).add(0.827));
	const bounce = vec3(0.183, 0.102, 0.078).mul(float(1).sub(n.y)).mul(near.mul(0.53).add(0.47));
	const warm = mix(vec3(1.33, 0.733, 0.388), vec3(0.837, 0.708, 0.554), day);
	const wash = near.mul(0.59).add(0.598).mul(sun.mul(0.91).add(0.093));
	const rim = edge.mul(edge).mul(sun.mul(0.72).add(0.26)).mul(near.mul(0.69).add(0.31));
	const fibers = cloth.mul(0.103).add(hair.mul(0.28)).add(skin.mul(0.123));
	const shine = pow(highlight, 29).mul(hair.mul(0.104).add(hide.mul(0.154)).add(brass.mul(0.37))
		.add(eye.mul(0.194)).add(skin.mul(0.05)));
	const detail = warm.mul(shine.add(rim.mul(fibers)));
	const cheek = vec3(0.048,0.019,0.013).mul(skin).mul(night);
	material.colorNode = clamp(base.mul(diffuse.add(bounce).add(warm.mul(wash))).add(detail).add(cheek).add(glint.mul(0.33)), 0, 2);
	material.opacityNode = normal.w;
	return { material, day };
}
