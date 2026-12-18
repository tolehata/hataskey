/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPreferFixture } from '../test-fixtures.js';
import type { SettingDef } from '../types.js';
import type { PreferencesManager } from '@/preferences/manager.js';

// 項目と保存先は本物を使い、外に出る物（メニュー・再読み込みの案内・サーバー）だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	os: { waiting: vi.fn(() => () => {}), alert: vi.fn(async () => undefined), select: vi.fn(), confirm: vi.fn(), apiWithDialog: vi.fn(), toast: vi.fn(), popupMenu: vi.fn(async () => undefined), popup: vi.fn(() => ({ dispose: vi.fn() })) },
	suggestReload: vi.fn(),
	instance: { enableUrlPreview: true } as Record<string, unknown>,
}));

vi.mock('@@/js/config.js', () => ({
	host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false,
	langs: [['ja-JP', '日本語'], ['de-DE', 'Deutsch'], ['en-US', 'English'], ['ko-KR', '한국어'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文']],
}));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/instance.js', () => ({ instance: mocks.instance }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'hata', policies: {} } as Record<string, any>) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({ layout: null, revision: 0 })) }));
vi.mock('@/preferences/utility.js', () => ({ cloudBackup: vi.fn() }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: mocks.suggestReload }));
vi.mock('@/utility/notification-unread-sync.js', () => ({ refreshNotificationUnreadState: vi.fn() }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: vi.fn() }));
vi.mock('@/events.js', () => ({ globalEvents: { emit: vi.fn() } }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: vi.fn() } }));
vi.mock('@/utility/external-notification-stream.js', () => ({ restartExternalNotificationStream: vi.fn() }));
vi.mock('@/utility/mascot-store.js', async () => {
	const { ref } = await import('vue');
	return {
		displaySettings: ref({ tellNotifications: true, suppressStandardToast: true, tellBirthday: true }),
		defaultDisplaySettings: { tellNotifications: true, suppressStandardToast: true },
		readSharedMascotDisplaySettings: vi.fn(),
		saveDisplaySettingsOrThrow: vi.fn(),
	};
});
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ busy: false, connection: null as object | null, settings: { notifications: true, popups: true } }),
		initializeConcrnt: vi.fn(async () => undefined),
		updateConcrntSettings: vi.fn(),
	};
});
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('../test-fixtures.js')).storeModule());

