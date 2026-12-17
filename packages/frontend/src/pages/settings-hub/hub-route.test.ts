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
const { hubPath, isHubPath, parseHubPath } = await import('./hub-route.js');
const { Nirax } = await import('@/lib/nirax.js');
const { ROUTE_DEF } = await import('@/router.definition.js');

describe('parseHubPath', () => {
	test.each([
		['/settings', { category: null, page: null, focus: null }],
		['/settings/', { category: null, page: null, focus: null }],
		['/settings/timeline', { category: 'timeline', page: null, focus: null }],
		['/settings/timeline#top', { category: 'timeline', page: null, focus: null }],
		['/settings/timeline/note', { category: 'timeline', page: 'note', focus: null }],
		['/settings/timeline/note?focusSetting=gap', { category: 'timeline', page: 'note', focus: 'gap' }],
		['/settings?focusSetting=gap', { category: 'timeline', page: 'note', focus: 'gap' }],
		// 鍵の持ち主のページが、道筋より先
		['/settings/timeline/media?focusSetting=gap#x', { category: 'timeline', page: 'note', focus: 'gap' }],
		['/settings?focusSetting=__proto__', { category: null, page: null, focus: null }],
		['/settings/timeline/note?focusSetting=nope', { category: 'timeline', page: 'note', focus: null }],
		['/settings/timeline/nope', { category: 'timeline', page: 'timeline', focus: null }],
		// ルーターと同じく、空の段は無いものとして読む
		['/settings//timeline', { category: 'timeline', page: null, focus: null }],
		['/settings/timeline//note/', { category: 'timeline', page: 'note', focus: null }],
		['//settings/timeline/note', { category: 'timeline', page: 'note', focus: null }],
		['/users/timeline', { category: null, page: null, focus: null }],
		['/settings/nope/note', { category: null, page: null, focus: null }],
		['/settings/__proto__', { category: null, page: null, focus: null }],
	])('%s', (path, place) => {
		expect(parseHubPath(path)).toEqual(place);
	});
});

test('hubPath の道筋は、読み直すと同じ場所になる', () => {
	expect(hubPath('timeline')).toBe('/settings/timeline');
	expect(hubPath('timeline', 'note')).toBe('/settings/timeline/note');
	expect(parseHubPath(hubPath('timeline', 'note'))).toEqual({ category: 'timeline', page: 'note', focus: null });
});

test.each([
	['/settings', true], ['/settings?x=1', true], ['/settings#x', true], ['/settings/timeline', true], ['//settings//timeline', true],
	['/', false], ['/settingsx', false], ['/admin/settings', false], ['/notes/settings', false],
])('isHubPath(%s) は %s', (path, expected) => {
	expect(isHubPath(path)).toBe(expected);
});

describe('道筋の定義', () => {
	const settings = ROUTE_DEF.find(route => route.path === '/settings')!;
	const children = (settings as unknown as { children: { path: string }[] }).children.map(child => child.path);
	const leaf = (fullPath: string) => {
		const router = new Nirax(ROUTE_DEF, fullPath, true, { render: () => null });
		return router.current.child!.route.path;
	};

	test('カテゴリーとページの道筋は、今ある道筋のどれよりあとに見る', () => {
		expect(children.slice(-2)).toEqual(['/:category/:page', '/']);
		expect(leaf('/settings/timeline/note')).toBe('/:category/:page');
		expect(leaf('/settings/timeline')).toBe('/timeline');
		expect(leaf('/settings')).toBe('/');
		expect(leaf('/settings//timeline')).toBe('/timeline');
		expect(leaf('/settings/timeline//note/')).toBe('/:category/:page');
		// 2 つの段でできている今の道筋は、今の画面のまま
		for (const path of children.slice(0, -2).filter(p => /^\/[^/:]+\/[^/:]+$/.test(p))) expect(leaf(`/settings${path}`)).toBe(path);
	});
});
