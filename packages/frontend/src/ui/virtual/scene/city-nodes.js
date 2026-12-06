/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 遠景のシェーダーが共有する TSL の式。決まりは logic/ にあり（数は同じものを読む）、ここはそれを TSL で組むだけ。
// ・海岸線の z（logic/city-plan.js の coastZ）
// ・街のかすみ（logic/air-haze.js の cityHaze）
// ・陸の道の筋が画素の足もとを覆う割合（logic/land-paint.js の roadCoverage）
// ・遠くの光の板の丸い形（車の光・街灯・橋の灯り・鉄塔の灯り）
import { float, floor, min, max, clamp, exp, length, smoothstep, pow, uv, cameraPosition } from 'three/tsl';
import { COAST, SEA_Y } from '../logic/city-plan.js';

/** 海岸線（護岸の縁）の z */
export function coastZNode(x) {
	return float(COAST.z0).add(x.mul(x).mul(COAST.bow));
}

/** 街のかすみ（0〜0.85）。p は世界の位置、k はかすみの濃さ（uniform）。900 m より先から掛かり、低いほど濃い */
export function airHaze(p, k) {
	const dist = length(p.sub(cameraPosition));
	const lowness = exp(p.y.sub(SEA_Y).negate().div(250));
	return min(float(1).sub(exp(max(dist.sub(900), 0).negate().mul(k).mul(1.3).mul(float(0.6).add(lowness.mul(0.4))))), 0.85);
}

/** 0 から s までに道の筋が占める長さ（筋の中心は period/2 + period·k） */
function covered(s, period, half) {
	const k = floor(s.div(period));
	const r = s.sub(k.mul(period));
	return k.mul(2 * half).add(clamp(r.sub(period / 2 - half), 0, 2 * half));
}

/** 周期 period・半幅 half の道の筋が、幅 w の画素の足もとを覆う割合（箱で均す。遠くでは 2·half/period に寄る） */
export function roadCoverageNode(u, w, period, half) {
	const ww = max(w, 0.01);
	return covered(u.add(ww.mul(0.5)), period, half).sub(covered(u.sub(ww.mul(0.5)), period, half)).div(ww);
}

/** 光の板の丸い形：芯と、ごく小さなにじみ（光の玉にしない）。halo はにじみの強さ */
export function lightDot(halo) {
	const d = length(uv().sub(0.5)).mul(2);
	return smoothstep(0.5, 0.0, d).add(pow(clamp(float(1).sub(d), 0, 1), 3).mul(halo));
}
