/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { HATAGOES_HATASK_PIN_CANDIDATES } from './hatagoes-hatask-pins.js';
import { getHatagoesAppPinCandidates } from './hatagoes-app-pins.js';
import { DEFAULT_HATAGOES_PINS, getHatagoesCatalogGroup, getHatagoesScreen, HATAGOES_CATALOG, HATAGOES_PIN_LIMIT, isHatagoesVisibleScreen, normalizeHatagoesPins } from './hatagoes-catalog.js';

describe('HataGoes screen catalog', () => {
	test('has unique IDs and actual root paths for catalog destinations', () => {
		expect(new Set(HATAGOES_CATALOG.map(screen => screen.id)).size).toBe(HATAGOES_CATALOG.length);
		for (const screen of HATAGOES_CATALOG) {
			expect(screen.path).toMatch(/^\/(?!\/)/);
			expect(getHatagoesScreen(screen.id)).toBe(screen);
		}
		expect(getHatagoesScreen('hatagoes.home')).toBeUndefined();
	});

	test('uses five confirmed initial pins in order', () => {
		expect(HATAGOES_PIN_LIMIT).toBe(5);
		expect(normalizeHatagoesPins(undefined)).toEqual(DEFAULT_HATAGOES_PINS);
		expect(normalizeHatagoesPins(null)).toEqual(DEFAULT_HATAGOES_PINS);
		expect(DEFAULT_HATAGOES_PINS.every(id => getHatagoesScreen(id) !== undefined)).toBe(true);
	});

	test('keeps user order, drops duplicate and unknown IDs, and limits to five', () => {
		expect(normalizeHatagoesPins([
			'hatady.collection', 'unknown', 'hatady.collection', 42,
			'hatask.mood', 'hatafeed.issues', 'hatask.cal', 'hatask.todo', 'hatask.meal',
		])).toEqual(['hatady.collection', 'hatask.mood', 'hatafeed.issues', 'hatask.cal', 'hatask.todo']);
	});

	test('preserves an intentionally short or empty pin selection', () => {
		expect(normalizeHatagoesPins([])).toEqual([]);
		expect(normalizeHatagoesPins(['hatask.todo'])).toEqual(['hatask.todo']);
	});

	// 撤去した機能解説のピンが外れることは 機能紹介の撤去の試験で見る
	test('exposes the existing Hatask moderation destination', () => {
		expect(getHatagoesScreen('hatask.review')).toMatchObject({ label: 'Hatask モデレーション', path: '/hatask?tab=review', access: 'moderator' });
	});

	test('retains in-page tab identity when several entries share a route', () => {
		expect(getHatagoesScreen('hatady.records')).toMatchObject({ path: '/hatady', tab: 'records' });
		expect(getHatagoesScreen('hatady.collection')).toMatchObject({ path: '/hatady', tab: 'collection' });
		expect(getHatagoesScreen('hatafeed.issues')).toMatchObject({ path: '/hatafeed', tab: 'issues' });
		expect(getHatagoesScreen('hatask.hataigo')).toBeUndefined();
		expect(HATAGOES_CATALOG.filter(screen => 'standalone' in screen).map(screen => screen.id)).toEqual(['hatask.hatabo']);
		expect(getHatagoesScreen('hatask.hatabo')).toMatchObject({ label: 'HATabo', path: '/hatabo', access: 'canUseHatabo', standalone: true });
		expect(HATAGOES_CATALOG.some(screen => (screen.app as string) === 'hataigo')).toBe(false);
	});

	test('exposes existing peripheral tools and keeps retired games out', () => {
		for (const [id, path] of [
			['hatask.clicker', '/clicker'],
			['hatask.qr', '/qr'],
			['hatask.scratchpad', '/scratchpad'],
			['hatask.api-console', '/api-console'],
			['hatask.pages', '/pages'],
			['hatask.play', '/play'],
			['hatask.gallery', '/gallery'],
		]) expect(getHatagoesScreen(id)?.path).toBe(path);
		expect(HATAGOES_CATALOG.map(screen => screen.path)).not.toContain('/hanaawase');
		expect(HATAGOES_CATALOG.map(screen => screen.path)).not.toContain('/playground/cpp');
		for (const id of ['hatask.hataigo', 'hatask.card-maker', 'hatask.drawing-tool', 'hatask.stacking-game', 'hatask.whack-emoji', 'hatask.emoji-shoot', 'hatask.cpp-playground']) {
			expect(getHatagoesScreen(id)).toBeUndefined();
			// 廃止前に保存したピンは枠を消費せずに読み飛ばす
			expect(normalizeHatagoesPins([id, 'hatask.todo'])).toEqual(['hatask.todo']);
		}
		expect(getHatagoesScreen('hatask.hatakyu-tower')).toMatchObject({ label: 'つみつみハタキュ', icon: 'ti ti-stack-2', path: '/hatakyu-tower' });
		expect(getHatagoesScreen('hatask.settings')?.label).toBe('Hataskey 全体の設定');
		expect(getHatagoesScreen('hatask.support')?.label).toBe('支援情報');
		expect(getHatagoesScreen('hatask.emotion-analysis')?.icon).toBe('ti ti-scan');
	});

	test('groups legacy destinations by purpose while retaining their route identity', () => {
		for (const [id, group] of [
			['hatask.scratchpad', 'developer'], ['hatask.api-console', 'developer'],
			['hatask.reversi', 'games'], ['hatask.clicker', 'games'], ['hatask.bubble-game', 'games'], ['hatask.hatakyu-tower', 'games'],
			['hatask.play', 'contents'], ['hatask.gallery', 'contents'],
			['hatask.hatabo', 'hataskey'], ['hatask.side-studio', 'hataskey'], ['hatask.emotion-analysis', 'hataskey'], ['hatask.recipe', 'hatask'],
		] as const) expect(getHatagoesCatalogGroup(getHatagoesScreen(id)!)).toBe(group);
	});

	test('hides omitted and duplicate routes from HataGoes selectors without changing saved IDs', () => {
		const hidden = HATAGOES_CATALOG.filter(screen => !isHatagoesVisibleScreen(screen)).map(screen => screen.id);
		expect(hidden).toEqual([
			'hatafeed.settings', 'hatask.games', 'hatask.bubble-game',
			'hatask.reversi', 'hatask.hatakyu-tower', 'hatask.clicker', 'hatask.qr', 'hatask.scratchpad', 'hatask.api-console',
			'hatask.pages', 'hatask.play', 'hatask.gallery', 'hatask.settings', 'hatask.support-admin',
		]);
		expect(normalizeHatagoesPins(['hatask.reversi'])).toEqual(['hatask.reversi']);
		expect(normalizeHatagoesPins(['hatask.support-admin'])).toEqual(['hatask.support-admin']);
	});

	test('distinguishes app-owned modal actions from Hataskey settings routes', () => {
		expect(getHatagoesScreen('hatask.appearance')).toMatchObject({ app: 'hatask', path: '/hatask', action: 'settings' });
		expect(getHatagoesScreen('hatady.settings')).toMatchObject({ app: 'hatady', path: '/hatady', action: 'settings' });
		expect(getHatagoesScreen('hatafeed.display-settings')).toMatchObject({ app: 'hatafeed', path: '/hatafeed', action: 'settings' });
		expect(getHatagoesScreen('hatask.drawing-tool')).toBeUndefined();
		expect(getHatagoesScreen('hatask.whats-new')).toMatchObject({ path: '/hatask', action: 'whats-new' });
		expect(getHatagoesScreen('hatask.settings')).toMatchObject({ path: '/settings/hata-custom' });
		expect(getHatagoesScreen('hatask.settings')).not.toHaveProperty('action');
	});

	test('puts the Recap tile after the Hatask feature rows and before What\'s new, as a modal action with a NEW badge', () => {
		expect(getHatagoesScreen('hatask.recap')).toMatchObject({ app: 'hatask', label: 'Recap', icon: 'ti ti-player-play', path: '/hatask', action: 'recap', access: 'hataskRecap', badge: 'new' });
		const ids = HATAGOES_CATALOG.map(screen => screen.id) as string[];
		expect(ids.indexOf('hatask.recap')).toBe(ids.indexOf('hatask.whats-new') - 1);
		expect(ids.indexOf('hatask.recap')).toBeGreaterThan(ids.indexOf('hatask.appearance'));
		expect(getHatagoesCatalogGroup(getHatagoesScreen('hatask.recap')!)).toBe('hatask');
		expect(isHatagoesVisibleScreen(getHatagoesScreen('hatask.recap')!)).toBe(true);
	});

	// 入口は Apps の 2 つだけ。ピンの候補（ナビ・アプリ）には入れない（期間が過ぎるとタイルごと消えるため）
	test('keeps Recap out of the pin candidates', () => {
		expect(HATAGOES_HATASK_PIN_CANDIDATES).not.toContain('hatask.recap');
		expect(getHatagoesAppPinCandidates().map(screen => screen.id)).not.toContain('hatask.recap');
	});
});
