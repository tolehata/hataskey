/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// メニューの選択（時間・天気・音・浮かぶ通知・木の飾り）を端末ごとに保存する（仕様 7.1）

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { loadPrefs, savePrefs, DEFAULT_PREFS } from '../prefs.js';

const memoryStorage = () => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('with nothing saved, the clock, the seasons, sound on and floating notifications on', () => {
	assert.deepEqual(loadPrefs(memoryStorage()), DEFAULT_PREFS);
	assert.deepEqual(DEFAULT_PREFS, { time: { mode: 'clock', hour: 21 }, weather: null, sound: true, volume: 0.7, floating: true, roofTour: 'auto', olive: 'auto', localOnlyInfoHidden: false, capsuleTimeline: 'local', favorites: null, pages: null, hatakyu: true, floor: 3, pagesUpper: null });
});

test('choices survive a reload', () => {
	const s = memoryStorage();
	const p = { time: { mode: 'fixed', hour: 6.5 }, weather: 'snow', sound: true, volume: 0.3, floating: false, roofTour: 'manual', olive: 'off', localOnlyInfoHidden: false, capsuleTimeline: 'global', favorites: ['meal', 'todo'], pages: null, hatakyu: true, floor: 3, pagesUpper: null };
	savePrefs(s, p);
	assert.deepEqual(loadPrefs(s), p);
});

test('旧1FのHATARIAは屋上に移し、書斎と他の設定は維持する', () => {
	const s = memoryStorage();
	for (const [floor, loungeTheme, target] of [[1, 'hataria', 3], [2, 'hataria', 2], [1, 'unknown', 1], [3, 'campfire', 3]]) {
		s.setItem('campfire-mock:prefs', JSON.stringify({ floor, loungeTheme, volume: 0.3 }));
		const p = loadPrefs(s);
		assert.deepEqual(p, { ...DEFAULT_PREFS, floor: target, volume: 0.3 });
		savePrefs(s, p);
		assert.deepEqual(loadPrefs(s), p);
	}
});

test('the no-federation notice can be turned off and stays off', () => {
	const s = memoryStorage();
	savePrefs(s, { ...DEFAULT_PREFS, localOnlyInfoHidden: true });
	assert.equal(loadPrefs(s).localOnlyInfoHidden, true);
	s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, localOnlyInfoHidden: 'yes' }));
	assert.equal(loadPrefs(s).localOnlyInfoHidden, false);
});

test('sound someone turned off stays off', () => {
	const s = memoryStorage();
	savePrefs(s, { ...DEFAULT_PREFS, sound: false });
	assert.equal(loadPrefs(s).sound, false);
});

test('a broken or foreign value falls back field by field', () => {
	const s = memoryStorage();
	s.setItem('campfire-mock:prefs', JSON.stringify({ time: { mode: 'warp', hour: 99 }, weather: 'lava', sound: 'yes', volume: 4, floating: false, roofTour: 'unknown', olive: 'party' }));
	assert.deepEqual(loadPrefs(s), { ...DEFAULT_PREFS, floor: 1, floating: false });
	s.setItem('campfire-mock:prefs', '{not json');
	assert.deepEqual(loadPrefs(s), { ...DEFAULT_PREFS, floor: 1 });
});

test('unavailable storage falls back quietly', () => {
	const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
	assert.deepEqual(loadPrefs(throwing), { ...DEFAULT_PREFS, floor: 1 });
	assert.doesNotThrow(() => savePrefs(throwing, DEFAULT_PREFS));
});

test('the timeline flowing from the fire survives a reload; an unknown one falls back to local', () => {
	const s = memoryStorage();
	savePrefs(s, { ...DEFAULT_PREFS, capsuleTimeline: 'home' });
	assert.equal(loadPrefs(s).capsuleTimeline, 'home');
	s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, capsuleTimeline: 'lava' }));
	assert.equal(loadPrefs(s).capsuleTimeline, 'local');
});

test('favorites survive a reload', () => {
	const s = memoryStorage();
	savePrefs(s, { ...DEFAULT_PREFS, favorites: ['todo', 'meal'] });
	assert.deepEqual(loadPrefs(s).favorites, ['todo', 'meal']);
});

test('broken favorites fall back to null', () => {
	const s = memoryStorage();
	for (const bad of ['x', ['todo', 3], { 0: 'todo' }, Array.from({ length: 20 }, (_, i) => `c${i}`), ['x'.repeat(33)]]) {
		s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, favorites: bad }));
		assert.equal(loadPrefs(s).favorites, null, JSON.stringify(bad));
	}
	s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, favorites: [] }));
	assert.deepEqual(loadPrefs(s).favorites, []);
});

test('the page ring survives a reload', () => {
	const s = memoryStorage();
	const pages = [{ uid: 'fire', kind: 'fire' }, { uid: 'timeline-2', kind: 'timeline', tl: 'media' }, { uid: 'favorites', kind: 'favorites', cards: ['meal'] }];
	savePrefs(s, { ...DEFAULT_PREFS, pages });
	assert.deepEqual(loadPrefs(s).pages, pages);
});

test('a page ring that is not a list of entries falls back to null', () => {
	const s = memoryStorage();
	for (const bad of ['x', 3, {}, [1], [null], [{ uid: 3, kind: 'home' }], Array.from({ length: 33 }, () => ({ uid: 'home', kind: 'home' }))]) {
		s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, pages: bad }));
		assert.equal(loadPrefs(s).pages, null, JSON.stringify(bad).slice(0, 40));
	}
});

test('Hatakyu sits by the fire unless turned off, and stays off once turned off', () => {
	const s = memoryStorage();
	assert.equal(loadPrefs(s).hatakyu, true);
	savePrefs(s, { ...loadPrefs(s), hatakyu: false });
	assert.equal(loadPrefs(s).hatakyu, false);
	s.setItem('campfire-mock:prefs', JSON.stringify({ hatakyu: 'no' }));
	assert.equal(loadPrefs(s).hatakyu, true);
});

test('the floor is remembered as 1, 2 or 3, and broken values fall back to 1', () => {
	const s = memoryStorage();
	savePrefs(s, { ...DEFAULT_PREFS, floor: 2 });
	assert.equal(loadPrefs(s).floor, 2);
	for (const bad of [7, '2', null, 1.5, true]) {
		s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, floor: bad }));
		assert.equal(loadPrefs(s).floor, 1, `floor ${JSON.stringify(bad)}`);
	}
});

test('the 2F ring is saved apart from the 1F ring', () => {
	const s = memoryStorage();
	const upper = [{ uid: 'study', kind: 'study' }, { uid: 'todo', kind: 'todo' }];
	savePrefs(s, { ...DEFAULT_PREFS, pagesUpper: upper });
	assert.deepEqual(loadPrefs(s).pagesUpper, upper);
	assert.equal(loadPrefs(s).pages, null);
	// 1F の輪を変えても 2F の輪は変わらない
	savePrefs(s, { ...loadPrefs(s), pages: [{ uid: 'fire', kind: 'fire' }] });
	assert.deepEqual(loadPrefs(s).pagesUpper, upper);
	// 形の確かめは 1F の輪と同じ：壊れた値は null
	for (const bad of ['study', [{ uid: 1, kind: 'study' }], [null], { uid: 'study' }]) {
		s.setItem('campfire-mock:prefs', JSON.stringify({ ...DEFAULT_PREFS, pagesUpper: bad }));
		assert.equal(loadPrefs(s).pagesUpper, null, `pagesUpper ${JSON.stringify(bad)}`);
	}
});
