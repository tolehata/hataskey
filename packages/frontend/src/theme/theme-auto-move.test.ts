/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import JSON5 from 'json5';
import rosepineDawn from '@@/themes/l-apricot.json5';
import rosepineMoon from '@@/themes/d-rosepinemoon.json5';
import defaultLight from '@@/themes/l-cherrypick.json5';
import defaultDark from '@@/themes/d-cherrypick.json5';
import type { Theme } from '@/theme.js';

const state = vi.hoisted(() => ({
	enabled: true,
	publishedAt: null as string | null,
	me: { id: 'u1', createdAt: '2026-01-01T00:00:00.000Z' } as { id: string; createdAt: string } | null,
	instance: { defaultLightTheme: null as string | null, defaultDarkTheme: null as string | null },
	darkMode: false,
	registry: {} as Record<string, unknown>,
	registryCalls: [] as string[],
	failSetKey: null as string | null,
	failGetKey: null as string | null,
	failGetCode: 'NETWORK_ERROR',
	store: {
		themes: [] as Theme[],
		lightTheme: null as Theme | null,
		darkTheme: null as Theme | null,
		themeReadableFix: true,
	},
	commits: [] as string[],
	failCommitKey: null as string | null,
	cloudReady: Promise.resolve() as Promise<void>,
	failCloudReady: false,
	onBeforeWriteMarker: null as (() => void) | null,
	onBeforeCommit: null as (() => void) | null,
	themeMovedGetCount: 0,
	onSecondMarkerCheck: null as (() => void) | null,
}));

vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/instance.js', () => ({
	instance: state.instance,
	fetchInstance: vi.fn(async () => undefined),
}));
vi.mock('@/store.js', () => ({ store: { s: { get darkMode() { return state.darkMode; } } } }));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: state.store,
		retryCloudValues: () => {
			state.cloudReady = Promise.resolve();
			return state.cloudReady;
		},
		get cloudReady() { return state.failCloudReady ? Promise.reject(new Error('sync offline')) : state.cloudReady; },
		commit: (key: keyof typeof state.store, value: unknown) => {
			state.commits.push(key);
			if (state.onBeforeCommit && (key === 'lightTheme' || key === 'darkTheme')) {
				const fn = state.onBeforeCommit;
				state.onBeforeCommit = null;
				fn();
			}
			if (state.failCommitKey === key) throw new Error('commit failed');
			(state.store as Record<string, unknown>)[key] = value;
		},
	},
}));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: async (endpoint: string, params: { scope: string[]; key: string; value?: unknown }) => {
		const id = `${params.scope.join('/')}:${params.key}`;
		if (endpoint === 'i/registry/get') {
			state.registryCalls.push(`get ${id}`);
			if (id === 'client/hataskey:themeMoved') {
				state.themeMovedGetCount++;
				if (state.themeMovedGetCount === 3 && state.onSecondMarkerCheck) {
					const fn = state.onSecondMarkerCheck;
					state.onSecondMarkerCheck = null;
					fn();
				}
			}
			if (state.failGetKey === id) {
				throw Object.assign(new Error(state.failGetCode), { code: state.failGetCode });
			}
			if (!(id in state.registry)) {
				throw Object.assign(new Error('NO_SUCH_KEY'), { code: 'NO_SUCH_KEY' });
			}
			return state.registry[id];
		}
		if (endpoint === 'i/registry/set') {
			state.registryCalls.push(`set ${id}`);
			if (id === 'client/hataskey:themeMoved' && state.onBeforeWriteMarker) {
				const fn = state.onBeforeWriteMarker;
				state.onBeforeWriteMarker = null;
				fn();
			}
			if (state.failSetKey === id) throw new Error('set failed');
			state.registry[id] = params.value;
			return undefined;
		}
		throw new Error(`unexpected: ${endpoint}`);
	},
}));
vi.mock('./theme-move-version.js', () => ({
	get THEME_AUTO_MOVE_ENABLED() { return state.enabled; },
	get HATASKEY_THEME_PUBLISHED_AT() { return state.publishedAt; },
	THEME_AUTO_MOVE_VERSION: '14.3',
}));