const { canChangeSetting, groupsFor, hasRowOf, isRevealOpen, isSettingShown, pageOf, settingCategories, settingDefs, settingPlaces } = await import('../catalog.js');
const { createSettingChanger } = await import('../change.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { miLocalStorage } = await import('@/local-storage.js');
const { store } = await import('@/store.js');
const { setTabSwipeEnabled } = await import('@/utility/hatasaba-device-prefs.js');
const { horizontalSwipeEnabled } = await import('@/utility/horizontal-swipe-preference.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, any>;

// 付表の「動作とアクセシビリティ」の 34 の鍵から、出さない smooth と refresh を除いた物（dsAll と searchQuery を含む）
const KEYS = [
	'animation', 'animMfm',
	'swipe', 'pull', 'keepOn', 'haptic', 'contextMenu', 'menuStyle', 'selectable', 'followConfirm', 'followReplies',
	'realtime', 'poll', 'dsMedia', 'dsAvatar', 'dsUrl', 'dsThumb', 'dsCode', 'dsAll', 'hqPlaceholder', 'stickyIcons', 'pageCache',
	'lang', 'region', 'ads',
	'animImages', 'extWarn', 'trusted', 'disconnected', 'searchEngine', 'searchUrl', 'searchQuery',
];

const fixture = createPreferFixture();
let prefer: PreferencesManager;
let changer: ReturnType<typeof createSettingChanger>;

beforeEach(async () => {
	vi.useFakeTimers();
	prefer = await fixture.boot();
	holder.prefer = prefer;
	changer = createSettingChanger();
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, { id: 'me', username: 'hata', policies: {} });
	mocks.instance.enableUrlPreview = true;
	mocks.os.popupMenu.mockClear();
	mocks.suggestReload.mockClear();
	window.localStorage.clear();
	setActiveUi('simple');
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	vi.useRealTimers();
	setActiveUi(undefined);
	window.localStorage.clear();
	Reflect.deleteProperty(window.navigator, 'wakeLock');
});

function def(key: string): SettingDef {
	const found = settingDefs.get(key);
	if (found == null) throw new Error(`no setting: ${key}`);
	return found;
}

async function change(key: string, value: unknown): Promise<void> {
	await changer.change(def(key), value);
}

const valueOf = (key: string) => changer.valueOf(def(key));
const undo = async () => {
	await vi.waitFor(() => expect(changer.notice.value?.undo).toBeDefined());
	await changer.notice.value!.undo!();
};
const SAVERS = ['dsMedia', 'dsAvatar', 'dsUrl', 'dsThumb', 'dsCode'];

describe('定義とページ', () => {
	test('付表の鍵が、定義とページの両方にある。出さない 3 つは、どちらにも無い', () => {
		const category = settingCategories.find(c => c.id === 'system')!;
		expect(KEYS).toHaveLength(32);
		for (const key of KEYS) {
			const owner = def(key);
			const page = category.pages.find(p => p.path === owner.page);
			expect(page, key).toBeDefined();
			expect(hasRowOf(category, page!, key), key).toBe(true);
		}
		expect(category.pages.map(p => p.path)).toEqual(['system/motion', 'system/control', 'system/perf', 'system/lang', 'system/cp']);
		for (const key of ['smooth', 'refresh', 'translate']) expect(settingDefs.has(key), key).toBe(false);
		expect([...settingDefs.values()].filter(d => d.page.startsWith('system/')).map(d => d.key).sort()).toEqual([...KEYS].sort());
	});

	test('どの項目にも、名前と検索の語がある', () => {
		for (const key of KEYS) {
			expect(def(key).label.trim(), key).not.toBe('');
			expect(def(key).aliases?.length ?? 0, key).toBeGreaterThan(0);
		}
	});

	test('起動のたびに戻される設定と、読む処理が無い設定は、鍵ごと除外にある', async () => {
		const { excludedPrefKeys, pendingPrefKeys } = await import('../coverage.js');
		for (const key of ['smoothTransitionAnimations', 'requireRefreshBehavior', 'experimental.enableWebTranslatorApi'] as const) {
			expect(excludedPrefKeys[key], key).toBeDefined();
			expect(pendingPrefKeys[key], key).toBeUndefined();
		}
	});

	test('「その他の言語」の見出しは、4 言語の後ろに付く。表示言語の初期値は今の言語', async () => {
		const options = def('lang').options!;
		expect(options.map(o => o.value)).toEqual(['ja-JP', 'en-US', 'zh-CN', 'zh-TW', 'de-DE', 'ko-KR']);
		expect(options.slice(0, 4).map(o => o.group)).toEqual([undefined, undefined, undefined, undefined]);
		expect(options.slice(4).map(o => o.group)).toEqual(['その他の言語', 'その他の言語']);
		expect(def('lang').store!.initial()).toBe('ja-JP');
		expect(valueOf('lang')).toBe('ja-JP');
		await change('lang', 'en-US');
		expect(miLocalStorage.getItem('lang')).toBe('en-US');
		expect(valueOf('lang')).toBe('en-US');
		expect(mocks.suggestReload).toHaveBeenCalledTimes(1);
		await def('lang').store!.reset();
		expect(valueOf('lang')).toBe('ja-JP');
	});
});

describe('データの節約', () => {
	test('dsMedia だけが dataSaver の鍵を持つ', () => {
		const owners = [...settingDefs.values()].filter(d => d.store?.prefKeys.includes('dataSaver')).map(d => d.key);
		expect(owners).toEqual(['dsMedia']);
		for (const key of SAVERS.slice(1)) expect(def(key).store!.prefKeys, key).toEqual([]);
	});

	test('5 つは、オンで読み込まない。ほかの鍵は消さない', async () => {
		await change('dsCode', true);
		await change('dsUrl', true);
		expect(prefer.s.dataSaver).toEqual({ media: false, avatar: false, urlPreviewThumbnail: false, disableUrlPreview: true, code: true });
	});

	test('URL プレビューが使えないサーバーでは、dsUrl と dsThumb は出ない。dsThumb は dsUrl がオンの間、押せない', () => {
		expect(['dsUrl', 'dsThumb'].map(key => isSettingShown(def(key)))).toEqual([true, true]);
		mocks.instance.enableUrlPreview = false;
		expect(['dsMedia', 'dsUrl', 'dsThumb'].map(key => isSettingShown(def(key)))).toEqual([true, false, false]);
		mocks.instance.enableUrlPreview = true;
		expect(canChangeSetting(def('dsThumb'))).toBe(true);
		prefer.commit('dataSaver', { ...prefer.s.dataSaver, disableUrlPreview: true });
		expect(canChangeSetting(def('dsThumb'))).toBe(false);
		expect(def('dsThumb').reason!()).toBe('URL プレビューを読み込まない設定です');
	});

	test('まとめて切り替えは、選んだ値を 5 つに入れ、「元に戻す」で押す前に戻る', async () => {
		await change('dsMedia', true);
		await def('dsAll').run!({ changer });
		expect(mocks.os.popupMenu).toHaveBeenCalledTimes(1);
		const [items] = mocks.os.popupMenu.mock.calls[0] as unknown as [{ text: string; action: () => void }[]];
		expect(items.map(item => item.text)).toEqual(['すべて節約する', 'すべて元に戻す']);
		items[0].action();
		await vi.waitFor(() => expect(SAVERS.map(valueOf)).toEqual([true, true, true, true, true]));
		await vi.waitFor(() => expect(changer.notice.value?.message).toBe('データの節約をすべてオンにしました'));
		expect(changer.notice.value?.label).toBe('データの節約をまとめて切り替え');
		await undo();
		expect(SAVERS.map(valueOf)).toEqual([true, false, false, false, false]);
		items[1].action();
		await vi.waitFor(() => expect(SAVERS.map(valueOf)).toEqual([false, false, false, false, false]));
	});

	test('1 つ変えてすぐまとめて切り替えても、5 つとも選んだ値になり、「元に戻す」で押す前に戻る', async () => {
		void changer.change(def('dsAvatar'), true);
		await def('dsAll').run!({ changer });
		const [items] = mocks.os.popupMenu.mock.calls[0] as unknown as [{ action: () => void }[]];
		items[0].action();
		await vi.waitFor(() => expect(SAVERS.map(valueOf)).toEqual([true, true, true, true, true]));
		expect(prefer.s.dataSaver).toEqual({ media: true, avatar: true, urlPreviewThumbnail: true, disableUrlPreview: true, code: true });
		// まとめた知らせが出てから押す（先に変えた 1 つの知らせの「元に戻す」ではなく）
		await vi.waitFor(() => expect(changer.notice.value?.message).toBe('データの節約をすべてオンにしました'));
		await undo();
		expect(prefer.s.dataSaver).toEqual({ media: false, avatar: true, urlPreviewThumbnail: false, disableUrlPreview: false, code: false });
	});
});

describe('動き', () => {
	test('アニメーション画像は、再生しないなら disable だけを書く。再生するなら disable を外して見せ方を書く', async () => {
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await change('animImages', 'inactive');
		expect([prefer.s.disableShowingAnimatedImages, prefer.s.showingAnimatedImages]).toEqual([false, 'inactive']);
		await change('animImages', 'never');
		expect([prefer.s.disableShowingAnimatedImages, prefer.s.showingAnimatedImages]).toEqual([true, 'inactive']);
		expect(valueOf('animImages')).toBe('never');
		await change('animImages', 'always');
		expect([prefer.s.disableShowingAnimatedImages, prefer.s.showingAnimatedImages]).toEqual([false, 'always']);
		expect(valueOf('animImages')).toBe('always');
		expect(mocks.suggestReload).toHaveBeenCalled();
	});

	test('アニメーション画像は、以前の設定画面の光敏感性発作の注意をページに出し、項目にも印を付ける', async () => {
		const { i18n } = await import('@/i18n.js');
		const lines = [i18n.ts.photosensitiveSeizuresWarning, i18n.ts.disableShowingAnimatedImages_caption];
		expect(def('animImages').caution).toEqual(lines);
		const rows = settingCategories.find(c => c.id === 'system')!.pages.find(p => p.path === 'system/motion')!.groups.flatMap(g => g.rows);
		expect(rows).toContainEqual({ as: 'caution', lines });
	});

	test('再生しない設定から再生する設定に変える前に注意を出し、キャンセルすれば変えない。再生する設定の間で変えるときは聞かない', async () => {
		mocks.os.confirm.mockReset();
		await change('animImages', 'interaction');
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: false });
		await change('animImages', 'never');
		expect(mocks.os.confirm).not.toHaveBeenCalled();
		mocks.os.confirm.mockResolvedValue({ canceled: true });
		await change('animImages', 'always');
		expect(mocks.os.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.os.confirm.mock.calls[0][0]).toMatchObject({ type: 'warning', title: def('animImages').label });
		expect(valueOf('animImages')).toBe('never');
	});

	test('動きのある MFC は、高度な MFC がオフの間、押せず、理由を出す', async () => {
		await prefer.commit('advancedMfm', false);
		expect(def('animMfm').enabled!()).toBe(false);
		expect(def('animMfm').reason!()).toBe('「高度な MFC」がオフです');
		await prefer.commit('advancedMfm', true);
		expect(def('animMfm').enabled!()).toBe(true);
		expect(def('animMfm').reason!()).toBeNull();
	});

	test('画面のアニメーションは、この端末の 1 つのスイッチ（ほかの保存先は触らない）', async () => {
		expect(def('animation').store!.prefKeys).toEqual(['animation']);
		await change('animation', false);
		expect(prefer.s.animation).toBe(false);
		expect(mocks.suggestReload).toHaveBeenCalled();
	});
});

