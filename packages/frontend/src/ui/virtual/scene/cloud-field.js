/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 雲の場（遠景の設計 5.3・5.4）：雲の量と、風で流れた距離を 1 か所で持つ。
// 空の雲（clouds.js）と、街・山に落ちる雲の影（cloudShadeAt）が同じ模様を引くので、影は雲の真下（日の向きに沿って写した所）に落ちる。
// 雲の量は天気から決め（cloudCover）、4 秒の時定数でなめらかに寄せる。値を書き換えるのは clouds.js の update だけ
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, float, floor, fract, mix, smoothstep, hash, max, mod } from 'three/tsl';
import { cloudCover } from '../logic/cloud-cover.js';
import { easeToward } from '../logic/ease-toward.js';

/** 低い雲・高い薄雲の高さ（海面からの m） */
export const LOW_CLOUD_Y = 1800;
export const HIGH_CLOUD_Y = 7000;
/** 低い雲の模様の一番大きなます目（m）。模様は 256 ます目で繰り返すので、流れた距離もこの周期で巻き戻す */
const CELL = 2400;
const PERIOD = CELL * 256;

export const uCloudCover = uniform(cloudCover({ kind: 'clear', intensity: 0 }));
export const uCloudOffset = uniform(new THREE.Vector2());

/** 値ノイズ（0〜1）。ます目の番号を 256 で巻くので、どのオクターブも PERIOD で繰り返す */
const vnoise = Fn(([p]) => {
	const i = floor(p);
	const f = fract(p);
	const u = f.mul(f).mul(float(3).sub(f.mul(2)));
	const cell = (dx, dy) => {
		const c = mod(i.add(vec2(dx, dy)), 256);
		// hash() は負の数を 0 に丸めるので、いつも正の数を渡す
		return hash(c.x.add(c.y.mul(257)).add(1000));
	};
	return mix(mix(cell(0, 0), cell(1, 0), u.x), mix(cell(0, 1), cell(1, 1), u.x), u.y);
// 形を決めて 1 つの関数として書き出す（決めないと呼ぶたびに中身が展開され、雲・街・山のシェーダーが膨らんで起動のコンパイルが延びる）
}).setLayout({ name: 'cloudVnoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

/**
 * 高さ 1800 m の低い雲の濃さ（0〜1）。xz は雲の面の上の位置（m）。
 * detail（0〜1）は細かいオクターブの重み（遠くでは下げて、画素より細かい模様のちらつきを抑える）。数の 0 を渡すと粗い 2 つだけで引く
 */
export function lowCloudDensity(xz, detail = float(1)) {
	const p = xz.sub(uCloudOffset).div(CELL);
	const coarse = vnoise(p).mul(0.5).add(vnoise(p.mul(2).add(vec2(17, 5))).mul(0.25));
	// detail が数の 0 なら細かい 2 つのオクターブを組まない（雲の縁の 2 度目の濃さ。0 を掛けるのと同じ値で、空の画素ごとの手間が減る）
	const v = detail === 0 ? coarse.div(0.75) : coarse
		.add(vnoise(p.mul(4).add(vec2(31, 47))).mul(0.125).mul(detail))
		.add(vnoise(p.mul(8).add(vec2(57, 11))).mul(0.0625).mul(detail))
		.div(float(0.75).add(detail.mul(0.1875)));
	// 雲の量でしきい値を動かす（少ないと高いしきい値で、ちぎれ雲だけ残る）
	const t = mix(0.66, 0.24, uCloudCover);
	return smoothstep(t, t.add(0.2), v);
}

/** 高さ 7000 m の高い薄雲の濃さ（0〜1）。横に引き伸ばした筋の模様。晴れでも少しある */
export function highCloudDensity(xz) {
	const p = xz.sub(uCloudOffset.mul(1.6)).div(vec2(9000, 2600));
	const n = vnoise(p).mul(0.55)
		.add(vnoise(p.mul(vec2(2.3, 3.1)).add(vec2(7, 13))).mul(0.3))
		.add(vnoise(p.mul(vec2(5.1, 7.3)).add(vec2(23, 3))).mul(0.15));
	return smoothstep(0.52, 0.86, n).mul(mix(0.55, 1, uCloudCover));
}

/**
 * 雲が直射日光をさえぎる割合（濃さ 1 の雲の真下で）。厚い雲は直射をほぼ通さない。
 * 影は直射の項にだけ掛かり、遠くでは空気のかすみが重なって薄まるので、ここで弱めると影が見えなくなる（0.32 では対岸の街で画面の揺れの 2 倍ほどしか差が出なかった）
 */
const SHADE_DEPTH = 0.7;
/**
 * 雲の影がかすみ（空気遠近法の色）を暗くする重み。昼の対岸は日が街の向こうにあって逆光になり、こちらを向いた壁や斜面には直射が当たらない。
 * そのとき一番明るいのは日を受けて白むかすみなので、雲の下の空気が日を受けずに暗い分を、かすみの色に掛けて影を見せる（街・山の両方で使う）
 */
export const HAZE_SHADE = 0.35;

/** 地面の点 xz に落ちる雲の影（1 = 影なし）。日の向きに沿って雲の高さへ写した所の濃さで引く。day は昼の割合 */
export function cloudShadeAt(xz, sunDir, day) {
	const up = max(sunDir.y, 0.08);
	const onCloud = xz.add(vec2(sunDir.x, sunDir.z).div(up).mul(LOW_CLOUD_Y + 56));
	return float(1).sub(lowCloudDensity(onCloud, float(0.5)).mul(SHADE_DEPTH).mul(day));
}

let started = false;
/** 雲の量を天気へ寄せ、風の向きへ流す（clouds.js の update からだけ呼ぶ） */
export function updateCloudField(dtMs, ctx) {
	const w = ctx.weather;
	const target = cloudCover(w);
	// 開いた直下は寄せずに今の天気の量から始める
	uCloudCover.value = started ? easeToward(uCloudCover.value, target, dtMs, 4000) : target;
	started = true;
	const strength = w?.wind?.strength ?? 0;
	const dir = w?.wind?.dir ?? 0;
	const d = ((4 + 14 * strength) * dtMs) / 1000;
	const o = uCloudOffset.value;
	o.x = (o.x + Math.sin(dir) * d) % PERIOD;
	o.y = (o.y - Math.cos(dir) * d) % PERIOD;
}