const dawn = rosepineDawn as Theme;
const moon = rosepineMoon as Theme;
const custom = { id: 'custom-1', name: 'custom', author: 'x', base: 'dark', props: { accent: '#ff8800' } } as Theme;
const serverLight = { id: 'srv-light', name: 'srv-light', author: 'srv', base: 'light', props: { bg: '#faf4ed', panel: '#fffaf3', fg: '#575279', accent: '#907aa9' } } as Theme;

async function loadModules() {
	vi.resetModules();
	const autoMove = await import('./theme-auto-move.js');
	const moved = await import('./theme-moved.js');
	const hataTheme = await import('./hata-theme.js');
	return { ...autoMove, ...moved, ...hataTheme };
}

beforeEach(() => {
	window.localStorage.clear();
	window.history.replaceState({}, '', '/');
	state.enabled = true;
	state.publishedAt = null;
	state.me = { id: 'u1', createdAt: '2026-01-01T00:00:00.000Z' };
	state.instance.defaultLightTheme = null;
	state.instance.defaultDarkTheme = null;
	state.darkMode = false;
	state.registry = { 'client/hatagoes:look': { theme: 'koke', chosenAt: 'x' } };
	state.registryCalls = [];
	state.failSetKey = null;
	state.failGetKey = null;
	state.failGetCode = 'NETWORK_ERROR';
	state.store.themes = [custom];
	state.store.lightTheme = dawn;
	state.store.darkTheme = moon;
	state.store.themeReadableFix = true;
	state.commits = [];
	state.failCommitKey = null;
	state.cloudReady = Promise.resolve();
	state.failCloudReady = false;
	state.onBeforeWriteMarker = null;
	state.onBeforeCommit = null;
	state.themeMovedGetCount = 0;
	state.onSecondMarkerCheck = null;
});

