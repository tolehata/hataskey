/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 項目の一覧と道筋は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null, iAmAdmin: false, iAmModerator: false }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/pages/timeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/_loading_.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/_error_.vue', () => ({ default: { render: () => null } }));

holder.prefer = await createPreferFixture().boot();
const { hubPageAt, hubPath, isHubPath, isNewSettingsPath, isPreviousSettingsPath, parseHubPath } = await import('./hub-route.js');
const { collectPlaces, settingCategories } = await import('@/settings/catalog.js');
const { Nirax } = await import('@/lib/nirax.js');
const { ROUTE_DEF } = await import('@/router.definition.js');
const { LEGACY_SETTINGS_PATHS, legacyHubPath } = await import('@/settings/legacy-paths.js');

describe('parseHubPath', () => {
	test.each([
		['/settings', { category: null, page: null, focus: null, panel: null }],
		['/settings/', { category: null, page: null, focus: null, panel: null }],
		['/settings/timeline', { category: 'timeline', page: null, focus: null, panel: null }],
		['/settings/timeline#top', { category: 'timeline', page: null, focus: null, panel: null }],
		['/settings/timeline/note', { category: 'timeline', page: 'note', focus: null, panel: null }],
		['/settings/timeline/note?focusSetting=gap', { category: 'timeline', page: 'note', focus: 'gap', panel: null }],
		['/settings?focusSetting=gap', { category: 'timeline', page: 'note', focus: 'gap', panel: null }],
		// 鍵の持ち主のページが、道筋より先
		['/settings/timeline/media?focusSetting=gap#x', { category: 'timeline', page: 'note', focus: 'gap', panel: null }],
		['/settings?focusSetting=__proto__', { category: null, page: null, focus: null, panel: null }],
		['/settings/timeline/note?focusSetting=nope', { category: 'timeline', page: 'note', focus: null, panel: null }],
		['/settings/timeline/nope', { category: 'timeline', page: 'timeline', focus: null, panel: null }],
		// ルーターと同じく、空の段は無いものとして読む
		['/settings//timeline', { category: 'timeline', page: null, focus: null, panel: null }],
		['/settings/timeline//note/', { category: 'timeline', page: 'note', focus: null, panel: null }],
		['//settings/timeline/note', { category: 'timeline', page: 'note', focus: null, panel: null }],
		['/settings/timeline/note?open=x', { category: 'timeline', page: 'note', focus: null, panel: 'x' }],
		['/settings/timeline/note?focusSetting=gap&open=x', { category: 'timeline', page: 'note', focus: 'gap', panel: null }],
		['/users/timeline', { category: null, page: null, focus: null, panel: null }],
		['/settings/nope/note', { category: null, page: null, focus: null, panel: null }],
		['/settings/__proto__', { category: null, page: null, focus: null, panel: null }],
	])('%s', (path, place) => {
		expect(parseHubPath(path)).toEqual(place);
	});
});

test('hubPath の道筋は、読み直すと同じ場所になる', () => {
	// /settings/timeline は以前の「タイムライン」（表示するタイムラインの並び）の道筋なので、先頭のページを付けて開く
	expect(hubPath('timeline')).toBe('/settings/timeline/timeline');
	expect(hubPath('look')).toBe('/settings/look');
	expect(hubPath('timeline', 'note')).toBe('/settings/timeline/note');
	expect(parseHubPath(hubPath('timeline', 'note'))).toEqual({ category: 'timeline', page: 'note', focus: null, panel: null });
});

test('カテゴリーの道筋は、以前の道筋と同じ名前にならない（以前の道筋として読み替えられない）', () => {
	for (const category of settingCategories) {
		const path = hubPath(category.id);
		expect(legacyHubPath(path), path).toBeNull();
		expect(LEGACY_SETTINGS_PATHS, path).not.toContain(path.slice('/settings/'.length));
		expect(parseHubPath(path).category, path).toBe(category.id);
	}
});

test.each([
	['/settings', true], ['/settings?x=1', true], ['/settings#x', true], ['/settings/timeline', true], ['//settings//timeline', true],
	['/', false], ['/settingsx', false], ['/admin/settings', false], ['/notes/settings', false],
])('isHubPath(%s) は %s', (path, expected) => {
	expect(isHubPath(path)).toBe(expected);
});

test('パネルの道筋も、読み直すと同じ場所になる', () => {
	expect(hubPath('timeline', 'note', 'a&b')).toBe('/settings/timeline/note?open=a%26b');
	expect(parseHubPath(hubPath('timeline', 'note', 'a&b'))).toEqual({ category: 'timeline', page: 'note', focus: null, panel: 'a&b' });
});

test.each([
	['/settings/external-account?service=concrnt', true], ['/settings/hataskey-ui-c', true], ['/settings/drive/cleaner', true], ['/settings?focusSetting=nope', true], ['/settings/drive?focusSetting=nope', true],
	['/settings', false], ['/settings?x=1', false], ['/settings/timeline', false], ['/settings/timeline/note', false], ['/settings?focusSetting=gap', false], ['/settings/drive?focusSetting=gap', false], ['/notes/drive', false],
])('isPreviousSettingsPath(%s) は %s', (path, expected) => {
	expect(isPreviousSettingsPath(path)).toBe(expected);
});

