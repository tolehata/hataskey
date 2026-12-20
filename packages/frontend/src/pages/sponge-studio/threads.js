// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { lerp, indexAt } from './mold.js';

// 物理側の二つの固定点の間で細い繊維が張る。寿命の終わりに中央で切れ、
// 各端が別々の断面へ縮む。色は吸水部とたわし面で異なる。
function anchor(w, id, t, out) {
	const i = w.cols[id].n + (t > 0.5 ? 1 : 0),
		a = w.nodes[i],
		b = w.nodes[i + 1],
		f = t * 2 - (t > 0.5 ? 1 : 0);
	out.set(lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f));
}

export function threads(scene) {
	const max = 320,
		steps = 8;
	const geometry = new T.BufferGeometry(),
		size = max * steps * 6;
	const positions = new T.BufferAttribute(new Float32Array(size), 3);
	const colors = new T.BufferAttribute(new Float32Array(size), 3);
	geometry.setAttribute('position', positions);
	geometry.setAttribute('color', colors);
	const strands = new T.LineSegments(
		geometry,
		new T.LineBasicMaterial({
			vertexColors: true,
			transparent: true,
			opacity: 0.66,
			depthWrite: false,
		}),
	);
	strands.frustumCulled = false;
	scene.add(strands);
	const a = new T.Vector3(),
		b = new T.Vector3(),
		p = new T.Vector3(),
		q = new T.Vector3();

	function render(w) {
		let count = 0;
		for (const f of w.fibres) {
			const { tension, remaining } = f;
			if (!remaining || count + steps * 2 > positions.count) continue;
			anchor(w, f.a, f.t, a);
			anchor(w, f.b, f.t, b);
			const c = w.cols[f.a],
				m = w.mold;
			const tint = new T.Color(m.color);
			if (m.kind === 'plain') tint.set(f.t < 0.208 ? 0x348e86 : 0xffe181);
			else if (m.pixels) {
				const j = 4 * indexAt(m, c.u, c.v),
					p = m.pixels;
				if (p[j + 3]) tint.setRGB(p[j] / 255, p[j + 1] / 255, p[j + 2] / 255, T.SRGBColorSpace);
			}
			for (let k = 0; k <= steps; k++) {
				const side = k >= steps * 0.5;
				const t = side ? 1 - (1 - k / steps) * remaining : (k / steps) * remaining;
				q.lerpVectors(a, b, t);
				q.z += Math.sin(t * Math.PI) * (0.31 * (f.seed - 0.65) - 0.25 * (1 - tension));
				q.y += 0.02 * Math.sin(k * 3 + 31 * f.seed);
				if (k > 0) {
					if (k === steps * 0.5 && remaining < 1) {
						// ちぎれた瞬間から中央の空間をつながない。
						p.copy(q);
						continue;
					}
					positions.setXYZ(count, p.x, p.y, p.z);
					positions.setXYZ(count + 1, q.x, q.y, q.z);
					colors.setXYZ(count, tint.r, tint.g, tint.b);
					colors.setXYZ(count + 1, tint.r, tint.g, tint.b);
					count += 2;
				}
				p.copy(q);
			}
		}
		geometry.setDrawRange(0, count);
		strands.visible = count > 0;
		if (count) positions.needsUpdate = colors.needsUpdate = true;
	}

	return {
		render,
		dispose() {
			geometry.dispose();
			strands.material.dispose();
		},
	};
}