describe('runStartupThemeFlow / runAutoThemeMove', () => {
	test('定数が false のときは通信も保存もしない', async () => {
		state.enabled = false;
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.registryCalls).toEqual([]);
		expect(state.commits).toEqual([]);
		expect(mod.themeMoved.value).toBe(false);
	});

	test('ライトとダークだけを変換し、追加したテーマの中身は 1 文字も変えない', async () => {
		const mod = await loadModules();
		const originalRef = state.store.themes;
		const originalSnapshot = JSON.stringify(state.store.themes);
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(mod.themeMoved.value).toBe(true);
		expect(mod.isAutoMoved.value).toBe(true);
		expect(state.store.themes).toBe(originalRef);
		expect(JSON.stringify(state.store.themes)).toBe(originalSnapshot);
		expect(state.commits.includes('themes')).toBe(false);
		expect(mod.isHataTheme(state.store.lightTheme!)).toBe(true);
		expect(mod.isHataTheme(state.store.darkTheme!)).toBe(true);
		expect(state.store.lightTheme!.id).toBe(`moved-${dawn.id}`);
		expect(state.store.darkTheme!.id).toBe(`moved-${moon.id}`);
		expect(state.registry['client/hataskey:themeMoved']).toMatchObject({ version: 1, auto: true });
		expect(state.registry['client/hataskey:themeBeforeMove']).toMatchObject({ version: 1, lightTheme: dawn, darkTheme: moon, themes: [custom] });
	});

	test('既定のテーマのまま（null）の人は組み込み既定を変換する', async () => {
		state.store.lightTheme = null;
		state.store.darkTheme = null;
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(mod.isAutoMoved.value).toBe(true);
		expect(mod.isHataTheme(state.store.lightTheme!)).toBe(true);
		expect(mod.isHataTheme(state.store.darkTheme!)).toBe(true);
		expect(state.store.lightTheme!.id).toBe(`moved-${(defaultLight as Theme).id}`);
		expect(state.store.darkTheme!.id).toBe(`moved-${(defaultDark as Theme).id}`);
	});

	test('サーバーの既定がある人は fetchInstanceMetaPromise 完了後にサーバー既定を変換する', async () => {
		state.store.lightTheme = null;
		state.store.darkTheme = null;
		let resolveMeta!: () => void;
		const metaPromise = new Promise<void>(resolve => { resolveMeta = resolve; });
		const mod = await loadModules();
		const flow = mod.runStartupThemeFlow({ fetchInstanceMetaPromise: metaPromise, applyThemeNow: vi.fn(), isSafeMode: false });

		await Promise.resolve();
		expect(state.commits).toEqual([]);
		state.instance.defaultLightTheme = JSON5.stringify(serverLight);
		resolveMeta();
		await flow;

		expect(state.store.lightTheme!.id).toBe('moved-srv-light');
		expect(state.store.darkTheme!.id).toBe(`moved-${(defaultDark as Theme).id}`);
	});

	test('prefer.cloudReady が失敗したら誤ロックも自動統合もしない', async () => {
		state.publishedAt = '2025-01-01T00:00:00.000Z';
		state.store.lightTheme = null;
		state.store.darkTheme = null;
		state.failCloudReady = true;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(mod.themeMoved.value).toBe(false);
		expect(mod.themeAutoMoveFailed.value).toBe(true);
		expect(state.commits).toEqual([]);
		expect(state.registry['client/hataskey:themeMoved']).toBeUndefined();
		warn.mockRestore();
	});

	test('失敗した同期を再取得してから再試行する', async () => {
		const mod = await loadModules();
		state.cloudReady = Promise.reject(new Error('offline'));
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(mod.themeAutoMoveFailed.value).toBe(true);
		expect(await mod.retryAutoThemeMove()).toBe(true);
	});

	test('保存の途中に引き継ぎ画面を開いたら、印を付けずに戻す', async () => {
		const mod = await loadModules();
		state.onBeforeCommit = () => { mod.themeMoveWizardOpen.value = true; };
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(mod.themeMoved.value).toBe(false);
		expect(state.store.lightTheme).toBe(dawn);
		expect(state.store.darkTheme).toBe(moon);
		expect(state.registry['client/hataskey:themeMoveClaim']).toBeNull();
	});

	test('保存途中の失敗と印書き込みの失敗では元に戻し、次の起動でやり直す', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		state.failCommitKey = 'darkTheme';
		const mod1 = await loadModules();
		await mod1.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(mod1.themeMoved.value).toBe(false);
		expect(mod1.themeAutoMoveFailed.value).toBe(true);
		expect(state.store.lightTheme).toBe(dawn);
		expect(state.store.darkTheme).toBe(moon);
		expect(state.registry['client/hataskey:themeMoved']).toBeUndefined();

		state.failCommitKey = null;
		state.failSetKey = 'client/hataskey:themeMoved';
		await mod1.retryAutoThemeMove();
		expect(mod1.themeMoved.value).toBe(false);
		expect(mod1.themeAutoMoveFailed.value).toBe(true);
		expect(state.store.lightTheme).toBe(dawn);
		expect(state.store.darkTheme).toBe(moon);

		state.failSetKey = null;
		expect(await mod1.retryAutoThemeMove()).toBe(true);
		expect(mod1.isAutoMoved.value).toBe(true);
		expect(mod1.themeAutoMoveFailed.value).toBe(false);
		warn.mockRestore();
	});

	test('通信できない起動（get 失敗・meta 失敗・壊れた値）では自動統合しない', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		state.failGetKey = 'client/hataskey:themeMoved';
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(mod.themeMoved.value).toBe(false);
		expect(state.commits).toEqual([]);

		state.failGetKey = null;
		state.registry['client/hataskey:themeMoved'] = { version: 9 };
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(mod.themeMoved.value).toBe(false);
		expect(state.commits).toEqual([]);

		delete state.registry['client/hataskey:themeMoved'];
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.reject(new Error('meta offline')), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(mod.themeMoved.value).toBe(false);
		expect(mod.themeAutoMoveFailed.value).toBe(true);
		expect(state.commits).toEqual([]);
		// retryAutoThemeMove は reject 済みの Promise を使わず fetchInstance() をやり直す
		expect(await mod.retryAutoThemeMove()).toBe(true);
		expect(mod.isAutoMoved.value).toBe(true);
		expect(mod.themeAutoMoveFailed.value).toBe(false);
		warn.mockRestore();
	});

	test('すでに引き継いだ人には何も起きない', async () => {
		state.registry['client/hataskey:themeMoved'] = { version: 1, at: '2026-12-19T00:00:00.000Z' };
		const apply = vi.fn();
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: apply, isSafeMode: false });

		expect(apply).toHaveBeenCalledTimes(1);
		expect(mod.themeMoved.value).toBe(true);
		expect(mod.isAutoMoved.value).toBe(false);
		expect(state.commits).toEqual([]);
		expect(state.registryCalls.some(c => c.startsWith('set '))).toBe(false);
	});

	test('新しいアカウントは書き込みに成功しても失敗しても自動統合しない', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		state.publishedAt = '2025-12-01T00:00:00.000Z';
		state.store.lightTheme = null;
		state.store.darkTheme = null;
		state.failSetKey = 'client/hataskey:themeMoved';
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(state.commits).toEqual([]);
		expect(mod.themeMoved.value).toBe(false);

		state.failSetKey = null;
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.commits).toEqual([]);
		expect(mod.themeMoved.value).toBe(true);
		expect(mod.isAutoMoved.value).toBe(false);
		warn.mockRestore();
	});

	test('印の確認中に選び直した側は巻き戻さない', async () => {
		const mod = await loadModules();
		const selected = { ...state.store.lightTheme!, id: 'new-choice' };
		state.onSecondMarkerCheck = () => { state.store.lightTheme = selected; };
		const dark = state.store.darkTheme;
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.store.lightTheme).toBe(selected);
		expect(state.store.darkTheme).toBe(dark);
		expect(state.registry['client/hataskey:themeMoved']).toBeUndefined();
	});

	test('2 端末同時起動：既存の themeBeforeMove を上書きせず、印書き込み直前の他端末印を保つ', async () => {
		const existingBackup = { version: 1, at: 'other-device', lightTheme: null, darkTheme: null, themes: [], look: null };
		state.registry['client/hataskey:themeBeforeMove'] = existingBackup;
		const otherMarker = { version: 1, at: 'other-device' };
		state.onSecondMarkerCheck = () => {
			state.registry['client/hataskey:themeMoved'] = otherMarker;
		};
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });

		expect(state.registry['client/hataskey:themeBeforeMove']).toBe(existingBackup);
		expect(state.registry['client/hataskey:themeMoved']).toEqual(otherMarker);
		expect(mod.isAutoMoved.value).toBe(false);
		// 他端末の印を見つけたときは古い未変換テーマでクラウド上書きしない
		expect(state.commits.filter(k => k === 'lightTheme')).toHaveLength(1);
		// writeBackup より先に再確認（get themeMoved）が走る
		const firstWriteBackup = state.registryCalls.indexOf('get client/hataskey:themeBeforeMove');
		expect(firstWriteBackup).toBeGreaterThan(state.registryCalls.indexOf('get client/hataskey:themeMoved'));
	});

	test('非ログイン・セーフモード・ウィザード起動中は動かさない', async () => {
		const mod = await loadModules();
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: true });
		expect(state.registryCalls).toEqual([]);

		state.me = null;
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.registryCalls).toEqual([]);

		state.me = { id: 'u1', createdAt: '2026-01-01T00:00:00.000Z' };
		mod.themeMoveWizardOpen.value = true;
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.commits).toEqual([]);

		mod.themeMoveWizardOpen.value = false;
		window.history.replaceState({}, '', '/settings/look/theme?open=themeMove');
		await mod.runStartupThemeFlow({ fetchInstanceMetaPromise: Promise.resolve(), applyThemeNow: vi.fn(), isSafeMode: false });
		expect(state.commits).toEqual([]);
	});
});
