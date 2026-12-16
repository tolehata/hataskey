/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { openSideMenuItem, readSideMenu, sideMenuWidgetRoute } from './side-menu.js';
import type { SideMenuButton, SideMenuGroup, SideMenuNode } from './side-menu.js';

// UI S の設定（サイドバーの並び・外部通知のつなぎ）と、「もっと！」の項目の定義（navbarItemDef）は、試しの値にする
const mocks = vi.hoisted(() => ({
	prefer: {} as Record<string, unknown>,
	navbar: {} as Record<string, { show?: boolean; to?: string; action?: (ev?: MouseEvent) => void }>,
	clearCache: vi.fn(),
	openUiSetup: vi.fn(),
}));
vi.mock('@/preferences.js', () => ({ prefer: { get s() { return mocks.prefer; } } }));
vi.mock('@/navbar.js', () => ({ get navbarItemDef() { return mocks.navbar; } }));
vi.mock('@/utility/clear-cache.js', () => ({ clearCache: mocks.clearCache }));
vi.mock('../open-ui-setup.js', () => ({ openUiSetup: mocks.openUiSetup }));

const SIDEBAR = [
	{ id: 'timeline', icon: 'ti ti-home', label: 'タイムライン', group: 'basic' },
	{ id: 'notifications', icon: 'ti ti-bell', label: '通知', group: 'basic' },
	{ id: 'externalNotifications', icon: 'ti ti-bell', label: '外部通知', group: 'basic' },
	{ id: 'drive', icon: 'ti ti-cloud', label: 'ドライブ', group: 'basic' },
	{ id: 'earthquake', icon: 'ti ti-activity', label: '地震・津波情報', group: 'hata' },
	{ id: 'more', icon: 'ti ti-dots', label: 'もっと', group: 'more' },
	{ id: 'reload', icon: 'ti ti-refresh', label: 'リロード', group: 'more' },
];

/** 保存の形（HataSideStudio の store。プロファイルの「拡大」の並びだけを書く） */
function store(profiles: Array<{ id: string; nodes: unknown[]; columns?: number }>, activeProfileId = profiles[0].id) {
	return JSON.stringify({
		version: 9,
		activeProfileId,
		profiles: profiles.map(p => ({ id: p.id, name: p.id, expanded: { nodes: p.nodes, columns: p.columns ?? 1 }, collapsed: { buttons: [] } })),
	});
}

const btn = (menuId: string, label: string, o: Record<string, unknown> = {}) => ({ type: 'button', id: `b-${menuId}`, menuId, icon: 'ti ti-point', label, ...o });
const group = (name: string, children: unknown[], o: Record<string, unknown> = {}) => ({ type: 'group', id: `g-${name}`, name, children, ...o });

/** 並びの中のボタンの menuId（グループの中も、出る順に） */
const menuIds = (nodes: SideMenuNode[]) => nodes.flatMap(n => (n.type === 'group' ? n.children : [n])).flatMap(n => (n.type === 'button' ? [n.menuId] : [`widget:${n.kind}`]));
const item = (menuId: string, targetId?: string): Pick<SideMenuButton, 'menuId' | 'targetId'> => ({ menuId, ...(targetId ? { targetId } : {}) });

