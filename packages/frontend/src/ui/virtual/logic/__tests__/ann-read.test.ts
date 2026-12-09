/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { loadReadAnnouncements, saveReadAnnouncements } from '../ann-read.js';

// その場で作る保存の代わり
const memory = () => {
	const m = new Map();
	return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};
// 読むのも書くのも投げる保存（プライベートモードなど）
const throwing = () => ({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } });

test('read announcements survive a reload, and only known ids come back', () => {
	const s = memory(); saveReadAnnouncements(s, ['a1', 'a2']);
	assert.deepEqual([...loadReadAnnouncements(s, ['a1', 'a2', 'a3'])], ['a1', 'a2']);
	assert.deepEqual([...loadReadAnnouncements(s, ['a2'])], ['a2']);
});

test('broken saves give an empty set', () => {
	const s = memory();
	for (const bad of ['{oops', JSON.stringify({ a: 1 }), JSON.stringify([1, null]), 'null']) {
		s.setItem('campfire-mock:ann-read', bad);
		assert.equal(loadReadAnnouncements(s, ['a1']).size, 0, bad);
	}
});

test('storage that throws is survived', () => {
	assert.equal(loadReadAnnouncements(throwing(), ['a1']).size, 0);
	assert.doesNotThrow(() => saveReadAnnouncements(throwing(), ['a1']));
});
