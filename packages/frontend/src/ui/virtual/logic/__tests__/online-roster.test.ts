/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルから伸びる「一緒にいる人」の一覧の分け方（online-roster.js）。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rosterSections } from '../online-roster.js';

const me = { id: 'u-me', name: 'わたし' };
const mio = { id: 'u-mio', name: 'みお' };
const sora = { id: 'u-sora', name: 'そら' };
const haru = { id: 'u-haru', name: 'はる', place: 'other-fire' };
const ao = { id: 'u-ao', name: 'あお' };

test('the list has the people at this fire first, then everyone online', () => {
	const s = rosterSections({ atFire: [mio], online: [sora], me });
	assert.deepEqual(s.map(x => [x.id, x.title]), [['fire', 'この火を囲んでいる人'], ['online', 'オンライン']]);
});

test('I come first among the people at this fire', () => {
	const [fire] = rosterSections({ atFire: [mio, sora], online: [], me });
	assert.deepEqual(fire.rows.map(r => [r.person.id, r.place, r.isMe]), [['u-me', 'fire', true], ['u-mio', 'fire', false], ['u-sora', 'fire', false]]);
});

test('people at this fire are not listed again under online, and neither am I', () => {
	const [, online] = rosterSections({ atFire: [mio], online: [mio, me, sora], me });
	assert.deepEqual(online.rows.map(r => r.person.id), ['u-sora']);
});

test('online people are sorted by name and say where they are (Hataskey unless told)', () => {
	const [, online] = rosterSections({ atFire: [], online: [sora, haru, ao], me });
	assert.deepEqual(online.rows.map(r => [r.person.name, r.place, r.isMe]), [['あお', 'hataskey', false], ['そら', 'hataskey', false], ['はる', 'other-fire', false]]);
});

test('an empty online list still gives both sections', () => {
	const s = rosterSections({ atFire: [], online: [], me });
	assert.equal(s.length, 2);
	assert.deepEqual(s[0].rows.map(r => r.person.id), ['u-me']);
	assert.deepEqual(s[1].rows, []);
});

// ── 2F 書斎（フロアの設計 5.7）：いまいる階の人を出す ──
test('on 2F the roster shows the people in this reading room', () => {
	const s = rosterSections({ atFire: [mio], online: [sora], me, floor: 2 });
	assert.deepEqual(s.map(x => [x.id, x.title]), [['study', 'この閲覧室にいる人'], ['online', 'オンライン']]);
	assert.deepEqual(s[0].rows.map(r => [r.person.id, r.place, r.isMe]), [['u-me', 'study', true], ['u-mio', 'study', false]]);
	// オンラインの節はそのまま（名前順・自分とこの部屋の人を除く）
	assert.deepEqual(s[1].rows.map(r => [r.person.id, r.place]), [['u-sora', 'hataskey']]);
});

test('on 2F the people by the fire downstairs are shown in the 1F lounge', () => {
	const fireside = { id: 'u-taki', name: 'たき', place: 'lounge' };
	const [, online] = rosterSections({ atFire: [], online: [fireside, sora], me, floor: 2 });
	assert.deepEqual(online.rows.map(r => [r.person.id, r.place]), [['u-sora', 'hataskey'], ['u-taki', 'lounge']]);
});

test('without a floor the roster is the 1F one', () => {
	assert.deepEqual(rosterSections({ atFire: [mio], online: [sora], me }), rosterSections({ atFire: [mio], online: [sora], me, floor: 1 }));
	assert.equal(rosterSections({ atFire: [], online: [], me, floor: 7 })[0].id, 'fire');
});

test('the section titles come from outside when given, for the fire and the reading room alike', () => {
	const titles = { fire: 'Around the fire', study: 'In the reading room', online: 'Online' };
	assert.deepEqual(rosterSections({ atFire: [mio], online: [sora], me, titles }).map(x => x.title), ['Around the fire', 'Online']);
	assert.deepEqual(rosterSections({ atFire: [mio], online: [sora], me, floor: 2, titles }).map(x => x.title), ['In the reading room', 'Online']);
	assert.deepEqual(rosterSections({ atFire: [mio], online: [sora], me, floor: 2 }).map(x => x.title), ['この閲覧室にいる人', 'オンライン']);
});