beforeEach(() => {
	window.localStorage.clear();
	mocks.prefer = { 'simpleUi.sidebar': SIDEBAR, 'external.enabled': false, 'external.token': null };
	mocks.navbar = {
		notifications: { show: true, to: '/my/notifications' },
		drive: { show: true, to: '/my/drive' },
		clips: { show: true, to: '/my/clips' },
		qr: { show: true, action: vi.fn() },
		hidden: { show: false, to: '/hidden' },
	};
	mocks.clearCache.mockReset();
	mocks.openUiSetup.mockReset();
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe('左メニューの並び（本物の HataSideStudio の「拡大」の並び）', () => {
	test('保存がなければ、UI S の設定のサイドバーの並びから作った既定（続いた同じ種類のグループ・名前を出す・もっと！は並びの外）', () => {
		const p = readSideMenu();
		expect(p.columns).toBe(1);
		expect(p.nodes.map(n => (n.type === 'group' ? n.name : n.type))).toEqual(['基本機能', 'Hataskey独自', 'その他']);
		const basic = p.nodes[0] as SideMenuGroup;
		expect(basic.showName).toBe(true);
		// つないでいない外部通知は出さない（UI S の studioMenuItemAvailable）
		expect(menuIds(p.nodes)).toEqual(['timeline', 'notifications', 'drive', 'earthquake', 'hatabo', 'reload']);
		expect(basic.children[0]).toMatchObject({ type: 'button', menuId: 'timeline', icon: 'ti ti-home', label: 'タイムライン', shape: 'rounded', size: 'normal', showLabel: true });
	});

	test('UI S の hataSideStudioUiS を先に読み、なければ共通の hataSideStudio を読む', () => {
		window.localStorage.setItem('hataSideStudio', store([{ id: 'p', nodes: [btn('drive', 'ドライブ')] }]));
		window.localStorage.setItem('hataSideStudioUiS', store([{ id: 'p', nodes: [btn('timeline', 'タイムライン'), btn('notifications', '通知')] }]));
		expect(menuIds(readSideMenu().nodes)).toEqual(['timeline', 'notifications']);
		window.localStorage.removeItem('hataSideStudioUiS');
		expect(menuIds(readSideMenu().nodes)).toEqual(['drive']);
		// 読めない保存は次の保存へ
		window.localStorage.setItem('hataSideStudioUiS', '{');
		expect(menuIds(readSideMenu().nodes)).toEqual(['drive']);
	});

	test('有効なプロファイルの並び。列の数・グループの形（名前を出すか・列・石組み）とボタンの形をそのまま渡す', () => {
		window.localStorage.setItem('hataSideStudioUiS', store([
			{ id: 'a', nodes: [btn('drive', 'ドライブ')] },
			{ id: 'b', columns: 2, nodes: [
				group('基本機能', [btn('timeline', 'タイムライン', { shape: 'circle', size: 'small', showLabel: false })], { showName: false, columns: 3, masonry: true }),
				btn('earthquake', '地震・津波情報', { shape: 'pill', size: 'large' }),
			] },
		], 'b'));
		const p = readSideMenu();
		expect(p.columns).toBe(2);
		expect(p.nodes[0]).toMatchObject({ type: 'group', name: '基本機能', showName: false, columns: 3, masonry: true });
		expect((p.nodes[0] as SideMenuGroup).children[0]).toMatchObject({ menuId: 'timeline', shape: 'circle', size: 'small', showLabel: false });
		// 2 列のときの大きなボタンは、本物の保存の読み方どおり普通の大きさになる
		expect(p.nodes[1]).toMatchObject({ type: 'button', menuId: 'earthquake', shape: 'pill', size: 'normal' });
	});

	test('もっと！の項目は navbarItemDef の show が false なら出さない。外部通知はつないでいるときだけ', () => {
		window.localStorage.setItem('hataSideStudioUiS', store([{ id: 'p', nodes: [btn('notifications', '通知'), btn('clips', 'クリップ'), btn('hidden', '隠れ'), btn('externalNotifications', '外部通知')] }]));
		expect(menuIds(readSideMenu().nodes)).toEqual(['notifications', 'clips']);
		mocks.prefer = { ...mocks.prefer, 'external.enabled': true, 'external.token': 'tok' };
		expect(menuIds(readSideMenu().nodes)).toEqual(['notifications', 'clips', 'externalNotifications']);
	});

	test('名前は本物の表示名（決まった名前は言語ファイル、利用者が付けた名前はそのまま）。絵が ti ti-* でなければ ti ti-point', () => {
		window.localStorage.setItem('hataSideStudioUiS', store([{ id: 'p', nodes: [
			btn('timeline', 'タイムライン', { icon: 'ti ti-home' }),
			btn('drive', 'わたしの箱', { icon: 'ti ti-cloud' }),
			btn('earthquake', '地震・津波情報', { icon: 'hatask-app' }),
			{ type: 'widget', id: 'w1', kind: 'clock', label: '' },
		] }]));
		const nodes = readSideMenu().nodes;
		expect(nodes.map(n => (n.type === 'group' ? n.name : n.label))).toEqual(['タイムライン', 'わたしの箱', '地震・津波情報', '時計']);
		expect(nodes.map(n => (n.type === 'button' ? n.icon : null))).toEqual(['ti ti-home', 'ti ti-cloud', 'ti ti-point', null]);
		expect(nodes[3]).toMatchObject({ type: 'widget', kind: 'clock', shape: 'rounded', size: 'normal' });
	});

	test('中身のなくなったグループは出さない', () => {
		window.localStorage.setItem('hataSideStudioUiS', store([{ id: 'p', nodes: [group('g', [btn('hidden', '隠れ')]), btn('drive', 'ドライブ')] }]));
		expect(readSideMenu().nodes.map(n => n.type)).toEqual(['button']);
	});
});

describe('左メニューの項目を押したとき（本物の sidebarItemClick・studioItemClick と同じ行き先）', () => {
	test('本物の画面の道筋を openRoute で開く', () => {
		const open = vi.fn();
		const table: Array<[string, string]> = [
			['timeline', '/'], ['search', '/search'], ['notifications', '/my/notifications'], ['externalNotifications', '/my/external-notifications'],
			['chat', '/chat'], ['announcements', '/announcements'], ['drive', '/my/drive'], ['favorites', '/my/favorites'],
			['hatagoes', '/hatagoes'], ['hatask', '/hatask'], ['hatafeed', '/hatafeed'], ['hatady', '/hatady'], ['earthquake', '/earthquake'],
			['explore', '/explore'], ['followRequests', '/my/follow-requests'], ['channels', '/channels'], ['lists', '/my/lists'], ['antennas', '/my/antennas'],
		];
		for (const [id, path] of table) {
			open.mockClear();
			openSideMenuItem(item(id), undefined, open);
			expect(open, id).toHaveBeenCalledExactlyOnceWith(path);
		}
	});

	test('リスト・アンテナを指したボタンは、そのタイムラインを開き、最後に開いたものとして覚える', () => {
		const open = vi.fn();
		openSideMenuItem(item('lists', 'abc123'), undefined, open);
		expect(open).toHaveBeenLastCalledWith('/timeline/list/abc123');
		expect(window.localStorage.getItem('hatasabaLastListId')).toBe('abc123');
		openSideMenuItem(item('antennas', 'xyz789'), undefined, open);
		expect(open).toHaveBeenLastCalledWith('/timeline/antenna/xyz789');
		expect(window.localStorage.getItem('hatasabaLastAntennaId')).toBe('xyz789');
	});

	test('もっと！の項目は navbarItemDef の to を開くか action を呼ぶ（show が false なら何もしない）', () => {
		const open = vi.fn();
		const ev = new MouseEvent('click');
		openSideMenuItem(item('clips'), ev, open);
		expect(open).toHaveBeenCalledExactlyOnceWith('/my/clips');
		openSideMenuItem(item('qr'), ev, open);
		expect(mocks.navbar.qr.action).toHaveBeenCalledExactlyOnceWith(ev);
		openSideMenuItem(item('hidden'), ev, open);
		openSideMenuItem(item('unknown'), ev, open);
		expect(open).toHaveBeenCalledTimes(1);
	});

	test('UI の切り替え・リロード・キャッシュのクリアは本物と同じ処理', () => {
		const open = vi.fn();
		const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
		openSideMenuItem(item('uiSetup'), undefined, open);
		expect(mocks.openUiSetup).toHaveBeenCalledTimes(1);
		openSideMenuItem(item('reload'), undefined, open);
		expect(reload).toHaveBeenCalledTimes(1);
		openSideMenuItem(item('cacheClear'), undefined, open);
		expect(mocks.clearCache).toHaveBeenCalledTimes(1);
		expect(open).not.toHaveBeenCalled();
	});

	test('UI S の設定で外のリンクにした項目は、新しいタブで開く', () => {
		mocks.prefer = { ...mocks.prefer, 'simpleUi.sidebar': [...SIDEBAR, { id: 'myLink', icon: 'ti ti-link', label: 'リンク', external: true, url: 'https://example.test/' }] };
		const open = vi.fn();
		const win = vi.spyOn(window, 'open').mockImplementation(() => null);
		openSideMenuItem(item('myLink'), undefined, open);
		expect(win).toHaveBeenCalledExactlyOnceWith('https://example.test/', '_blank', 'noopener');
		expect(open).not.toHaveBeenCalled();
	});

	test('ウィジェットの札を押したときの行き先（本物の studioWidgetClick。ないものは null）', () => {
		expect(sideMenuWidgetRoute('flowers')).toBe('/hatask');
		expect(sideMenuWidgetRoute('notifications')).toBe('/my/notifications');
		expect(sideMenuWidgetRoute('announcements')).toBe('/announcements');
		expect(sideMenuWidgetRoute('clock')).toBeNull();
	});
});
