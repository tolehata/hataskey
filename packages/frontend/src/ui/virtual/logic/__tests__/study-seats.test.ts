/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 2F 書斎の席と、猫のために空けておく場所（フロアの設計 5.6・5.7）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { STUDY_SEATS, CAT_SPOTS } from '../study-seats.js';
import { PresenceRoom } from '../presence.js';

test('the study has eight seats, four at each long table, all facing the window', () => {
	assert.equal(STUDY_SEATS.length, 8);
	assert.equal(new Set(STUDY_SEATS.map(s => s.id)).size, 8);
	for (const table of [0, 1]) {
		const at = STUDY_SEATS.filter(s => s.table === table);
		assert.equal(at.length, 4, `table ${table}`);
		// 1 本の机の 4 席は同じ奥行きに横に並ぶ
		assert.equal(new Set(at.map(s => s.z)).size, 1);
		assert.equal(new Set(at.map(s => s.x)).size, 4);
	}
	// 窓（海の側、-z）に向く。向きの決まりは 1F の椅子（seats.js の seatYaw）と同じで、0 が -z を向く
	for (const s of STUDY_SEATS) assert.equal(s.yaw, 0, s.id);
	// 奥の机ほど窓に近い。自分の机（原点の少し前）より奥にある
	const z0 = STUDY_SEATS.find(s => s.table === 0).z;
	const z1 = STUDY_SEATS.find(s => s.table === 1).z;
	assert.ok(z1 < z0 && z0 < -0.8, `${z0} ${z1}`);
});

test('a ninth person goes to another reading room', () => {
	const room = new PresenceRoom({ seats: STUDY_SEATS.length });
	for (let i = 0; i < 8; i++) assert.notEqual(room.join({ id: `u-${i}`, name: `${i}` }), null);
	assert.equal(room.join({ id: 'u-9', name: '9' }), null);
});

test('the window ledge and the top of a shelf are kept free for the cat', () => {
	assert.deepEqual(CAT_SPOTS.map(s => s.id).sort(), ['shelf-top', 'window-ledge']);
	for (const spot of CAT_SPOTS) {
		for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(spot[k]), `${spot.id}.${k}`);
		// 人の席と重ならない
		for (const seat of STUDY_SEATS) assert.ok(Math.hypot(spot.x - seat.x, spot.z - seat.z) > 0.6, `${spot.id} near ${seat.id}`);
	}
	const ledge = CAT_SPOTS.find(s => s.id === 'window-ledge');
	const shelf = CAT_SPOTS.find(s => s.id === 'shelf-top');
	// 窓辺の台は奥の机より窓の側、本棚の上は人の頭より高い
	assert.ok(ledge.z < Math.min(...STUDY_SEATS.map(s => s.z)));
	assert.ok(shelf.y > 2);
});

test('from my desk the window reaches low enough to show the sea under the city, and the ledge stays in sight', async () => {
	const { STUDY_ROOM: R } = await import('../study-seats.js');
	const deg = (dy, dz) => Math.atan2(dy, dz) * 180 / Math.PI;
	// 窓の下の縁は目の高さから 5° 以上下（街の足もとより下まで窓が開いていて、その間に海が見える）
	const sillDown = deg(R.eye.y - R.sill, R.eye.z - R.windowZ);
	assert.ok(sillDown >= 5, `sill ${sillDown.toFixed(2)}°`);
	// 窓辺の台の手前の縁は、奥の机の天板の手前の縁より上に見える（猫の台が机に隠れない）
	const ledgeDown = deg(R.eye.y - R.sill, R.eye.z - (R.windowZ + R.ledgeDepth));
	const tableDown = deg(R.eye.y - R.deskY, R.eye.z - R.tableNear[1]);
	assert.ok(ledgeDown < tableDown, `ledge ${ledgeDown.toFixed(2)}° table ${tableDown.toFixed(2)}°`);
	// 窓辺の猫の場所は台の上
	assert.equal(CAT_SPOTS.find(s => s.id === 'window-ledge').y, R.sill);
});

test('the study sits right above the balcony, with room to pull a chair back at the far table', async () => {
	const { STUDY_ORIGIN, STUDY_ROOM } = await import('../study-seats.js');
	// バルコニーの天井（2.8m）と床の厚みの上。窓はバルコニーの前の縁（-2.2m）のあたり
	assert.ok(STUDY_ORIGIN.y >= 3.0, `floor ${STUDY_ORIGIN.y}`);
	assert.ok(Math.abs(STUDY_ORIGIN.z + STUDY_ROOM.windowZ - -2.2) < 0.15, `window ${STUDY_ORIGIN.z + STUDY_ROOM.windowZ}`);
	// 奥の机の人が椅子を引いても（背は座面の真ん中から 0.21m・引くのは 0.15m）、手前の机の奥の縁に届かない
	const z1 = STUDY_SEATS.find(s => s.table === 1).z;
	assert.ok(z1 + 0.21 + 0.15 < STUDY_ROOM.tableFar[0] - 0.05, `${z1} ${STUDY_ROOM.tableFar[0]}`);
	// 奥の机の奥の縁は、窓辺の台より手前
	assert.ok(STUDY_ROOM.tableFar[1] > STUDY_ROOM.windowZ + STUDY_ROOM.ledgeDepth, `${STUDY_ROOM.tableFar[1]}`);
});
