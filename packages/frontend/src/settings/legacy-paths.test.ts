/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 項目の一覧と道筋は本物を使い、外に出る物だけを代役にする（hub-route.test.ts と同じ）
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

const { LEGACY_SETTINGS_PATHS, legacyHubPath, themeEditorTarget } = await import('./legacy-paths.js');
const { parseHubPath } = await import('@/pages/settings-hub/hub-route.js');
const { pageOf, settingCategories, settingDefs } = await import('./catalog.js');
const { ROUTE_DEF } = await import('@/router.definition.js');

test('以前の設定の入口と子ページもログインを必要とし、通常のリンクの変換には含めない', async () => {
	const { Nirax } = await import('@/lib/nirax.js');
	const router = new Nirax(ROUTE_DEF, '/old/settings', true, { render: () => null });
	for (const path of ['/old/settings', '/old/settings/profile?tab=edit#icon']) {
		const resolved = router.resolve(path);
		expect(resolved?.route.path).toBe('/old/settings');
		expect(resolved?.route.loginRequired).toBe(true);
		expect(legacyHubPath(path)).toBeNull();
	}
	expect(router.resolve('/old/settings/profile')?.child?.route.name).toBe('profile');
	expect(router.resolve('/settings/profile')?.route.path).toBe('/settings');
	router.pushByPath('/old/settings/concrnt');
	expect(router.getCurrentFullPath()).toBe('/old/settings/external-account?service=concrnt');
	expect(router.current.child?.props.get('service')).toBe('concrnt');
	router.pushByPath('/settings/concrnt');
	expect(router.getCurrentFullPath()).toBe('/settings/external-account?service=concrnt');
});

/** 行き先が新しい画面で読めて、示す項目・開く項目がある */
function expectReadable(target: string): void {
	const place = parseHubPath(target);
	const query = new URLSearchParams(target.split('?')[1]);
	if (target.split('?')[0] !== '/settings') {
		expect(place.category, target).not.toBeNull();
		const category = settingCategories.find(c => c.id === place.category)!;
		if (place.page != null) expect(pageOf(`${category.id}/${place.page}`), target).toBeDefined();
	}
	const focus = query.get('focusSetting');
	if (focus != null) expect(settingDefs.has(focus), target).toBe(true);
	const open = query.get('open');
	if (open != null) {
		const def = settingDefs.get(open);
		expect(def?.kind, target).toBe('nav');
		expect(def?.panel, target).not.toBeUndefined();
	}
}