describe('操作', () => {
	test('画面を常にオンにするは、その機能が無いブラウザでは押せず、理由を出す', () => {
		expect(def('keepOn').enabled!()).toBe(false);
		expect(def('keepOn').reason!()).toBe('このブラウザでは使えません');
		Object.defineProperty(window.navigator, 'wakeLock', { value: {}, configurable: true });
		expect(def('keepOn').enabled!()).toBe(true);
		expect(def('keepOn').reason!()).toBeNull();
	});

	test('スワイプは Hataskey UI と UI S では出ない（ UI ごとの設定にある）', () => {
		expect(def('swipe').uis).toEqual(['c', 'v', 'misskey']);
		expect(isSettingShown(def('swipe'))).toBe(false);
		setActiveUi('code');
		expect(isSettingShown(def('swipe'))).toBe(true);
	});

	test('触覚フィードバックは、実験の鍵を書く', async () => {
		await change('haptic', true);
		expect(prefer.s['experimental.enableHapticFeedback']).toBe(true);
	});

	test('広告を常に表示は、広告を隠せるロールの人にだけ出る', () => {
		expect(isSettingShown(def('ads'))).toBe(false);
		$i.policies = { canHideAds: true };
		expect(isSettingShown(def('ads'))).toBe(true);
	});
});

