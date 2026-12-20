/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, test } from 'vitest';
import { getHatagoesOrigin, hatagoesAppForPath, hatagoesPageKey, hatagoesPaneKey, hatagoesAddress, hatagoesCurrentApp, hatagoesInternalPath, hatagoesTab, hatagoesUrl, isHatagoesCurrentScreen, isHataskHomePath, readHatagoesLocation, rememberHatagoesOrigin, withHatagoesTab } from './hatagoes-navigation.js';
import { getHatagoesScreen } from './hatagoes-catalog.js';

describe('HataGoes navigation', () => {
	test('selects the same screen through its filters, default tab and beta alias', () => {
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatady.records')!, '/hatady?hgScope=recent&tab=records&hgId=one')).toBe(true);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatady.home')!, '/hatady')).toBe(true);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatask.today')!, '/hatask?tab=home')).toBe(true);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatask.cal')!, '/hatask?notice=calendar')).toBe(true);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatafeed.beta')!, '/hatafeed?tab=beta')).toBe(true);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatady.records')!, '/hatady?tab=collection')).toBe(false);
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatady.settings')!, '/hatady')).toBe(false);
		// Recap は開く操作（action）なので、/hatask にいても「いまの画面」にはならない
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatask.recap')!, '/hatask')).toBe(false);
	});
	test('preserves legacy Hatask notification targets and explicit tab precedence', () => {
		expect(hatagoesTab('/hatask?notice=calendar')).toBe('cal');
		expect(hatagoesTab('/hatask?notice=mood')).toBe('mood');
		expect(hatagoesTab('/hatask?notice=todo')).toBe('todo');
		expect(hatagoesTab('/hatask?notice=calendar&tab=todo')).toBe('todo');
		expect(hatagoesTab('/hatask?notice=unknown')).toBeUndefined();
		expect(hatagoesTab('/hatady?notice=calendar')).toBeUndefined();
	});

	test('round trips a nested detail URL once, including encoded identifiers', () => {
		const path = '/hatask?tab=todo&hgKind=todo&hgId=a%2Fb%20c';
		expect(readHatagoesLocation(hatagoesUrl(path))).toEqual({ view: 'app', app: 'hatask', path });
		expect(readHatagoesLocation(hatagoesUrl(withHatagoesTab(path, 'mood')))).toMatchObject({ path: '/hatask?tab=mood' });
	});

	test('rejects external, escaped, and control-character destinations', () => {
		for (const path of ['https://example.com/hatask', '//example.com/hatask', '/hatask\\else', '/hatask\u0000', '/hatask/../../admin']) {
			expect(hatagoesAppForPath(path)).toBeNull();
			expect(readHatagoesLocation(hatagoesUrl(path))).toEqual({ view: 'home' });
		}
	});

	test('keeps one mounted data owner for tabs and details of each app', () => {
		expect(hatagoesPageKey('/hatask?tab=todo')).toBe(hatagoesPageKey('/hatask?tab=mood'));
		expect(hatagoesPageKey('/hatady?tab=records')).toBe(hatagoesPageKey('/hatady?tab=collection&hgId=book'));
		expect(hatagoesPageKey('/hatafeed')).toBe(hatagoesPageKey('/hatafeed/issue-1'));
		expect(hatagoesPageKey('/hatafeed/beta')).toBe(hatagoesPageKey('/hatafeed'));
		expect(hatagoesTab('/hatafeed/beta')).toBe('beta');
		expect(hatagoesPageKey('/hatask')).not.toBe(hatagoesPageKey('/hatady'));
		expect(hatagoesPaneKey('/hatask?tab=todo')).toBe(hatagoesPaneKey('/hatask?tab=mood'));
		expect(hatagoesPaneKey('/hatask/emotion-analysis')).not.toBe(hatagoesPaneKey('/hatask'));
	});

	test('does not embed retired HataIgo routes', () => {
		expect(hatagoesAppForPath('/hatabo')).toBeNull();
		expect(readHatagoesLocation(hatagoesUrl('/hatabo'))).toEqual({ view: 'home' });
		expect(hatagoesAppForPath('/hataigo')).toBeNull();
		expect(readHatagoesLocation(hatagoesUrl('/hataigo'))).toEqual({ view: 'home' });
		expect(readHatagoesLocation(hatagoesUrl('/hataigo/game-123'))).toEqual({ view: 'home' });
	});

	test('clears detail targets and returns Feed detail or beta routes to its tabbed root', () => {
		expect(withHatagoesTab('/hatask?tab=todo&hgKind=todo&hgId=123&other=keep', 'mood')).toBe('/hatask?tab=mood&other=keep');
		expect(withHatagoesTab('/hatafeed/issue-1?hgKind=issue&hgId=123', 'roadmap')).toBe('/hatafeed?tab=roadmap');
		expect(withHatagoesTab('/hatafeed/beta', 'issues')).toBe('/hatafeed?tab=issues');
	});

	// 2026-11-25 段階7：HataFeed の単独の画面はやめて、Hatask（シェル）の中で開く
	test('opens every HataFeed address inside the shell and reads it back', () => {
		for (const path of ['/hatafeed', '/hatafeed?tab=issues', '/hatafeed/abc123', '/hatafeed/n/147', '/hatafeed/beta', '/hatafeed?emojiRequestId=r1']) {
			const internal = hatagoesInternalPath(path);
			expect(internal).toBe(hatagoesUrl(path));
			expect(readHatagoesLocation(internal!)).toEqual({ view: 'app', app: 'hatafeed', path });
			// アドレスバーの住所から読み戻しても同じ場所
			const address = hatagoesAddress(internal!);
			expect(address).toBe(`/hatask?${new URLSearchParams({ view: path })}`);
			expect(readHatagoesLocation(hatagoesInternalPath(address)!)).toEqual({ view: 'app', app: 'hatafeed', path });
		}
		expect(hatagoesInternalPath('/hatafeed/abc#c1')).toBe(`${hatagoesUrl('/hatafeed/abc')}#c1`);
		// 廃止した入口・似た住所・設定の画面は対象にしない
		for (const path of ['/hatafeed/hatacording-ui', '/hatafeedx', '/settings/hatafeed', '/hatafeed/../admin']) expect(hatagoesInternalPath(path)).toBeNull();
	});

	// 2026-12-04：Hatady の単独の画面はやめて、Hatask（シェル）の中の Hatady で開く。タブ・通知・記録の指定はそのまま
	test('opens every Hatady address inside the shell and reads it back', () => {
		for (const path of ['/hatady', '/hatady?tab=records', '/hatady?tab=collection&hgKind=book&hgId=b1', '/hatady?notificationId=n1', '/hatady?tab=records&hgScope=recent']) {
			const internal = hatagoesInternalPath(path);
			expect(internal).toBe(hatagoesUrl(path));
			expect(readHatagoesLocation(internal!)).toEqual({ view: 'app', app: 'hatady', path });
			// アドレスバーの住所から読み戻しても同じ場所
			const address = hatagoesAddress(internal!);
			expect(address).toBe(`/hatask?${new URLSearchParams({ view: path })}`);
			expect(readHatagoesLocation(hatagoesInternalPath(address)!)).toEqual({ view: 'app', app: 'hatady', path });
		}
		expect(hatagoesInternalPath('/hatady?tab=records#top')).toBe(`${hatagoesUrl('/hatady?tab=records')}#top`);
		// 似た住所・ない下位の住所は対象にしない（今まで通り見つからない）
		for (const path of ['/hatadyx', '/hatady/abc', '/settings/hatady']) expect(hatagoesInternalPath(path)).toBeNull();
	});

	test('tells which app is open from either address', () => {
		expect(hatagoesCurrentApp(hatagoesUrl('/hatafeed?tab=issues'))).toBe('hatafeed');
		expect(hatagoesCurrentApp('/hatafeed/abc')).toBe('hatafeed');
		expect(hatagoesCurrentApp(hatagoesUrl('/hatady'))).toBe('hatady');
		expect(hatagoesCurrentApp('/hatagoes')).toBeNull();
		expect(hatagoesCurrentApp('/my/notifications')).toBeNull();
	});

	test('stores a safe exit origin per router', () => {
		const first = {};
		const second = {};
		rememberHatagoesOrigin(first, '/my/notifications', '/hatagoes');
		rememberHatagoesOrigin(first, '/hatagoes', '/hatagoes?view=search');
		rememberHatagoesOrigin(second, '//example.com', '/hatagoes');
		expect(getHatagoesOrigin(first)).toBe('/my/notifications');
		expect(getHatagoesOrigin(second)).toBe('/');
	});

	test('reads the unified /hatask address into the shell, keeping Hatask tabs and records intact', () => {
		expect(hatagoesInternalPath('/hatask')).toBe('/hatagoes');
		expect(hatagoesInternalPath('/hatask#top')).toBe('/hatagoes#top');
		expect(hatagoesInternalPath('/hatask?view=notifications')).toBe(hatagoesUrl('notifications'));
		expect(hatagoesInternalPath('/hatask?view=home')).toBe('/hatagoes');
		expect(hatagoesInternalPath(`/hatask?${new URLSearchParams({ view: '/hatady?tab=records' })}`)).toBe(hatagoesUrl('/hatady?tab=records'));
		expect(hatagoesInternalPath('/hatask?tab=garden')).toBe(hatagoesUrl('/hatask?tab=garden'));
		expect(readHatagoesLocation(hatagoesInternalPath('/hatask?tab=meal&meal=2') ?? '')).toEqual({ view: 'app', path: '/hatask?tab=meal&meal=2', app: 'hatask' });
		expect(readHatagoesLocation(hatagoesInternalPath('/hatask?notice=calendar') ?? '')).toEqual({ view: 'app', path: '/hatask?notice=calendar', app: 'hatask' });
		for (const path of ['/hatask/emotion-analysis', '/hatagoes', hatagoesUrl('/hatask'), '/hatasky', '/']) {
			expect(hatagoesInternalPath(path)).toBeNull();
		}
	});

	test('treats the Hatask today tab as the home, but keeps Hatask targets with other details as Hatask screens', () => {
		for (const path of ['/hatask', '/hatask?tab=home', '/hatask?from=hataskapps', '/hatask?tab=home&from=notice', '/hatask#top']) {
			expect(isHataskHomePath(path)).toBe(true);
			expect(readHatagoesLocation(hatagoesUrl(path))).toEqual({ view: 'home' });
		}
		for (const path of ['/hatask?tab=todo', '/hatask?notice=calendar', '/hatask?tab=home&action=settings', '/hatask?meal=2', '/hatask/emotion-analysis', '/hatady', '//hatask', 'https://example.com/hatask']) {
			expect(isHataskHomePath(path)).toBe(false);
		}
		expect(readHatagoesLocation(hatagoesUrl('/hatask?tab=home&action=settings'))).toEqual({ view: 'app', path: '/hatask?tab=home&action=settings', app: 'hatask' });
		expect(hatagoesInternalPath('/hatask?tab=home')).toBe('/hatagoes');
		expect(hatagoesInternalPath('/hatask?tab=home&from=notice#x')).toBe('/hatagoes#x');
	});

	test('shows every shell location as a /hatask address that reads back to the same place', () => {
		expect(hatagoesAddress('/hatagoes')).toBe('/hatask');
		expect(hatagoesAddress(hatagoesUrl('notifications'))).toBe('/hatask?view=notifications');
		expect(hatagoesAddress(hatagoesUrl('/hatask?tab=todo'))).toBe('/hatask?tab=todo');
		// 段階①b：Hatask の「きょう」はホームそのものなので、住所も /hatask にそろう
		expect(hatagoesAddress(hatagoesUrl('/hatask'))).toBe('/hatask');
		expect(hatagoesAddress(hatagoesUrl('/hatask?tab=home'))).toBe('/hatask');
		expect(isHatagoesCurrentScreen(getHatagoesScreen('hatask.today')!, '/hatask')).toBe(true);
		for (const path of ['/hatask/emotion-analysis', '/hatady', '/', '/hatask?tab=todo']) expect(hatagoesAddress(path)).toBe(path);
		const internals = ['/hatagoes', '/hatagoes#top', ...['home', 'apps', 'screens', 'search', 'notifications', 'settings', '/hatask?tab=todo', '/hatask?tab=todo&hgKind=todo&hgId=a%2Fb%20c', '/hatask?tab=todo#x', '/hatask?view=search', '/hatask/emotion-analysis?from=hataskapps', '/hatady?tab=records', '/hatafeed/beta', '/hata-side-studio'].map(hatagoesUrl)];
		for (const internal of internals) {
			const address = hatagoesAddress(internal);
			expect(address.split(/[?#]/u, 1)[0]).toBe('/hatask');
			expect(readHatagoesLocation(hatagoesInternalPath(address) ?? '')).toEqual(readHatagoesLocation(internal));
		}
	});
});
