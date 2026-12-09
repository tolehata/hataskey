/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの種類から本物の道筋への対応（pages.ts。設計 6.5.1）。
// 住所はアドレスバーに出す形（本物の HataGoes の外枠を開いたときの住所）で持ち、Hatask の板にはその住所が指すペインを描く。
import { describe, expect, test } from 'vitest';
import { PAGE_PATHS, appAddress, leaveAddress, pageKindOf, paneTarget, shellAddress } from './pages.js';

describe('PAGE_PATHS', () => {
	test('アプリの板の種類ごとの住所', () => {
		expect(PAGE_PATHS).toEqual({
			home: '/hatask',
			cal: '/hatask?tab=cal',
			todo: '/hatask?tab=todo',
			mood: '/hatask?tab=mood',
			meal: '/hatask?tab=meal',
			flowers: '/hatask?tab=garden',
			hatady: '/hatask?view=%2Fhatady',
			hatafeed: '/hatask?view=%2Fhatafeed',
			notifications: '/my/notifications',
		});
	});

	test('焚き火・書斎・タイムライン・お気に入りの住所はない', () => {
		for (const kind of ['fire', 'study', 'timeline', 'favorites', 'app']) expect(PAGE_PATHS[kind]).toBeUndefined();
	});
});

describe('paneTarget', () => {
	test('Hatask の種類は Hatask のペイン。ホームはペインの /hatask（本物の外枠のホームの小窓と同じ）', () => {
		expect(paneTarget('home')).toEqual({ app: 'hatask', path: '/hatask' });
		expect(paneTarget('cal')).toEqual({ app: 'hatask', path: '/hatask?tab=cal' });
		expect(paneTarget('todo')).toEqual({ app: 'hatask', path: '/hatask?tab=todo' });
		expect(paneTarget('mood')).toEqual({ app: 'hatask', path: '/hatask?tab=mood' });
		expect(paneTarget('meal')).toEqual({ app: 'hatask', path: '/hatask?tab=meal' });
		expect(paneTarget('flowers')).toEqual({ app: 'hatask', path: '/hatask?tab=garden' });
	});

	test('Hatady・HataFeed はそのアプリのペイン', () => {
		expect(paneTarget('hatady')).toEqual({ app: 'hatady', path: '/hatady' });
		expect(paneTarget('hatafeed')).toEqual({ app: 'hatafeed', path: '/hatafeed' });
	});

	test('通知は HataGoes のペインではない。住所のない種類も null', () => {
		expect(paneTarget('notifications')).toBeNull();
		expect(paneTarget('fire')).toBeNull();
		expect(paneTarget('timeline')).toBeNull();
	});
});

describe('appAddress', () => {
	test('ペインの中の道筋を、アドレスバーの住所に直す（PAGE_PATHS と同じ形）', () => {
		expect(appAddress('/hatask')).toBe(PAGE_PATHS.home);
		expect(appAddress('/hatask?tab=cal')).toBe(PAGE_PATHS.cal);
		expect(appAddress('/hatask?tab=garden')).toBe(PAGE_PATHS.flowers);
		expect(appAddress('/hatady')).toBe(PAGE_PATHS.hatady);
		expect(appAddress('/hatafeed')).toBe(PAGE_PATHS.hatafeed);
		expect(appAddress('/hatafeed/abc')).toBe('/hatask?view=%2Fhatafeed%2Fabc');
	});

	test('アプリの外の道筋はそのまま', () => {
		expect(appAddress('/@alice')).toBe('/@alice');
		expect(appAddress('/my/notifications')).toBe('/my/notifications');
	});
});

describe('shellAddress', () => {
	test('外枠の共通の画面（Apps・設定）の住所', () => {
		expect(shellAddress('apps')).toBe('/hatask?view=apps');
		expect(shellAddress('settings')).toBe('/hatask?view=settings');
	});
});

describe('leaveAddress', () => {
	const cal = { app: 'hatask' as const, path: '/hatask?tab=cal' };

	test('同じアプリの同じペインの中で移るなら null（板の中で移る）', () => {
		expect(leaveAddress('/hatask?tab=todo', cal)).toBeNull();
		expect(leaveAddress('/hatask', cal)).toBeNull();
		expect(leaveAddress('/hatady?tab=records', { app: 'hatady', path: '/hatady' })).toBeNull();
	});

	test('別のアプリ・同じアプリの別のペイン・アプリの外へは、アドレスバーの住所', () => {
		expect(leaveAddress('/hatady', cal)).toBe('/hatask?view=%2Fhatady');
		expect(leaveAddress('/hatask/emotion-analysis', cal)).toBe('/hatask?view=%2Fhatask%2Femotion-analysis');
		expect(leaveAddress('/@alice', cal)).toBe('/@alice');
	});
});

describe('pageKindOf', () => {
	test('アプリの板の住所なら、その種類（PAGE_PATHS の逆引き）', () => {
		for (const [kind, path] of Object.entries(PAGE_PATHS)) expect(pageKindOf(path)).toBe(kind);
	});

	test('ルーターの中の道筋（/hatagoes）・ペインの中の道筋・別の書き方でも、住所に直して引く', () => {
		expect(pageKindOf('/hatagoes')).toBe('home');
		expect(pageKindOf('/hatask?tab=home')).toBe('home');
		expect(pageKindOf('/hatagoes?view=%2Fhatady')).toBe('hatady');
		expect(pageKindOf('/hatady')).toBe('hatady');
		expect(pageKindOf('/hatafeed')).toBe('hatafeed');
	});

	test('板の住所でない道筋（中の 1 件・アプリの外・外枠の共通の画面）は null', () => {
		expect(pageKindOf('/hatask?tab=cal&hgKind=event&hgId=e1')).toBeNull();
		expect(pageKindOf('/hatafeed/abc')).toBeNull();
		expect(pageKindOf('/@alice')).toBeNull();
		expect(pageKindOf('/settings')).toBeNull();
		expect(pageKindOf('/hatask?view=apps')).toBeNull();
		expect(pageKindOf('/')).toBeNull();
	});
});
