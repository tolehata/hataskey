/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { ROOM_CAPACITY, addMember, chooseRoom, removeMember } from '@/core/hata-ui-v/rooms.js';
import type { UiVRoom } from '@/core/hata-ui-v/rooms.js';

const noBlock = () => false;
const members = (n: number) => Array.from({ length: n }, (_, i) => `u${i}`);

test('picks the first room on the floor with space', () => {
	const rooms = [{ id: 'a', floor: 1, members: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'] }, { id: 'b', floor: 1, members: ['u8'] }] as UiVRoom[];
	expect(chooseRoom(rooms, 1, 'me', noBlock)).toEqual({ roomId: 'b' });
});
test('a full floor asks for a new room', () => {
	expect(chooseRoom([{ id: 'a', floor: 1, members: members(7) }], 1, 'me', noBlock)).toEqual({ roomId: null });
});
test('floor 2 room with 8 members still has space for a 9th', () => {
	expect(chooseRoom([{ id: 'a', floor: 2, members: members(8) }], 2, 'me', noBlock)).toEqual({ roomId: 'a' });
});
test('floor 2 room with 9 members is full', () => {
	expect(chooseRoom([{ id: 'a', floor: 2, members: members(9) }], 2, 'me', noBlock)).toEqual({ roomId: null });
});
test('floor 1 room with 6 members still has space for a 7th', () => {
	expect(chooseRoom([{ id: 'a', floor: 1, members: members(6) }], 1, 'me', noBlock)).toEqual({ roomId: 'a' });
});
test('floor 1 room with 7 members is full for an 8th', () => {
	expect(chooseRoom([{ id: 'a', floor: 1, members: members(7) }], 1, 'me', noBlock)).toEqual({ roomId: null });
});
test('skips a room with a blocked pair', () => {
	const rooms = [{ id: 'a', floor: 1, members: ['enemy'] }, { id: 'b', floor: 1, members: ['friend'] }] as UiVRoom[];
	expect(chooseRoom(rooms, 1, 'me', (x, y) => [x, y].includes('enemy') && [x, y].includes('me'))).toEqual({ roomId: 'b' });
});
test('never mixes floors', () => {
	expect(chooseRoom([{ id: 'a', floor: 2, members: [] }], 1, 'me', noBlock)).toEqual({ roomId: null });
});
test('addMember keeps arrival order and is idempotent', () => {
	const r = addMember(addMember({ id: 'a', floor: 1, members: ['x'] }, 'y'), 'x');
	expect(r.members).toEqual(['x', 'y']);
});
test('removeMember removes the user and keeps the others in arrival order', () => {
	const r = removeMember({ id: 'a', floor: 2, members: ['x', 'y', 'z'] }, 'y');
	expect(r.members).toEqual(['x', 'z']);
});
test('removeMember of an absent user returns an equal room', () => {
	const room: UiVRoom = { id: 'a', floor: 1, members: ['x', 'y'] };
	expect(removeMember(room, 'nobody')).toEqual(room);
});
test('addMember and removeMember do not mutate the input room', () => {
	const room: UiVRoom = { id: 'a', floor: 1, members: ['x'] };
	const added = addMember(room, 'y');
	const removed = removeMember(room, 'x');
	expect(room).toEqual({ id: 'a', floor: 1, members: ['x'] });
	expect(added).not.toBe(room);
	expect(removed).not.toBe(room);
	expect(added.members).not.toBe(room.members);
});
test('ROOM_CAPACITY is 7 on the 1F and rooftop, 9 in the study', () => {
	expect(ROOM_CAPACITY).toEqual({ 1: 7, 2: 9, 3: 7 });
});