// 以前の画面を選んだ端末でも、新しい画面で開く道筋
test.each([
	['/settings', false],
	['/settings/', false],
	['/settings/look/theme', true],
	['/settings/look', true],
	// 以前の道筋と同じ名前のカテゴリー（連携アプリ・プライバシー・表示するタイムライン）は、以前の画面を選んだ端末では以前の画面で開く
	['/settings/apps', false],
	['/settings/privacy', false],
	['/settings/timeline', false],
	['/settings/timeline/timeline', true],
	['/settings/privacy/visibility', true],
	['/settings/apps/hatask?focusSetting=week', true],
	['/settings?focusSetting=gap', true],
	['/settings/deck', false],
	['/settings/profile', false],
	['/settings?focusSetting=settings.control.preference.collapseRenotes', false],
	['/timeline', false],
])('isNewSettingsPath(%s) は %s', (path, expected) => {
	expect(isNewSettingsPath(path)).toBe(expected);
});

test('2 つのページに出る項目の場所は、持ち主のページ', () => {
	const page = (path: string) => ({ path, label: path, icon: '', groups: [{ rows: [{ as: 'links' as const, items: [{ key: 'x', icon: '' }] }] }] });
	for (const paths of [['a/own', 'a/other'], ['a/other', 'a/own']]) {
		const places = collectPlaces([{ id: 'a', label: 'a', icon: '', hue: 0, pages: paths.map(page) }], new Map([['x', { page: 'a/own' }]]));
		expect(places.get('x')!.page.path).toBe('a/own');
	}
});

describe('道筋の定義', () => {
	const settings = ROUTE_DEF.find(route => route.path === '/settings')!;
	const children = (settings as unknown as { children: { path: string }[] }).children.map(child => child.path);
	const leaf = (fullPath: string) => {
		const router = new Nirax(ROUTE_DEF, fullPath, true, { render: () => null });
		return router.current.child!.route.path;
	};

	test('カテゴリーとページの道筋は、今ある道筋のどれよりあとに見る', () => {
		expect(children.slice(-3)).toEqual(['/:category', '/:category/:page', '/']);
		expect(leaf('/settings/timeline/note')).toBe('/:category/:page');
		expect(leaf('/settings/timeline')).toBe('/timeline');
		expect(leaf('/settings')).toBe('/');
		expect(leaf('/settings//timeline')).toBe('/timeline');
		expect(leaf('/settings/timeline//note/')).toBe('/:category/:page');
		// 2 つの段でできている今の道筋は、今の画面のまま
		for (const path of children.slice(0, -3).filter(p => /^\/[^/:]+\/[^/:]+$/.test(p))) expect(leaf(`/settings${path}`)).toBe(path);
	});

	test('どのカテゴリーの URL も開けて、先頭のページになる', () => {
		for (const { id, pages } of settingCategories) {
			expect(new Nirax(ROUTE_DEF, hubPath(id), true, { render: () => null }).current.route.path).toBe('/settings');
			expect(hubPageAt(hubPath(id))).toBe(pages[0]);
		}
		// まだ無いカテゴリーも、「見つかりません」にならない
		expect(leaf('/settings/mute')).toBe('/:category');
	});
});

describe('Hataskeyアプリ', () => {
	test('apps category has five pages in order', () => {
		const apps = settingCategories.find(c => c.id === 'apps')!;
		expect(apps.label).toBe('Hataskeyアプリ');
		expect(apps.pages.map(p => p.path)).toEqual(['apps/hatask', 'apps/hatady', 'apps/hatafeed', 'apps/quake', 'apps/mascot']);
		expect(apps.pages.every(p => p.origin === 'hataskey')).toBe(true);
		expect(apps.pages.map(p => p.app ?? null)).toEqual(['hatask', 'hatady', 'hatafeed', null, null]);
	});

	test('/settings/apps still reaches the connected apps', () => {
		expect(parseHubPath('/settings/apps')).toEqual({ category: 'link', page: 'api', focus: null, panel: 'appsList' });
		expect(isPreviousSettingsPath('/settings/apps')).toBe(false);
		expect(hubPath('apps')).toBe('/settings/apps/hatask');
		expect(parseHubPath('/settings/apps/quake')).toMatchObject({ category: 'apps', page: 'quake' });
	});
});

describe('アプリの設定の入口が向ける所', () => {
	test('every old section lands on a real setting', async () => {
		const { APP_SETTINGS_SECTIONS, appSettingsPath } = await import('@/utility/open-app-settings.js');
		for (const [app, sections] of Object.entries(APP_SETTINGS_SECTIONS)) {
			expect(parseHubPath(appSettingsPath(app as keyof typeof APP_SETTINGS_SECTIONS)), app).toMatchObject({ category: 'apps', page: app });
			for (const section of Object.keys(sections)) {
				const path = appSettingsPath(app as keyof typeof APP_SETTINGS_SECTIONS, section);
				const place = parseHubPath(path);
				// 項目の鍵なら、その項目に寄る。ページなら、そのページを開く
				const key = new URLSearchParams(path.split('?')[1]).get('focusSetting');
				expect([app, section, key == null ? place.page != null : place.focus]).toEqual([app, section, key ?? true]);
				expect([app, section, hubPageAt(path)?.path]).not.toContain(undefined);
			}
		}
	});
});