describe('以前の道筋の表', () => {
	test('every child route of /settings is in the table', () => {
		const settings = ROUTE_DEF.find(route => route.path === '/settings')!;
		const children = (settings.children ?? [])
			.map(route => route.path)
			.filter(path => !['/:category', '/:category/:page', '/'].includes(path))
			.map(path => path.slice(1));
		expect([...children].sort()).toEqual([...LEGACY_SETTINGS_PATHS].sort());
	});

	test.each([
		['/settings/profile', '/settings/account/profile'],
		['/settings/note-charm', '/settings/account/hata?open=noteCharm'],
		['/settings/avatar-decoration', '/settings/account/profile?open=avatarDecoration'],
		['/settings/emoji-palette', '/settings/reaction/picker?open=palettes'],
		['/settings/drive', '/settings/data/drive'],
		['/settings/drive/cleaner', '/settings/data/drive?open=driveClean'],
		['/settings/notifications', '/settings/notify/receive'],
		['/settings/email', '/settings/account/security?open=email'],
		['/settings/security', '/settings/account/security'],
		['/settings/theme/install', '/settings/look/theme?open=themeInstall'],
		['/settings/theme/manage', '/settings/look/theme?open=themeManage'],
		['/settings/theme', '/settings/look/theme'],
		['/settings/navbar', '/settings/ui/nav?open=navMenu'],
		['/settings/statusbar', '/settings/ui/each?open=statusbar'],
		['/settings/sounds', '/settings/notify/sound'],
		['/settings/plugin/install', '/settings/link/ext?open=plugins'],
		['/settings/plugin', '/settings/link/ext?open=plugins'],
		['/settings/account-data', '/settings/data/export'],
		['/settings/mute-block', '/settings/mute/words'],
		['/settings/connect', '/settings/link/api'],
		['/settings/webhook/edit/9abc', '/settings/link/api?open=webhook'],
		['/settings/webhook/new', '/settings/link/api?open=webhook'],
		['/settings/deck', '/settings/ui/each?focusSetting=dkAlign'],
		['/settings/custom-css', '/settings/look/text?open=customCss'],
		['/settings/profiles', '/settings/data/backup?open=profilesList'],
		['/settings/accounts', '/settings/account/manage?open=accounts'],
		['/settings/other', '/settings/account/manage'],
		['/settings/hata-custom', '/settings/look/hata'],
		['/settings/hataskey-ui-c', '/settings/ui/each?focusSetting=cProgress'],
		['/settings/hatafeed', '/settings/apps/hatafeed'],
		['/settings/concrnt', '/settings/link/hata?focusSetting=ccProfile'],
		['/settings/hidden-reactions', '/settings/mute/hata?open=hiddenReactions'],
		['/settings/account-stats', '/settings/account/manage?open=accountStats'],
		['/settings/cherrypick', '/settings/look/cp'],
		// 名前がぶつかる道筋：以前の「タイムライン」は表示するタイムラインの並び（新しい画面の「タイムライン」カテゴリーではない）
		['/settings/timeline', '/settings/ui/nav?focusSetting=topNav'],
		// 以前の設定の分け方（?destination=）
		['/settings/preferences', '/settings'],
		['/settings/preferences?destination=display-general', '/settings/look/text'],
		['/settings/preferences?destination=timeline-note-display', '/settings/timeline/note'],
		['/settings/preferences?destination=timeline-post-form', '/settings/post/form'],
		['/settings/preferences?destination=notifications-preferences', '/settings/notify/display'],
		['/settings/preferences?destination=misskey-performance', '/settings/system/perf'],
		['/settings/preferences?destination=cherrypick-external-navigation', '/settings/system/cp?open=trusted'],
		['/settings/preferences?destination=hataskey-ui-s', '/settings/ui/each?focusSetting=sSize'],
		['/settings/preferences?destination=hataskey-ui-s#hataskey-ui-s-rss-heading', '/settings/ui/rss'],
		['/settings/preferences?destination=nope', '/settings'],
	])('colliding names and old pages: %s → %s', (from, to) => {
		expect(legacyHubPath(from)).toBe(to);
		expectReadable(to);
	});

	test.each([
		// 連携の途中で戻ってくる。途中の控え（miauth_session）は新しい画面のページが受ける
		['/settings/external-account?miauth=s3cr', '/settings/link/hata?miauth=s3cr'],
		['/settings/external-account?tab=login&miauth=s3cr', '/settings/link/hata?miauth=s3cr'],
	])('miauth keeps the linking flow: %s', (from, to) => {
		expect(legacyHubPath(from)).toBe(to);
	});

	test.each([
		// 通知の link（文字列で通知を見分けているので変えない）と、メール・ほかのアプリが作る URL
		['/settings/external-account?tab=login', '/settings/account/security?open=concrntSignin'],
		['/settings/external-account?service=concrnt', '/settings/link/hata?focusSetting=ccProfile'],
		['/settings/external-account', '/settings/link/hata?focusSetting=extHost'],
		['/settings/external-account?tab=account&service=misskey', '/settings/link/hata?focusSetting=extHost'],
		['/settings/external-account?tab=display', '/settings/link/hata?focusSetting=extHome'],
		['/settings/external-account?tab=notifications', '/settings/link/hata?focusSetting=extNotify'],
		['/settings/external-account?tab=data', '/settings/link/hata?focusSetting=extEmoji'],
		['/settings/security', '/settings/account/security'],
		['/settings/email', '/settings/account/security?open=email'],
		['/settings/avatar-decoration', '/settings/account/profile?open=avatarDecoration'],
	])('links from outside: %s', (from, to) => {
		expect(legacyHubPath(from)).toBe(to);
		expectReadable(to);
	});

	test('old focusSetting ids are rewritten to the new keys, and unknown ids are dropped', () => {
		const owner = [...settingDefs.values()].find(def => def.store?.prefKeys.includes('collapseRenotes'));
		expect(owner).toBeDefined();
		expect(legacyHubPath('/settings?focusSetting=settings.control.preference.collapserenotes')).toBe(`/settings?focusSetting=${owner!.key}`);
		expect(legacyHubPath('/settings/preferences?focusSetting=settings.control.preference.collapserenotes')).toBe(`/settings?focusSetting=${owner!.key}`);
		expect(legacyHubPath('/settings?focusSetting=settings.control.device.hataskey-ui-s-display-size')).toBe('/settings?focusSetting=sSize');
		// 表の無い id（読める名前とハッシュ）は捨てて、ページかホームに着く
		expect(legacyHubPath('/settings?focusSetting=settings.control.reaction-abc123')).toBe('/settings');
		expect(legacyHubPath('/settings/theme?focusSetting=settings.control.reaction-abc123')).toBe('/settings/look/theme');
	});

	test('same names are read by the new screen as they are (/settings/apps is the connected apps)', () => {
		expect(legacyHubPath('/settings/privacy')).toBeNull();
		expect(legacyHubPath('/settings/apps')).toBeNull();
		expect(parseHubPath('/settings/privacy').category).toBe('privacy');
	});

	test('new paths and new keys are left alone', () => {
		for (const path of ['/settings', '/settings/look/theme', '/settings/apps', '/settings?focusSetting=gap', '/settings/profile?focusSetting=gap', '/timeline']) {
			expect(legacyHubPath(path), path).toBeNull();
		}
	});
});

