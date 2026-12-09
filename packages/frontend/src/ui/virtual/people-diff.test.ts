/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一緒にいる人の出入りの差分（diffPeople・applyPeopleDiff）を確かめる。
import { describe, expect, test } from 'vitest';
import { PresenceRoom } from './logic/presence.js';
import { applyPeopleDiff, diffPeople } from './people-diff.js';

type P = { id: string; muted: boolean };
const p = (id: string, muted = false): P => ({ id, muted });
const seatedOf = (...people: P[]) => new Map(people.map(x => [x.id, x.muted]));

describe('diffPeople', () => {
	test('a person present before and after is neither removed nor re-seated', () => {
		const d = diffPeople(seatedOf(p('a'), p('b')), [p('a'), p('b')]);
		expect(d).toEqual({ leave: [], mute: [], join: [] });
	});

	test('newcomers keep arrival order, and a repeated id counts once', () => {
		const d = diffPeople(seatedOf(p('a')), [p('c'), p('a'), p('b'), p('c')]);
		expect(d.join.map(x => x.id)).toEqual(['c', 'b']);
		expect(d.leave).toEqual([]);
	});

	test('a mute change on a present person is reported as a mute update', () => {
		const d = diffPeople(seatedOf(p('a'), p('b', true)), [p('a', true), p('b', false)]);
		expect(d.mute).toEqual([{ id: 'a', muted: true }, { id: 'b', muted: false }]);
		expect(d.leave).toEqual([]);
		expect(d.join).toEqual([]);
	});

	test('a person missing from the new list (e.g. suspended) is reported as leaving in the same call', () => {
		const d = diffPeople(seatedOf(p('a'), p('suspended'), p('b')), [p('a'), p('b'), p('c')]);
		expect(d.leave).toEqual(['suspended']);
		expect(d.join.map(x => x.id)).toEqual(['c']);
	});

	test('an empty list makes everyone leave', () => {
		expect(diffPeople(seatedOf(p('a'), p('b')), []).leave).toEqual(['a', 'b']);
	});
});

describe('applyPeopleDiff', () => {
	test('leavers are removed before newcomers are seated, so a newcomer can take the freed seat', () => {
		const room = new PresenceRoom({ seats: 3 });
		const seated = new Map<string, boolean>();
		const calls: string[] = [];
		const to = {
			leave(id: string) { calls.push(`leave:${id}`); room.leave(id); seated.delete(id); },
			mute(id: string, muted: boolean) { calls.push(`mute:${id}`); seated.set(id, muted); },
			join(x: P) {
				calls.push(`join:${x.id}`);
				if (room.join(x) != null) seated.set(x.id, x.muted);
			},
		};
		applyPeopleDiff(diffPeople(seated, [p('a'), p('b'), p('c')]), to);
		expect(room.members.map(m => m.user.id)).toEqual(['a', 'b', 'c']);
		calls.length = 0;
		// 満員のまま、b が帰って d が来る（b がミュートを替えた a より後ろの席にいても、d は b の席に座れる）
		applyPeopleDiff(diffPeople(seated, [p('a', true), p('c'), p('d')]), to);
		expect(calls).toEqual(['leave:b', 'mute:a', 'join:d']);
		expect(room.seatOf('d')).toBe(1);
		expect([...seated]).toEqual([['a', true], ['c', false], ['d', false]]);
	});
});
