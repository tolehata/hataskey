/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isEligible, detectGreeting, CapsuleQueue } from '../capsules.js';

const note = (over = {}) => ({
	id: 'n', user: { name: 'はた', username: 'hata', hue: 30 }, text: 'こんばんは', cw: null,
	renoteId: null, replyId: null, sensitiveImage: false, hasImage: false, reactions: {}, createdAt: 0, ...over,
});

test('a pure renote is not shown, a quote is', () => {
	assert.equal(isEligible(note({ renoteId: 'r', text: null }), []), false);
	assert.equal(isEligible(note({ renoteId: 'r', text: 'これいい' }), []), true);
});

test('replies are not shown', () => {
	assert.equal(isEligible(note({ replyId: 'p' }), []), false);
});

test('a muted word in the CW hides the note', () => {
	assert.equal(isEligible(note({ cw: '映画のネタバレ', text: '犯人は…' }), ['ネタバレ']), false);
	assert.equal(isEligible(note(), ['ネタバレ']), true);
});

test('detectGreeting finds morning and night greetings, last one wins', () => {
	assert.equal(detectGreeting('おはよう〜'), 'morning');
	assert.equal(detectGreeting('Good Night!'), 'night');
	assert.equal(detectGreeting('おはようございます、もう寝ます おやすみ'), 'night');
	assert.equal(detectGreeting('雨'), null);
	assert.equal(detectGreeting(null), null);
});

test('a burst of 50 notes keeps only the newest 20', () => {
	const q = new CapsuleQueue();
	for (let i = 0; i < 50; i++) q.push(note({ id: `n${i}` }));
	assert.equal(q.size, 20);
	const first = q.next(0, 0);
	assert.equal(first.id, 'n30');
});

test('capsules rise at most one every 3 seconds and at most 6 at once', () => {
	const q = new CapsuleQueue();
	for (let i = 0; i < 50; i++) q.push(note({ id: `n${i}` }));
	assert.ok(q.next(0, 0));
	assert.equal(q.next(1000, 1), null);
	assert.ok(q.next(3000, 1));
	assert.equal(q.next(6000, 6), null);
	assert.ok(q.next(6000, 5));
});

test('notes from muted people are not shown', () => {
	assert.equal(isEligible(note({ user: { name: 'よる', username: 'yoru', hue: 250 } }), [], ['yoru']), false);
	assert.equal(isEligible(note(), [], ['yoru']), true);
});

test('my own post jumps the queue and rises at once, even with 6 on screen', () => {
	const q = new CapsuleQueue();
	for (let i = 0; i < 5; i++) q.push(note({ id: `n${i}` }));
	assert.ok(q.next(0, 0));
	q.pushOwn(note({ id: 'mine' }));
	assert.equal(q.next(500, 6).id, 'mine');
	assert.equal(q.next(600, 5), null, 'others still wait 3 seconds');
});

test('my own post is never dropped by a flood of other notes', () => {
	const q = new CapsuleQueue();
	q.pushOwn(note({ id: 'mine' }));
	for (let i = 0; i < 50; i++) q.push(note({ id: `n${i}` }));
	assert.equal(q.size, 21);
	assert.equal(q.next(0, 0).id, 'mine');
});

test('switching the timeline empties the waiting line but keeps my own post', () => {
	const q = new CapsuleQueue();
	for (let i = 0; i < 5; i++) q.push(note({ id: `n${i}` }));
	q.pushOwn(note({ id: 'mine' }));
	q.clear();
	assert.equal(q.size, 1);
	assert.equal(q.next(0, 0).id, 'mine');
	assert.equal(q.next(10000, 0), null);
});

test('a new pace applies at once, and the first note of a new timeline may rise right away', () => {
	const q = new CapsuleQueue();
	q.push(note({ id: 'a' }));
	assert.equal(q.next(1000, 0).id, 'a');
	q.push(note({ id: 'b' }));
	q.minIntervalMs = 1500;
	assert.equal(q.next(2000, 0), null);
	assert.equal(q.next(2500, 0).id, 'b');
	q.push(note({ id: 'c' }));
	q.clear();
	q.push(note({ id: 'd' }));
	q.allowNow();
	assert.equal(q.next(2600, 0).id, 'd');
});
