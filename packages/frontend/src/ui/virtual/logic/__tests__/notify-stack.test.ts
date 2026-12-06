/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { NotifyStack, linkFor } from '../notify-stack.js';

const n = (id, type = 'reaction') => ({ id, type });

test('a new notification floats in and lights the bell', () => {
	const s = new NotifyStack();
	s.push(n('a'));
	assert.deepEqual(s.floating.map(x => x.id), ['a']);
	assert.equal(s.overflow, 0);
	assert.equal(s.unread, 1);
});

test('at most three float at once; the rest are bundled as "ほか N 件"', () => {
	const s = new NotifyStack();
	for (const id of ['a', 'b', 'c', 'd', 'e']) s.push(n(id));
	assert.deepEqual(s.floating.map(x => x.id), ['e', 'd', 'c']);
	assert.equal(s.overflow, 2);
	assert.equal(s.unread, 5);
});

test('each card fades into the bell after its time, newest last', () => {
	const s = new NotifyStack({ lifeMs: 6000 });
	s.push(n('a'));
	s.update(3000);
	s.push(n('b'));
	s.update(3000);
	assert.deepEqual(s.floating.map(x => x.id), ['b']);
	s.update(3000);
	assert.deepEqual(s.floating, []);
	assert.equal(s.overflow, 0);
	assert.equal(s.unread, 2);
});

test('opening the bell clears the unread count and lists everything, newest first', () => {
	const s = new NotifyStack();
	for (const id of ['a', 'b', 'c']) s.push(n(id));
	s.openBell();
	assert.equal(s.unread, 0);
	assert.deepEqual(s.all.map(x => x.id), ['c', 'b', 'a']);
});

test('tapping a floating card takes it off the stack', () => {
	const s = new NotifyStack();
	s.push(n('a'));
	s.push(n('b'));
	s.dismiss('b');
	assert.deepEqual(s.floating.map(x => x.id), ['a']);
});

test('with floating cards turned off, the bell still counts', () => {
	const s = new NotifyStack();
	s.floatingEnabled = false;
	s.push(n('a'));
	assert.deepEqual(s.floating, []);
	assert.equal(s.unread, 1);
});

test('each kind of notification opens in the right place', () => {
	for (const t of ['reaction', 'reply', 'quote', 'mention', 'renote']) assert.equal(linkFor({ type: t }), 'note');
	assert.equal(linkFor({ type: 'follow' }), 'profile');
	assert.equal(linkFor({ type: 'receiveFollowRequest' }), 'profile');
	assert.equal(linkFor({ type: 'hatask', page: 'todo' }), 'hatask');
	assert.equal(linkFor({ type: 'achievementEarned' }), 'screen');
});

test('tucking away sends the floating cards into the bell without marking them read', () => {
	const s = new NotifyStack();
	s.push(n('a'));
	s.push(n('b'));
	s.tuck();
	assert.deepEqual(s.floating, []);
	assert.equal(s.overflow, 0);
	assert.equal(s.unread, 2);
	assert.deepEqual(s.all.map(x => x.id), ['b', 'a']);
	// あとから来たものは、また浮かぶ
	s.push(n('c'));
	assert.deepEqual(s.floating.map(x => x.id), ['c']);
});

test('rows keep their unread dot after the bell is opened, until read one by one or all at once', () => {
	const s = new NotifyStack();
	s.push(n('a'));
	s.push(n('b'));
	s.push(n('c'));
	s.openBell();
	assert.equal(s.unread, 0);
	assert.deepEqual(['a', 'b', 'c'].map(id => s.isUnread(id)), [true, true, true]);
	s.markRead('b');
	assert.deepEqual(['a', 'b', 'c'].map(id => s.isUnread(id)), [true, false, true]);
	s.markAllRead();
	assert.deepEqual(['a', 'b', 'c'].map(id => s.isUnread(id)), [false, false, false]);
});

test('earlier notifications can be put in the bell without floating, newest first, counting only the unread ones', () => {
	const s = new NotifyStack();
	s.seed([{ ...n('old'), at: 1, unread: false }, { ...n('new'), at: 3, unread: true }, { ...n('mid'), at: 2, unread: true }]);
	assert.deepEqual(s.all.map(x => x.id), ['new', 'mid', 'old']);
	assert.equal(s.unread, 2);
	assert.equal(s.floating.length, 0);
	assert.deepEqual(['new', 'mid', 'old'].map(id => s.isUnread(id)), [true, true, false]);
});
