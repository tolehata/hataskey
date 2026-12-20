// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

// 列と表裏の三角形で小さな四面体を作る。裂け目や穴には張らない。
export function corners(w) {
	const result = [];
	for (const c of w.cols) for (const i of [-1, 1]) for (const j of [-1, 1]) {
				const x = w.cell(c.i + i, c.j),
					y = w.cell(c.i, c.j + j);
				if (x?.part !== c.part || y?.part !== c.part) continue;
				for (let z = 0; z < 3; z++) {
					const a = w.nodes[x.n + z],
						b = w.nodes[y.n + z];
					const forward = i * j === (z === 2 ? 1 : -1);
					result.push({
						p: w.nodes[c.n + z],
						a: forward ? a : b,
						b: forward ? b : a,
						c: w.nodes[c.n + (z === 2 ? 0 : 2)],
						limit: w.dx * w.dy * c.h * (z === 1 ? 0.09 : 0.18),
					});
				}
			}
	return { all: result, active: [] };
}

// 初回の走査で、つぶれた部分とその周辺だけを拾う。
// 互いの補正が干渉しやすいそこだけを反復し、静止時と通常の把持の負荷を抑える。
export function untangle({ all, active }) {
	active.length = 0;
	if (!sweep(all, active)) return;
	for (let i = 0; i < 5; i++) if (!sweep(active)) break;
}

// 符号つき体積の下限に達した時だけ、体積の勾配と逆質量に応じて四点を戻す。
function sweep(corners, active) {
	let changed = 0;
	for (const t of corners) {
		const { p, a, b, c, limit } = t;
		const ax = a.x - p.x,
			ay = a.y - p.y,
			az = a.z - p.z,
			bx = b.x - p.x,
			by = b.y - p.y,
			bz = b.z - p.z;
		const cx = c.x - p.x,
			cy = c.y - p.y,
			cz = c.z - p.z;
		const ux = ay * bz - az * by,
			uy = az * bx - ax * bz,
			uz = ax * by - ay * bx;
		const volume = ux * cx + uy * cy + uz * cz;
		const floor = limit * (1 - 0.7 * p.col.press);
		if (active && volume < 2 * floor) active.push(t);
		if (volume >= floor) continue;
		changed++;
		const vx = by * cz - bz * cy,
			vy = bz * cx - bx * cz,
			vz = bx * cy - by * cx;
		const wx = cy * az - cz * ay,
			wy = cz * ax - cx * az,
			wz = cx * ay - cy * ax;
		const dx = ux + vx + wx,
			dy = uy + vy + wy,
			dz = uz + vz + wz;
		const norm =
			c.inv * (ux * ux + uy * uy + uz * uz) +
			a.inv * (vx * vx + vy * vy + vz * vz) +
			b.inv * (wx * wx + wy * wy + wz * wz) +
			p.inv * (dx * dx + dy * dy + dz * dz);
		const k = (floor - volume) / (norm + 1e-6);
		const pa = k * a.inv,
			pb = k * b.inv,
			pc = k * c.inv,
			pp = k * p.inv;
		a.x += pa * vx;
		a.y += pa * vy;
		a.z += pa * vz;
		b.x += pb * wx;
		b.y += pb * wy;
		b.z += pb * wz;
		c.x += pc * ux;
		c.y += pc * uy;
		c.z += pc * uz;
		p.x -= pp * dx;
		p.y -= pp * dy;
		p.z -= pp * dz;
	}
	return changed;
}
