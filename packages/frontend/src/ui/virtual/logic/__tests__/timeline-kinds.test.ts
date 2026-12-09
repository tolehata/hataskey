/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// タイムラインのタブの種類（本物の pages/timeline.vue の並び・名前・絵）と、種類ごとの流れの速さ

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BASIC_TIMELINES, timelineTabs, isTimelineKey, timelineLabel, timelineIcon, chooserOf, chooserItems, paceOf, nextFreeTimeline } from '../timeline-kinds.js';
import { CAPSULE_PACE } from '../capsule-timeline.js';

test('the tabs follow the real timeline page: pinned lists, the six basics, the three choosers, then trending', () => {
	assert.deepEqual(timelineTabs().map(t => [t.key, t.chooser, t.label, t.icon]), [
		['list:camp', null, '焚き火仲間', 'star'],
		['home', null, 'ホーム', 'home'], ['local', null, 'ローカル', 'planet'], ['social', null, 'ソーシャル', 'universe'],
		['global', null, 'グローバル', 'whirl'], ['media', null, 'メディア', 'photo'], ['bubble', null, 'バブル', 'droplet'],
		[null, 'lists', 'リスト', 'list'], [null, 'antennas', 'アンテナ', 'antenna'], [null, 'channel', 'チャンネル', 'device-tv'],
		['trending', null, 'トレンド', 'flame'],
	]);
});

test('keys name a basic timeline, trending, or a list, antenna or channel that exists', () => {
	for (const k of ['home', 'bubble', 'trending', 'list:sea', 'antenna:night', 'channel:bonfire']) assert.equal(isTimelineKey(k), true, k);
	for (const k of ['mixed', 'list:nope', 'antenna:', 'channel', '', null, 3, 'list:camp:x']) assert.equal(isTimelineKey(k), false, String(k));
});

test('labels and icons come from the key; a chosen list lights the list chooser, a pinned one its own tab', () => {
	assert.equal(timelineLabel('list:sea'), '海と船'); assert.equal(timelineIcon('list:sea'), 'list');
	assert.equal(timelineIcon('list:camp'), 'star'); assert.equal(timelineLabel('antenna:fire'), '焚き火');
	assert.equal(timelineLabel('channel:bonfire'), '夜の焚き火部'); assert.equal(timelineIcon('channel:bonfire'), 'device-tv');
	assert.equal(chooserOf('list:sea'), 'lists'); assert.equal(chooserOf('list:camp'), null);
	assert.equal(chooserOf('antenna:night'), 'antennas'); assert.equal(chooserOf('channel:bonfire'), 'channel'); assert.equal(chooserOf('home'), null);
});

test('each chooser lists its items', () => {
	assert.deepEqual(chooserItems('lists'), [{ key: 'list:camp', label: '焚き火仲間' }, { key: 'list:sea', label: '海と船' }]);
	assert.deepEqual(chooserItems('antennas').map(i => i.key), ['antenna:fire', 'antenna:night']);
	assert.deepEqual(chooserItems('channel').map(i => i.key), ['channel:bonfire']);
});

test('each kind flows at its own pace; the four basics match the fire capsules', () => {
	for (const k of ['home', 'local', 'social', 'global']) assert.deepEqual(paceOf(k), { minMs: CAPSULE_PACE[k].minMs, maxMs: CAPSULE_PACE[k].maxMs });
	assert.deepEqual(paceOf('media'), { minMs: 3000, maxMs: 8000 });
	assert.deepEqual(paceOf('bubble'), { minMs: 1500, maxMs: 4500 });
	assert.deepEqual(paceOf('trending'), { minMs: 5000, maxMs: 12000 });
	assert.deepEqual(paceOf('list:sea'), { minMs: 3000, maxMs: 9000 });
	assert.deepEqual(paceOf('antenna:fire'), { minMs: 6000, maxMs: 15000 });
	assert.deepEqual(paceOf('channel:bonfire'), { minMs: 4000, maxMs: 10000 });
});

test('a new timeline page takes the first basic kind no other page shows', () => {
	assert.equal(nextFreeTimeline(['local']), 'home');
	assert.equal(nextFreeTimeline(['home', 'local']), 'social');
	assert.equal(nextFreeTimeline([...BASIC_TIMELINES]), 'home');
});
