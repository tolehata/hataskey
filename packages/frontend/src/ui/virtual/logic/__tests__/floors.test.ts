/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 階の決まり（設計 5.1・5.2・5.8・5.9）：名前・札・起動の字・読み上げ、入れるか、始める階

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { FLOORS, canEnter, startFloor, announceStart, announceArrive, failText, ROLE_LOST_TEXT } from '../floors.js';

test('floor names, labels and boot notes', () => {
	assert.equal(FLOORS[1].label, '1F ラウンジ');
	assert.equal(FLOORS[2].label, '2F 書斎');
	assert.equal(FLOORS[3].anchor, 'fire');
	assert.equal(FLOORS[1].name, 'ラウンジ');
	assert.equal(FLOORS[2].name, '書斎');
	assert.equal(FLOORS[1].bootNote, '火を起こしています…');
	assert.equal(FLOORS[2].bootNote, 'ランプを灯しています…');
	assert.equal(FLOORS[1].anchor, 'fire');
	assert.equal(FLOORS[2].anchor, 'study');
	assert.ok(Object.isFrozen(FLOORS) && Object.isFrozen(FLOORS[1]) && Object.isFrozen(FLOORS[2]));
});

test('only people with the role can enter 2F', () => {
	assert.equal(canEnter(1, { upperRole: false }), true);
	assert.equal(canEnter(2, { upperRole: false }), false);
	assert.equal(canEnter(2, { upperRole: true }), true);
	assert.equal(canEnter(3, { upperRole: true }), true);
	assert.equal(canEnter(3, { upperRole: false }), true);
	assert.equal(startFloor(3, { upperRole: false }), 3);
	assert.equal(announceArrive(3), '3F 屋上 HATARIAに着きました');
	assert.equal(canEnter(4, { upperRole: true }), false);
	assert.equal(canEnter('2', { upperRole: true }), false);
});

test('start on the saved floor, but on 1F without the role or with a broken value', () => {
	assert.equal(startFloor(2, { upperRole: true }), 2);
	assert.equal(startFloor(2, { upperRole: false }), 1);
	assert.equal(startFloor(1, { upperRole: true }), 1);
	for (const v of [7, '2', null, undefined, 1.5, NaN, {}]) assert.equal(startFloor(v, { upperRole: true }), 1);
});

test('announcements and messages', () => {
	assert.equal(announceStart(2), '2F 書斎へ移動しています');
	assert.equal(announceArrive(2), '2F 書斎に着きました');
	assert.equal(announceStart(1), '1F ラウンジへ移動しています');
	assert.equal(announceArrive(1), '1F ラウンジに着きました');
	assert.equal(failText(1, 2), '2F に上がれませんでした。もう一度お試しください');
	assert.equal(failText(2, 1), '1F に下りられませんでした。もう一度お試しください');
	assert.equal(ROLE_LOST_TEXT, 'ロールが外れたため、1F ラウンジに戻ります');
});