describe('通信と検索', () => {
	test('更新の頻度は、リアルタイムがオフの間だけ変えられる', async () => {
		expect(canChangeSetting(def('poll'))).toBe(false);
		await change('realtime', false);
		expect(store.s.realtimeMode).toBe(false);
		expect(canChangeSetting(def('poll'))).toBe(true);
		expect(isRevealOpen('realtime', false)).toBe(true);
		await change('poll', 3);
		expect(prefer.s.pollingInterval).toBe(3);
		expect(mocks.suggestReload).toHaveBeenCalledTimes(2);
	});

	test('その他の検索エンジンの欄は、「その他」を選んだ間だけ出る。空は空の字で保存する', async () => {
		expect(canChangeSetting(def('searchUrl'))).toBe(false);
		expect(canChangeSetting(def('searchQuery'))).toBe(false);
		await change('searchEngine', 'other');
		expect([canChangeSetting(def('searchUrl')), canChangeSetting(def('searchQuery'))]).toEqual([true, true]);
		await change('searchUrl', 'https://search.example/find?');
		await change('searchQuery', null);
		expect([store.s.searchEngineUrl, store.s.searchEngineUrlQuery]).toEqual(['https://search.example/find?', '']);
		expect(settingPlaces.get('searchUrl')?.parent).toBe('searchEngine');
	});

	test('確認を省略するドメインは、外部サイトの確認がオンの間だけ出る', () => {
		expect(settingPlaces.get('trusted')?.parent).toBe('extWarn');
		expect(canChangeSetting(def('trusted'))).toBe(true);
		prefer.commit('externalNavigationWarning', false);
		expect(canChangeSetting(def('trusted'))).toBe(false);
	});
});

describe('スワイプでタブを切り替える', () => {
	test('UI S の「UI ごとの設定」にも tabSwipe がある。検索の場所は Hataskey UI の組', () => {
		const page = pageOf('ui/each')!;
		for (const ui of ['simple', 's'] as const) {
			expect(groupsFor(page, ui).some(group => JSON.stringify(group.rows).includes('"tabSwipe"')), ui).toBe(true);
		}
		expect(settingPlaces.get('tabSwipe')?.ui).toBe('simple');
	});

	test('Hataskey UI と UI S は、この端末の値を見て、ほかの UI は共通の設定を見る', () => {
		// この試しの UI は Hataskey UI（LS の ui が空）。別の UI かは、読み込みのとき 1 回だけ決まる
		expect(horizontalSwipeEnabled.value).toBe(true);
		setTabSwipeEnabled(false);
		expect(horizontalSwipeEnabled.value).toBe(false);
		setTabSwipeEnabled(true);
	});

	test('チャンネルと Hatagoes のタイムラインは、共通の入り口を見る', () => {
		for (const file of ['src/pages/channel.vue', 'src/components/hatagoes/HatagoesTimelineCard.vue']) {
			const source = readFileSync(file, 'utf8');
			expect(source, file).toContain('horizontalSwipeEnabled');
			expect(source, file).not.toContain('prefer.s.enableHorizontalSwipe');
		}
	});
});
