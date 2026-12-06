/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火を囲む椅子の位置。自分はカメラの位置に座っている扱い。
// 埋まる順：火の右手前 → 左手前 → 右奥 → 左奥 → 奥の右 → 奥の左（仕様 7.13）。
// 手前の 2 脚はいつも置いてある家具で、人が来るとそこに座る。奥の 4 脚は人が来たときだけ現れる。

export const FIRE_XZ = [0, -0.6];

export const SEATS = [
	{ id: 'right-front', x: 1.3, z: -0.3, lowBack: false, fixed: true },
	{ id: 'left-front', x: -1.3, z: -0.3, lowBack: false, fixed: true },
	{ id: 'right-back', x: 1.25, z: -1.4, lowBack: true, fixed: false },
	{ id: 'left-back', x: -1.25, z: -1.4, lowBack: true, fixed: false },
	{ id: 'back-right', x: 0.55, z: -1.74, lowBack: true, fixed: false },
	{ id: 'back-left', x: -0.55, z: -1.74, lowBack: true, fixed: false },
];

/** 椅子の向き（y 軸の回転）。背もたれを火の反対側に、座面が火を向く */
export function seatYaw(seat) {
	return Math.atan2(seat.x - FIRE_XZ[0], seat.z - FIRE_XZ[1]);
}
