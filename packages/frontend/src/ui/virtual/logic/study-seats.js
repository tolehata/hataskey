/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 2F 書斎の席（フロアの設計 5.6・5.7）。three も DOM も使わない。
// 窓（海の側、-z）に向かう樫の長い机が 2 本、各机に 4 席。自分の机はいちばん手前（原点のすぐ前）で、8 席の外。
// 座標は書斎の床の真ん中を原点とした m（x は右、z は手前が +）。椅子の座面の真ん中の位置。
// 向き（yaw）は 1F の椅子（seats.js の seatYaw）と同じ決まりで、0 が -z（窓）を向く。
// 埋まる順：手前の机の真ん中 2 席と奥の机の真ん中 2 席を交互に、次に両端（自分の机から見て、景色の真ん中から埋まる）。
// 値は書斎の部屋（scene/study.js）に合わせて整える。

/** 書斎の床の真ん中（世界の座標、m）。バルコニー（天井 2.8m）の真上で、窓はバルコニーの前の縁（-2.2m）の上に来る */
export const STUDY_ORIGIN = Object.freeze({ x: 0, y: 3.15, z: 2.0 });

/**
 * 書斎の部屋の寸法（床の真ん中を原点とした m）。scene/study.js が組む形と、カメラ（camera-rig.js）が使う。
 * windowZ は窓のガラスの面、ledgeDepth は窓辺の台の奥行き、tableNear・tableFar は机の手前と奥の縁（手前の机・奥の机）、
 * shelfX は本棚の前の面、ceiling は天井の板の下面、eye は自分の机に座った目の位置。
 * sill は窓の下の縁（窓辺の台の上）。目から 5° 以上下にして、街の足もとの下に海が見えるようにする
 */
export const STUDY_ROOM = Object.freeze({
	windowZ: -4.25,
	ledgeDepth: 0.3,
	backZ: 3.4,
	wallX: 3.62,
	shelfX: 3.28,
	shelfTop: 2.7,
	ceiling: 3.4,
	sill: 0.7,
	windowTop: 3.05,
	windowHalfW: 3.0,
	deskY: 0.74,
	tableHalfL: 2.6,
	tableNear: Object.freeze([-1.35, -3.05]),
	tableFar: Object.freeze([-2.15, -3.85]),
	eye: Object.freeze({ y: 1.3, z: 1.0 }),
});

/** 手前の机・奥の机の椅子の奥行き（座面の真ん中。机の手前の縁から 0.3m） */
const TABLE_Z = [-1.05, -2.75];

const seat = (id, table, x) => Object.freeze({ id, table, x, z: TABLE_Z[table], yaw: 0 });

export const STUDY_SEATS = Object.freeze([
	seat('front-2', 0, 0.7),
	seat('back-2', 1, -0.7),
	seat('front-1', 0, -0.7),
	seat('back-3', 1, 0.7),
	seat('front-3', 0, 2.1),
	seat('back-1', 1, -2.1),
	seat('front-0', 0, -2.1),
	seat('back-4', 1, 2.1),
]);

/** 猫のために何も置かずに空けておく場所（窓辺の台・本棚の上）。猫そのものは別に相談する */
export const CAT_SPOTS = Object.freeze([
	Object.freeze({ id: 'window-ledge', x: 1.4, y: 0.7, z: -4.2 }),
	Object.freeze({ id: 'shelf-top', x: -3.3, y: 2.7, z: -0.6 }),
]);
