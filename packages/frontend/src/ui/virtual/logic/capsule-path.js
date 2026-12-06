/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼるカプセルの道筋（three も DOM も使わない）。
// バルコニーには天井（高さ 2.8m、ひさしの先 z=−2.6）があるので、まっすぐ上がると天井を突き抜けてしまう。
// 炎から浮かび上がったあと、海からの風に乗るように沖へ流れ、灯籠のように遠ざかりながら上がっていく。
// 画面の上では、いつもひさしの線より下（空が見えているところ）にとどまり、14 秒かけてゆっくり上っていく。

export const CAPSULE_LIFE_MS = 14000;
const START_Y = 0.95; // 炎の先あたり
const START_Z = -0.6; // 火の真上
const OUT = 13.5; // 一生で沖へ流れる距離（m）
const FADE_IN = 700;
const FADE_OUT = 3000;
// 道筋は横長のカメラ（camera-rig.js の LAND、高さ 1.55m・z=4.0）から見た角度で決める。
// 見上げる角度を一生のあいだ一定の速さで上げるので、3 秒おきに出たカプセルが画面の上で重ならない。
// 終わりの角度はひさしの線（約 10.7°、縦長は約 9.7°）より下にとどめる。
const EYE_Y = 1.55;
const EYE_Z = 4.0;
const DEG = Math.PI / 180;
const START_ELEV = Math.atan2(START_Y - EYE_Y, EYE_Z - START_Z);
const END_ELEV = 8.2 * DEG;

/**
 * @param {number} ageMs 生まれてからの時間
 * @param {number} seed 0〜1。カプセルごとの揺れ方と流れる向き
 * @param {{ sway?: number }} [opts] sway: 揺れの強さ（0 なら揺れない。動きを減らす設定のとき）
 */
export function capsulePose(ageMs, seed, { sway = 1 } = {}) {
	const age = Math.min(Math.max(ageMs, 0), CAPSULE_LIFE_MS);
	const t = age / CAPSULE_LIFE_MS;
	// 沖へは、初めはゆっくり、だんだん速く流れる
	const depth = EYE_Z - START_Z + OUT * t * t;
	const elev = START_ELEV + (END_ELEV - START_ELEV) * t;
	// 左右へも、画面の上で広がるように角度で流す（種で向きと広がりが決まる）
	const side = seed < 0.5 ? -1 : 1;
	const spread = Math.abs(seed - 0.5) * 2;
	const azim = side * (3 + 9 * spread) * DEG * t ** 1.5;
	const x0 = (seed - 0.5) * 0.5;
	// 炎から離れるにつれて、ゆらゆら揺れはじめる
	const wobble = sway * 0.16 * Math.sin((age / 1000) * (1.1 + seed) + seed * 6.283) * Math.min(1, t * 4);
	const opacity = Math.min(1, age / FADE_IN) * Math.min(1, Math.max(0, (CAPSULE_LIFE_MS - age) / FADE_OUT));
	return {
		x: x0 + depth * Math.tan(azim) + wobble,
		y: EYE_Y + depth * Math.tan(elev),
		z: EYE_Z - depth,
		opacity,
		done: ageMs >= CAPSULE_LIFE_MS,
	};
}
