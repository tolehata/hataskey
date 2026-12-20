/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { between, createRng } from './rng.js';

// 右奥の駅へ伸びる軌道。高架の支柱と車両の座標もこの式から取る。
export const TRACK = { rise: 0.13, depth: 0.29, y: 6, z: -60 };

function occupied(x, z, w, d) {
	const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2;
	const overlaps = (left, right, back, front) => a < right && b > left && c < front && e > back;
	return overlaps(-12, 12, -415, 28) || overlaps(-24, 24, -25, 28) || // 庭と縦の大通り
		overlaps(-197, 182, -126, -104) || overlaps(138, 172, -120, -9) || // 商業通りと駅前広場
		overlaps(-268, -150, -127, 48) || overlaps(-155, -104, -181, -120) || // 宇宙港と天文台
		overlaps(-68, 242, -405, -270) || // 運河
		(Math.abs(x) < 355 && Math.abs(z - (TRACK.z + TRACK.depth * x)) < d / 2 + TRACK.depth * w / 2 + 13);
}

// 地区の輪郭は画質・時刻に依存させない。細部の間引きは描画側で行う。
export function* towers() {
	const rng = createRng(74661);
	const range = (a, b) => between(rng, a, b);
	for (const [step, radius] of [[32, 15], [67, 18]]) {
		for (let i = -radius; i <= radius; i++) {
			for (let j = -radius; j <= radius; j++) {
				if (step === 67 && Math.max(Math.abs(i), Math.abs(j)) <= 7) continue;
				const x = step * (i + range(-0.083, 0.083));
				const z = step * (j + range(-0.083, 0.083));
				const w = step * range(0.4, 0.74);
				const d = step * range(0.44, 0.73);
				if (occupied(x, z, w, d) || rng() < 0.11) continue;
				const distance = Math.hypot(x, z);
				// 近くは低層住宅。隙間の向こうに業務地区の高い棟を重ねる。
				const height = range(-43, 16) + Math.min(distance * 0.23, 89) * (0.34 + rng() ** 1.35);
				const top = Math.min(height, distance * (0.12 + Math.abs(x) / distance * 0.3), distance < 520 ? 81 : 215);
				yield { x, z, w, d, top };
			}
		}
	}
}
