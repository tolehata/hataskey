/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 待ちの列の入り口（createCapsuleIntake）を確かめる。待っている・出ている id は、ふつうの投稿も自分の投稿も入れない。
import { describe, expect, test } from 'vitest';
import { CapsuleQueue } from './logic/capsules.js';
import { createCapsuleIntake } from './capsule-intake.js';

type N = { id: string; own?: boolean };
const setup = ({ maxQueue = 20 } = {}) => {
	const queue = new CapsuleQueue({ minIntervalMs: 0, maxQueue, maxVisible: 99 });
	const shown = new Set<string>();
	const intake = createCapsuleIntake<N>(queue, { isShown: id => shown.has(id) });
	return { queue, shown, intake };
};

describe('createCapsuleIntake', () => {
	test('the same id is not enqueued twice while it waits', () => {
		const { queue, intake } = setup();
		expect(intake.push({ id: 'a' })).toBe(true);
		expect(intake.push({ id: 'a' })).toBe(false);
		expect(intake.pushOwn({ id: 'a', own: true })).toBe(false);
		expect(queue.size).toBe(1);
	});

	test('an own capsule is not enqueued twice, and blocks the same id from the normal line', () => {
		const { queue, intake } = setup();
		expect(intake.pushOwn({ id: 'mine', own: true })).toBe(true);
		expect(intake.pushOwn({ id: 'mine', own: true })).toBe(false);
		expect(intake.push({ id: 'mine' })).toBe(false);
		expect(queue.size).toBe(1);
	});

	test('an id that is currently shown is not enqueued (normal or own)', () => {
		const { queue, shown, intake } = setup();
		intake.push({ id: 'a' });
		const n = intake.next(0, 0);
		expect(n?.id).toBe('a');
		shown.add('a');
		expect(intake.push({ id: 'a' })).toBe(false);
		expect(intake.pushOwn({ id: 'a', own: true })).toBe(false);
		expect(queue.size).toBe(0);
		// 消えたあとは、また入れられる
		shown.delete('a');
		expect(intake.push({ id: 'a' })).toBe(true);
	});

	test('next hands out own capsules first and forgets the ids it hands out', () => {
		const { intake } = setup();
		intake.push({ id: 'a' });
		intake.pushOwn({ id: 'mine', own: true });
		expect(intake.next(0, 0)?.id).toBe('mine');
		expect(intake.has('mine')).toBe(false);
		expect(intake.has('a')).toBe(true);
		expect(intake.next(1, 0)?.id).toBe('a');
		expect(intake.has('a')).toBe(false);
	});

	test('clear forgets the waiting normal ids but keeps own ones', () => {
		const { queue, intake } = setup();
		intake.push({ id: 'a' });
		intake.pushOwn({ id: 'mine', own: true });
		intake.clear();
		expect(queue.size).toBe(1);
		expect(intake.has('a')).toBe(false);
		expect(intake.has('mine')).toBe(true);
		expect(intake.push({ id: 'a' })).toBe(true);
	});

	test('when the line overflows, the dropped oldest id may come again', () => {
		const { queue, intake } = setup({ maxQueue: 3 });
		for (const id of ['a', 'b', 'c', 'd']) intake.push({ id });
		expect(queue.size).toBe(3);
		expect(intake.has('a')).toBe(false);
		expect(intake.has('d')).toBe(true);
		expect(intake.push({ id: 'a' })).toBe(true);
		expect(intake.has('b')).toBe(false);
		expect(['c', 'd', 'a'].map(id => intake.next(0, 0)?.id)).toEqual(['c', 'd', 'a']);
	});
});