describe('画面の中のリンク', () => {
	// 以前の画面と、それと一緒に次の版で消す物の中のリンクは、以前の画面の中で開くので残す
	const keep: Record<string, string> = {
		'pages/settings/': 'the previous settings pages',
		'pages/settings-redesign/': 'the previous settings screen',
		'settings/legacy-paths.ts': 'the table itself',
		'router.definition.ts': 'the routes themselves',
		'utility/external-miauth.ts': 'the return path of the previous linking page (MisskeyConnection)',
		'components/external-account/': 'parts of the previous linking page; the new panels pass new paths',
		'utility/settings-search-v2.ts': 'the search index of the previous settings screen',
		'utility/settings-navigation-scope.ts': 'the previous settings screen',
		// 埋め込んだ以前のページが押す道筋を、板の中で受ける所。リンクではない
		'pages/settings-hub/panels/PluginsPanel.vue': 'routes pushed by the embedded previous pages',
		'pages/settings-hub/panels/ThemeInstallPanel.vue': 'routes pushed by the embedded previous pages',
		'pages/settings-hub/panels/WebhooksPanel.vue': 'routes pushed by the embedded previous pages',
		// 閉じると来た所へ戻る。新しい画面の端末は表で「外観 › Hataskey」に、以前の画面を選んだ端末は以前のページに着く
		'pages/hata-side-studio.vue': 'returns to where it was opened from, through the table',
		// HataGoes の入口の登録。子のルーターでも表で新しい場所に着く。メインのチェックアウトに書きかけがあるので、ここでは替えない
		'pages/hatask.vue': 'goes through the table; another session is editing this file',
		'utility/hatagoes-catalog.ts': 'goes through the table; another session is editing this file',
		'utility/hatagoes-navigation.ts': 'matches the registered path above, not a link',
	};

	function sources(dir: string): string[] {
		return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) return sources(full);
			return /\.(ts|js|vue)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [full] : [];
		});
	}

	test('no link outside the previous screen uses an old settings path', () => {
		const root = path.resolve(process.cwd(), 'src');
		const found: string[] = [];
		for (const file of sources(root)) {
			const rel = path.relative(root, file).split(path.sep).join('/');
			if (Object.keys(keep).some(prefix => rel.startsWith(prefix))) continue;
			const text = fs.readFileSync(file, 'utf8');
			for (const match of text.matchAll(/(?<=['"`=])\/settings(?:\/[^'"`\s${}<>]*)?(?:\?[^'"`\s${}<>]*)?(?=['"`])/g)) {
				if (legacyHubPath(match[0]) != null) found.push(`${rel}: ${match[0]}`);
			}
		}
		expect(found).toEqual([]);
	});
});

describe('以前のテーマエディター（/theme-editor）', () => {
	test('新しい設定画面の端末では、新しい画面のテーマのカスタマイズを開く', () => {
		expect(themeEditorTarget(true, false)).toBe('/settings/look/theme?open=themeMake');
		expect(legacyHubPath(themeEditorTarget(true, false)!)).toBeNull();
	});

	test('テーマを引き継いだ人は、以前の設定画面の端末でも新しい画面のカスタマイズを開く', () => {
		expect(themeEditorTarget(false, true)).toBe('/settings/look/theme?open=themeMake');
	});

	test('以前の設定画面の端末で、まだ引き継いでいない人だけ、以前のエディターのまま', () => {
		expect(themeEditorTarget(false, false)).toBeNull();
	});

	test('以前のエディターの画面は、開くときに行き先を確かめて置き換える', () => {
		const text = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/theme-editor.vue'), 'utf8');
		expect(text).toMatch(/themeEditorTarget\(usesNewSettings\(\), themeMoved\.value\)/);
		expect(text).toMatch(/replaceByPath\(/);
	});
});
