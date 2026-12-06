/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色と Vue のあいだの知らせ（createEmitter）を確かめる。
import { describe, expect, test } from 'vitest';
import { createEmitter } from './world-events.js';

describe('createEmitter', () => {
	test('on returns an unsubscribe and emit reaches only live listeners', () => {
		const em = createEmitter<{ a: number }>();
		const seen: number[] = [];
		const off = em.on('a', v => seen.push(v));
		em.emit('a', 1); off(); em.emit('a', 2);
		expect(seen).toEqual([1]);
	});

	test('a listener that unsubscribes while being called does not stop the others', () => {
		const em = createEmitter<{ a: number }>();
		const seen: string[] = [];
		const offFirst = em.on('a', () => { seen.push('first'); offFirst(); });
		em.on('a', () => seen.push('second'));
		em.emit('a', 1);
		em.emit('a', 2);
		expect(seen).toEqual(['first', 'second', 'second']);
	});

	test('a throwing listener does not stop the others', () => {
		const em = createEmitter<{ a: number }>();
		const seen: number[] = [];
		const errors: unknown[] = [];
		const orig = console.error;
		console.error = (err: unknown) => { errors.push(err); };
		try {
			em.on('a', () => { throw new Error('boom'); });
			em.on('a', v => seen.push(v));
			em.emit('a', 7);
		} finally {
			console.error = orig;
		}
		expect(seen).toEqual([7]);
		expect(errors).toHaveLength(1);
	});

	test('clear drops every listener', () => {
		const em = createEmitter<{ a: number; b: string }>();
		const seen: unknown[] = [];
		em.on('a', v => seen.push(v));
		em.on('b', v => seen.push(v));
		em.clear();
		em.emit('a', 1);
		em.emit('b', 'x');
		expect(seen).toEqual([]);
	});
});
