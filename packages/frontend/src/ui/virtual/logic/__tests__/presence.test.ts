/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PresenceRoom, Throttle } from '../presence.js';

const u = id => ({ id, name: id });

test('people fill the seats in order, and a full fire turns the next one away', () => {
	const room = new PresenceRoom({ seats: 6 });
	const seats = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => room.join(u(id)));
	assert.deepEqual(seats, [0, 1, 2, 3, 4, 5]);
	assert.equal(room.join(u('g')), null);
	assert.equal(room.count, 7);
});

test('a freed seat goes to the next person, lowest seat first', () => {
	const room = new PresenceRoom({ seats: 6 });
	for (const id of ['a', 'b', 'c', 'd']) room.join(u(id));
	assert.equal(room.leave('b'), 1);
	assert.equal(room.leave('a'), 0);
	assert.equal(room.join(u('x')), 0);
	assert.equal(room.join(u('y')), 1);
});

test('joining twice keeps the same seat and does not count twice', () => {
	const room = new PresenceRoom({ seats: 6 });
	room.join(u('a'));
	assert.equal(room.join(u('a')), 0);
	assert.equal(room.count, 2);
	assert.equal(room.leave('nobody'), null);
});

test('an early room snapshot survives later avatar and mute updates without moving returning members', () => {
	const room = new PresenceRoom({ seats: 2 });
	const seats = room.seats;
	room.syncMembers([u('a'), u('b')]);
	assert.equal(room.seatOf('b'), 1);
	const image = {};
	room.syncMembers([{ ...u('b'), image, muted: true }, u('c'), u('extra')]);
	assert.equal(room.seats, seats);
	assert.equal(room.seatOf('a'), null);
	assert.equal(room.seatOf('c'), 0);
	assert.equal(room.seatOf('b'), 1);
	assert.equal(room.seats[1].image, image);
	assert.equal(room.seats[1].muted, true);
	assert.equal(room.seatOf('extra'), null);
	room.syncMembers([]);
	assert.deepEqual(seats, [null, null]);
});

test('the count always includes me', () => {
	assert.equal(new PresenceRoom({ seats: 6 }).count, 1);
});

test('throttle lets one through, then waits out the gap', () => {
	const t = new Throttle(3000);
	assert.equal(t.tryAt(1000), true);
	assert.equal(t.tryAt(3999), false);
	assert.equal(t.tryAt(4000), true);
	assert.equal(t.remainingAt(5000), 2000);
});
